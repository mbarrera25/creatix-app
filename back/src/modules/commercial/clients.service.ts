import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { AuditService } from '../tenants/audit.service';
import {
  TenantAuthorizationService,
  TenantPermission,
} from '../tenants/tenant-authorization.service';
import { Tenant, TenantStatus } from '../tenants/tenant.entity';
import {
  CheckClientDuplicatesDto,
  ClientAddressResponseDto,
  ClientContactResponseDto,
  ClientDeliveryOptionsResponseDto,
  ClientDeliverySnapshotDto,
  ClientDetailResponseDto,
  ClientDuplicateMatchDto,
  ClientDuplicateReason,
  ClientListQueryDto,
  ClientPageDto,
  ClientResponseDto,
  CreateClientAddressDto,
  CreateClientContactDto,
  CreateClientDto,
  CurrencyAmountSummaryDto,
  UpdateClientAddressDto,
  UpdateClientContactDto,
  UpdateClientDto,
} from './client.dto';
import {
  Client,
  ClientAddress,
  ClientAddressType,
  ClientContact,
  ClientDocumentType,
} from './client.entity';
import { Order, OrderStatus } from './order.entity';
import {
  collapseSpaces,
  formatDocumentDisplay,
  normalizeDigits,
  normalizeDocument,
  normalizeEmail,
  normalizeInstagram,
  normalizeMultilineOptionalText,
  normalizeOptionalText,
  normalizeTextKey,
} from './commercial-normalization';

type ClientListRow = Client & {
  addressesCount?: string | number;
  contactsCount?: string | number;
};

@Injectable()
export class ClientsService {
  constructor(
    private readonly database: DataSource,
    private readonly authorization: TenantAuthorizationService,
    private readonly audit: AuditService,
  ) {}

  async list(
    userId: string,
    tenantId: string | undefined,
    query: ClientListQueryDto,
  ): Promise<ClientPageDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_VIEW,
      );

      const page = query.page ?? 1;
      const pageSize = query.pageSize ?? 10;
      const sort = query.sort ?? 'name';

      const qb = manager
        .createQueryBuilder(Client, 'c')
        .where('c."tenantId" = :tenantId', { tenantId: tenant.id });

      if (query.status === 'active') {
        qb.andWhere('c."isActive" = true');
      } else if (query.status === 'inactive') {
        qb.andWhere('c."isActive" = false');
      }

      const rawSearch = query.search?.trim() ?? '';
      if (rawSearch.length > 0) {
        const textPattern = `%${normalizeTextKey(rawSearch)}%`;
        const digits = normalizeDigits(rawSearch);
        const docClean = rawSearch.replace(/[^a-zA-Z0-9]+/g, '').toUpperCase();
        const conditions: string[] = [
          'c."normalizedName" LIKE :textPattern',
          'LOWER(COALESCE(c."documentNumber", \'\')) LIKE :textPattern',
          'LOWER(COALESCE(c."email", \'\')) LIKE :textPattern',
          'LOWER(COALESCE(c."instagram", \'\')) LIKE :textPattern',
        ];
        const params: Record<string, string> = { textPattern };
        if (docClean.length > 0) {
          conditions.push(
            'COALESCE(c."normalizedDocument", \'\') LIKE :docPattern',
          );
          params.docPattern = `%${docClean}%`;
        }
        if (digits) {
          conditions.push(
            'COALESCE(c."normalizedWhatsapp", \'\') LIKE :digitsPattern',
            'COALESCE(c."normalizedPhone", \'\') LIKE :digitsPattern',
          );
          params.digitsPattern = `%${digits}%`;
        }
        qb.andWhere(`(${conditions.join(' OR ')})`, params);
      }

      const total = await qb.getCount();

      switch (sort) {
        case '-name':
          qb.orderBy('c."normalizedName"', 'DESC').addOrderBy('c.id', 'ASC');
          break;
        case 'recent':
          qb.orderBy('c."createdAt"', 'DESC').addOrderBy('c.id', 'DESC');
          break;
        case '-recent':
          qb.orderBy('c."createdAt"', 'ASC').addOrderBy('c.id', 'ASC');
          break;
        default:
          qb.orderBy('c."normalizedName"', 'ASC').addOrderBy('c.id', 'ASC');
          break;
      }

      const rows = await qb
        .skip((page - 1) * pageSize)
        .take(pageSize)
        .getMany();

      const counts = await this.countRelations(
        manager,
        tenant.id,
        rows.map((r) => r.id),
      );

      const statsRow = await manager
        .createQueryBuilder(Client, 'c')
        .select('COUNT(*)::int', 'total')
        .addSelect('COUNT(*) FILTER (WHERE c."isActive" = true)::int', 'active')
        .addSelect(
          'COUNT(*) FILTER (WHERE c."isActive" = false)::int',
          'inactive',
        )
        .where('c."tenantId" = :tenantId', { tenantId: tenant.id })
        .getRawOne<{ total: number; active: number; inactive: number }>();

      const stats = {
        total: Number(statsRow?.total ?? 0),
        active: Number(statsRow?.active ?? 0),
        inactive: Number(statsRow?.inactive ?? 0),
      };

      return {
        items: rows.map((row) =>
          this.toClientDto(
            row,
            counts.addresses.get(row.id) ?? 0,
            counts.contacts.get(row.id) ?? 0,
            counts.orders.get(row.id) ?? 0,
            counts.pendingBalances.get(row.id) ?? [],
          ),
        ),
        total,
        page,
        pageSize,
        totalPages: total > 0 ? Math.ceil(total / pageSize) : 1,
        stats,
      };
    });
  }

  async checkDuplicates(
    userId: string,
    tenantId: string | undefined,
    dto: CheckClientDuplicatesDto,
  ): Promise<ClientDuplicateMatchDto[]> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_VIEW,
      );
      return this.findPossibleDuplicates(manager, tenant.id, dto);
    });
  }

  async find(
    userId: string,
    tenantId: string | undefined,
    clientId: string,
  ): Promise<ClientDetailResponseDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_VIEW,
      );

      const client = await this.requireClient(manager, tenant.id, clientId);
      const [addresses, contacts, counts] = await Promise.all([
        this.loadAddresses(manager, tenant.id, client.id),
        this.loadContacts(manager, tenant.id, client.id),
        this.countRelations(manager, tenant.id, [client.id]),
      ]);

      return {
        ...this.toClientDto(
          client,
          addresses.filter((a) => a.isActive).length,
          contacts.filter((c) => c.isActive).length,
          counts.orders.get(client.id) ?? 0,
          counts.pendingBalances.get(client.id) ?? [],
        ),
        addresses: addresses.map((a) => this.toAddressDto(a)),
        contacts: contacts.map((c) => this.toContactDto(c)),
        totalPurchasedByCurrency: counts.totalPurchased.get(client.id) ?? [],
      };
    });
  }

  async create(
    userId: string,
    tenantId: string | undefined,
    dto: CreateClientDto,
  ): Promise<ClientResponseDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_MANAGE,
      );

      const fullName = this.requireNonEmpty(
        dto.fullName,
        'El nombre del cliente es obligatorio',
      );
      const normalizedName = normalizeTextKey(fullName);
      const documentNumber = normalizeOptionalText(dto.documentNumber);
      const documentType: ClientDocumentType | null = documentNumber
        ? (dto.documentType ?? ClientDocumentType.V)
        : null;
      const normalizedDocument = normalizeDocument(
        documentType,
        documentNumber,
      );
      const phone = normalizeOptionalText(dto.phone);
      const normalizedPhone = normalizeDigits(phone);
      const whatsapp = normalizeOptionalText(dto.whatsapp);
      const normalizedWhatsapp = normalizeDigits(whatsapp);
      const email = normalizeEmail(dto.email);
      const instagram = normalizeInstagram(dto.instagram);
      const notes = normalizeMultilineOptionalText(dto.notes);

      const possibleDuplicates = await this.findPossibleDuplicates(
        manager,
        tenant.id,
        {
          fullName,
          documentType,
          documentNumber,
          phone,
          whatsapp,
        },
      );

      const repo = manager.getRepository(Client);
      const saved = await repo.save(
        repo.create({
          tenantId: tenant.id,
          fullName,
          normalizedName,
          documentType,
          documentNumber,
          normalizedDocument,
          phone,
          normalizedPhone,
          whatsapp,
          normalizedWhatsapp,
          email,
          instagram,
          notes,
          isActive: true,
          createdByUserId: userId,
          updatedByUserId: userId,
        }),
      );

      await this.audit.log(
        tenant.id,
        userId,
        'COMMERCIAL_CLIENT_CREATED',
        'client',
        saved.id,
        {
          fullName: saved.fullName,
          documentDisplay: formatDocumentDisplay(
            saved.documentType,
            saved.documentNumber,
          ),
          whatsapp: saved.whatsapp,
          possibleDuplicatesCount: possibleDuplicates.length,
        },
        manager,
      );

      return {
        ...this.toClientDto(saved, 0, 0),
        possibleDuplicates,
      };
    });
  }

  async update(
    userId: string,
    tenantId: string | undefined,
    clientId: string,
    dto: UpdateClientDto,
  ): Promise<ClientResponseDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_MANAGE,
      );

      const existing = await this.requireClient(
        manager,
        tenant.id,
        clientId,
        true,
      );

      const before = {
        fullName: existing.fullName,
        documentDisplay: formatDocumentDisplay(
          existing.documentType,
          existing.documentNumber,
        ),
        phone: existing.phone,
        whatsapp: existing.whatsapp,
        email: existing.email,
        instagram: existing.instagram,
      };

      if (dto.fullName !== undefined) {
        existing.fullName = this.requireNonEmpty(
          dto.fullName,
          'El nombre del cliente es obligatorio',
        );
        existing.normalizedName = normalizeTextKey(existing.fullName);
      }

      if (dto.documentNumber !== undefined || dto.documentType !== undefined) {
        const nextNumber =
          dto.documentNumber !== undefined
            ? normalizeOptionalText(dto.documentNumber)
            : existing.documentNumber;
        const nextType = nextNumber
          ? (dto.documentType ?? existing.documentType ?? ClientDocumentType.V)
          : null;
        existing.documentNumber = nextNumber;
        existing.documentType = nextType;
        existing.normalizedDocument = normalizeDocument(nextType, nextNumber);
      }

      if (dto.phone !== undefined) {
        existing.phone = normalizeOptionalText(dto.phone);
        existing.normalizedPhone = normalizeDigits(existing.phone);
      }

      if (dto.whatsapp !== undefined) {
        existing.whatsapp = normalizeOptionalText(dto.whatsapp);
        existing.normalizedWhatsapp = normalizeDigits(existing.whatsapp);
      }

      if (dto.email !== undefined) {
        existing.email = normalizeEmail(dto.email);
      }

      if (dto.instagram !== undefined) {
        existing.instagram = normalizeInstagram(dto.instagram);
      }

      if (dto.notes !== undefined) {
        existing.notes = normalizeMultilineOptionalText(dto.notes);
      }

      existing.updatedByUserId = userId;
      const saved = await manager.getRepository(Client).save(existing);

      const possibleDuplicates = await this.findPossibleDuplicates(
        manager,
        tenant.id,
        {
          fullName: saved.fullName,
          documentType: saved.documentType,
          documentNumber: saved.documentNumber,
          phone: saved.phone,
          whatsapp: saved.whatsapp,
          excludeClientId: saved.id,
        },
      );

      const counts = await this.countRelations(manager, tenant.id, [saved.id]);

      await this.audit.log(
        tenant.id,
        userId,
        'COMMERCIAL_CLIENT_UPDATED',
        'client',
        saved.id,
        {
          before,
          after: {
            fullName: saved.fullName,
            documentDisplay: formatDocumentDisplay(
              saved.documentType,
              saved.documentNumber,
            ),
            phone: saved.phone,
            whatsapp: saved.whatsapp,
            email: saved.email,
            instagram: saved.instagram,
          },
        },
        manager,
      );

      return {
        ...this.toClientDto(
          saved,
          counts.addresses.get(saved.id) ?? 0,
          counts.contacts.get(saved.id) ?? 0,
        ),
        possibleDuplicates,
      };
    });
  }

  async setStatus(
    userId: string,
    tenantId: string | undefined,
    clientId: string,
    isActive: boolean,
  ): Promise<ClientResponseDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_MANAGE,
      );

      const existing = await this.requireClient(
        manager,
        tenant.id,
        clientId,
        true,
      );
      const previousStatus = existing.isActive;
      existing.isActive = isActive;
      existing.updatedByUserId = userId;
      const saved = await manager.getRepository(Client).save(existing);

      const counts = await this.countRelations(manager, tenant.id, [saved.id]);

      await this.audit.log(
        tenant.id,
        userId,
        'COMMERCIAL_CLIENT_STATUS_CHANGED',
        'client',
        saved.id,
        {
          fullName: saved.fullName,
          before: previousStatus,
          after: saved.isActive,
        },
        manager,
      );

      return this.toClientDto(
        saved,
        counts.addresses.get(saved.id) ?? 0,
        counts.contacts.get(saved.id) ?? 0,
      );
    });
  }

  // ===== CREAT-41: Direcciones del cliente =====

  async listAddresses(
    userId: string,
    tenantId: string | undefined,
    clientId: string,
  ): Promise<ClientAddressResponseDto[]> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_VIEW,
      );
      await this.requireClient(manager, tenant.id, clientId);
      const rows = await this.loadAddresses(manager, tenant.id, clientId);
      return rows.map((row) => this.toAddressDto(row));
    });
  }

  async createAddress(
    userId: string,
    tenantId: string | undefined,
    clientId: string,
    dto: CreateClientAddressDto,
  ): Promise<ClientAddressResponseDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_MANAGE,
      );
      await this.requireClient(manager, tenant.id, clientId, true);

      const label = this.requireNonEmpty(
        dto.label,
        'La etiqueta de la dirección es obligatoria',
      );
      const addressLine = this.requireNonEmptyMultiline(
        dto.addressLine,
        'La dirección es obligatoria',
      );
      const isPrimary = dto.isPrimary === true;

      const repo = manager.getRepository(ClientAddress);
      if (isPrimary) {
        await repo.update(
          { tenantId: tenant.id, clientId, isPrimary: true },
          { isPrimary: false, updatedByUserId: userId },
        );
      }

      const addressType = dto.addressType ?? ClientAddressType.STANDARD;
      const courierAgency =
        addressType === ClientAddressType.AGENCY
          ? this.requireNonEmpty(
              dto.courierAgency ?? '',
              'Debes indicar la agencia de envíos (ej. MRW, Zoom, Tealca)',
            )
          : null;
      const agencyBranch =
        addressType === ClientAddressType.AGENCY
          ? normalizeOptionalText(dto.agencyBranch)
          : null;

      const saved = await repo.save(
        repo.create({
          tenantId: tenant.id,
          clientId,
          label,
          addressType,
          courierAgency,
          agencyBranch,
          addressLine,
          reference: normalizeOptionalText(dto.reference),
          city: normalizeOptionalText(dto.city),
          state: normalizeOptionalText(dto.state),
          deliveryNotes: normalizeMultilineOptionalText(dto.deliveryNotes),
          isPrimary,
          isActive: true,
          createdByUserId: userId,
          updatedByUserId: userId,
        }),
      );

      await this.audit.log(
        tenant.id,
        userId,
        'COMMERCIAL_CLIENT_ADDRESS_CREATED',
        'client_address',
        saved.id,
        { clientId, label: saved.label, isPrimary: saved.isPrimary },
        manager,
      );

      return this.toAddressDto(saved);
    });
  }

  async updateAddress(
    userId: string,
    tenantId: string | undefined,
    clientId: string,
    addressId: string,
    dto: UpdateClientAddressDto,
  ): Promise<ClientAddressResponseDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_MANAGE,
      );
      await this.requireClient(manager, tenant.id, clientId, true);

      const repo = manager.getRepository(ClientAddress);
      const existing = await repo.findOne({
        where: { id: addressId, tenantId: tenant.id, clientId },
      });
      if (!existing) {
        throw new NotFoundException('Dirección no encontrada para el cliente');
      }

      if (dto.label !== undefined) {
        existing.label = this.requireNonEmpty(
          dto.label,
          'La etiqueta de la dirección es obligatoria',
        );
      }
      if (
        dto.addressType !== undefined ||
        dto.courierAgency !== undefined ||
        dto.agencyBranch !== undefined
      ) {
        const nextType = dto.addressType ?? existing.addressType;
        existing.addressType = nextType;
        if (nextType === ClientAddressType.AGENCY) {
          const nextAgency =
            dto.courierAgency !== undefined
              ? dto.courierAgency
              : existing.courierAgency;
          existing.courierAgency = this.requireNonEmpty(
            nextAgency ?? '',
            'Debes indicar la agencia de envíos (ej. MRW, Zoom, Tealca)',
          );
          if (dto.agencyBranch !== undefined) {
            existing.agencyBranch = normalizeOptionalText(dto.agencyBranch);
          }
        } else {
          existing.courierAgency = null;
          existing.agencyBranch = null;
        }
      }
      if (dto.addressLine !== undefined) {
        existing.addressLine = this.requireNonEmptyMultiline(
          dto.addressLine,
          'La dirección es obligatoria',
        );
      }
      if (dto.reference !== undefined) {
        existing.reference = normalizeOptionalText(dto.reference);
      }
      if (dto.city !== undefined) {
        existing.city = normalizeOptionalText(dto.city);
      }
      if (dto.state !== undefined) {
        existing.state = normalizeOptionalText(dto.state);
      }
      if (dto.deliveryNotes !== undefined) {
        existing.deliveryNotes = normalizeMultilineOptionalText(
          dto.deliveryNotes,
        );
      }
      if (dto.isPrimary !== undefined) {
        if (dto.isPrimary && !existing.isActive) {
          throw new BadRequestException(
            'No puedes marcar como principal una dirección inactiva',
          );
        }
        if (dto.isPrimary) {
          await repo
            .createQueryBuilder()
            .update(ClientAddress)
            .set({ isPrimary: false, updatedByUserId: userId })
            .where(
              '"tenantId" = :tenantId AND "clientId" = :clientId AND "isPrimary" = true AND id <> :addressId',
              { tenantId: tenant.id, clientId, addressId: existing.id },
            )
            .execute();
        }
        existing.isPrimary = dto.isPrimary;
      }

      existing.updatedByUserId = userId;
      const saved = await repo.save(existing);

      await this.audit.log(
        tenant.id,
        userId,
        'COMMERCIAL_CLIENT_ADDRESS_UPDATED',
        'client_address',
        saved.id,
        { clientId, label: saved.label, isPrimary: saved.isPrimary },
        manager,
      );

      return this.toAddressDto(saved);
    });
  }

  async setAddressStatus(
    userId: string,
    tenantId: string | undefined,
    clientId: string,
    addressId: string,
    isActive: boolean,
  ): Promise<ClientAddressResponseDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_MANAGE,
      );
      await this.requireClient(manager, tenant.id, clientId, true);

      const repo = manager.getRepository(ClientAddress);
      const existing = await repo.findOne({
        where: { id: addressId, tenantId: tenant.id, clientId },
      });
      if (!existing) {
        throw new NotFoundException('Dirección no encontrada para el cliente');
      }

      const previous = existing.isActive;
      existing.isActive = isActive;
      if (!isActive) {
        existing.isPrimary = false;
      }
      existing.updatedByUserId = userId;
      const saved = await repo.save(existing);

      await this.audit.log(
        tenant.id,
        userId,
        'COMMERCIAL_CLIENT_ADDRESS_STATUS_CHANGED',
        'client_address',
        saved.id,
        { clientId, before: previous, after: saved.isActive },
        manager,
      );

      return this.toAddressDto(saved);
    });
  }

  // ===== CREAT-41: Contactos del cliente =====

  async listContacts(
    userId: string,
    tenantId: string | undefined,
    clientId: string,
  ): Promise<ClientContactResponseDto[]> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_VIEW,
      );
      await this.requireClient(manager, tenant.id, clientId);
      const rows = await this.loadContacts(manager, tenant.id, clientId);
      return rows.map((row) => this.toContactDto(row));
    });
  }

  async createContact(
    userId: string,
    tenantId: string | undefined,
    clientId: string,
    dto: CreateClientContactDto,
  ): Promise<ClientContactResponseDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_MANAGE,
      );
      await this.requireClient(manager, tenant.id, clientId, true);

      const name = this.requireNonEmpty(
        dto.name,
        'El nombre del contacto es obligatorio',
      );
      const isPrimary = dto.isPrimary === true;

      const repo = manager.getRepository(ClientContact);
      if (isPrimary) {
        await repo.update(
          { tenantId: tenant.id, clientId, isPrimary: true },
          { isPrimary: false, updatedByUserId: userId },
        );
      }

      const saved = await repo.save(
        repo.create({
          tenantId: tenant.id,
          clientId,
          name,
          roleOrRelation: normalizeOptionalText(dto.roleOrRelation),
          phone: normalizeOptionalText(dto.phone),
          whatsapp: normalizeOptionalText(dto.whatsapp),
          email: normalizeEmail(dto.email),
          notes: normalizeMultilineOptionalText(dto.notes),
          isPrimary,
          isActive: true,
          createdByUserId: userId,
          updatedByUserId: userId,
        }),
      );

      await this.audit.log(
        tenant.id,
        userId,
        'COMMERCIAL_CLIENT_CONTACT_CREATED',
        'client_contact',
        saved.id,
        { clientId, name: saved.name, isPrimary: saved.isPrimary },
        manager,
      );

      return this.toContactDto(saved);
    });
  }

  async updateContact(
    userId: string,
    tenantId: string | undefined,
    clientId: string,
    contactId: string,
    dto: UpdateClientContactDto,
  ): Promise<ClientContactResponseDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_MANAGE,
      );
      await this.requireClient(manager, tenant.id, clientId, true);

      const repo = manager.getRepository(ClientContact);
      const existing = await repo.findOne({
        where: { id: contactId, tenantId: tenant.id, clientId },
      });
      if (!existing) {
        throw new NotFoundException('Contacto no encontrado para el cliente');
      }

      if (dto.name !== undefined) {
        existing.name = this.requireNonEmpty(
          dto.name,
          'El nombre del contacto es obligatorio',
        );
      }
      if (dto.roleOrRelation !== undefined) {
        existing.roleOrRelation = normalizeOptionalText(dto.roleOrRelation);
      }
      if (dto.phone !== undefined) {
        existing.phone = normalizeOptionalText(dto.phone);
      }
      if (dto.whatsapp !== undefined) {
        existing.whatsapp = normalizeOptionalText(dto.whatsapp);
      }
      if (dto.email !== undefined) {
        existing.email = normalizeEmail(dto.email);
      }
      if (dto.notes !== undefined) {
        existing.notes = normalizeMultilineOptionalText(dto.notes);
      }
      if (dto.isPrimary !== undefined) {
        if (dto.isPrimary && !existing.isActive) {
          throw new BadRequestException(
            'No puedes marcar como principal un contacto inactivo',
          );
        }
        if (dto.isPrimary) {
          await repo
            .createQueryBuilder()
            .update(ClientContact)
            .set({ isPrimary: false, updatedByUserId: userId })
            .where(
              '"tenantId" = :tenantId AND "clientId" = :clientId AND "isPrimary" = true AND id <> :contactId',
              { tenantId: tenant.id, clientId, contactId: existing.id },
            )
            .execute();
        }
        existing.isPrimary = dto.isPrimary;
      }

      existing.updatedByUserId = userId;
      const saved = await repo.save(existing);

      await this.audit.log(
        tenant.id,
        userId,
        'COMMERCIAL_CLIENT_CONTACT_UPDATED',
        'client_contact',
        saved.id,
        { clientId, name: saved.name, isPrimary: saved.isPrimary },
        manager,
      );

      return this.toContactDto(saved);
    });
  }

  async setContactStatus(
    userId: string,
    tenantId: string | undefined,
    clientId: string,
    contactId: string,
    isActive: boolean,
  ): Promise<ClientContactResponseDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_MANAGE,
      );
      await this.requireClient(manager, tenant.id, clientId, true);

      const repo = manager.getRepository(ClientContact);
      const existing = await repo.findOne({
        where: { id: contactId, tenantId: tenant.id, clientId },
      });
      if (!existing) {
        throw new NotFoundException('Contacto no encontrado para el cliente');
      }

      const previous = existing.isActive;
      existing.isActive = isActive;
      if (!isActive) {
        existing.isPrimary = false;
      }
      existing.updatedByUserId = userId;
      const saved = await repo.save(existing);

      await this.audit.log(
        tenant.id,
        userId,
        'COMMERCIAL_CLIENT_CONTACT_STATUS_CHANGED',
        'client_contact',
        saved.id,
        { clientId, before: previous, after: saved.isActive },
        manager,
      );

      return this.toContactDto(saved);
    });
  }

  // ===== Contrato compartido para selección en pedido y snapshot de entrega (Ola 2 y Ola 4) =====

  async getDeliveryOptions(
    userId: string,
    tenantId: string | undefined,
    clientId: string,
  ): Promise<ClientDeliveryOptionsResponseDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_VIEW,
      );

      const client = await this.requireClient(manager, tenant.id, clientId);
      const [addresses, contacts] = await Promise.all([
        this.loadAddresses(manager, tenant.id, client.id, true),
        this.loadContacts(manager, tenant.id, client.id, true),
      ]);

      const defaultSnapshot = await this.buildDeliverySnapshot(
        manager,
        tenant.id,
        client.id,
      );

      return {
        clientId: client.id,
        clientName: client.fullName,
        addresses: addresses.map((a) => this.toAddressDto(a)),
        contacts: contacts.map((c) => this.toContactDto(c)),
        defaultSnapshot,
      };
    });
  }

  async buildDeliverySnapshot(
    manager: EntityManager,
    tenantId: string,
    clientId: string,
    addressId?: string | null,
    contactId?: string | null,
  ): Promise<ClientDeliverySnapshotDto> {
    const client = await this.requireClient(manager, tenantId, clientId);

    let address: ClientAddress | null = null;
    if (addressId) {
      address = await manager.getRepository(ClientAddress).findOne({
        where: { id: addressId, tenantId, clientId, isActive: true },
      });
      if (!address) {
        throw new BadRequestException(
          'La dirección seleccionada no está activa o no pertenece al cliente',
        );
      }
    } else {
      address = await manager.getRepository(ClientAddress).findOne({
        where: { tenantId, clientId, isPrimary: true, isActive: true },
      });
    }

    let contact: ClientContact | null = null;
    if (contactId) {
      contact = await manager.getRepository(ClientContact).findOne({
        where: { id: contactId, tenantId, clientId, isActive: true },
      });
      if (!contact) {
        throw new BadRequestException(
          'El contacto seleccionado no está activo o no pertenece al cliente',
        );
      }
    } else {
      contact = await manager.getRepository(ClientContact).findOne({
        where: { tenantId, clientId, isPrimary: true, isActive: true },
      });
    }

    return {
      clientId: client.id,
      clientName: client.fullName,
      clientWhatsapp: client.whatsapp,
      clientPhone: client.phone,
      addressId: address?.id ?? null,
      addressLabel: address?.label ?? null,
      addressType: address?.addressType ?? null,
      courierAgency: address?.courierAgency ?? null,
      agencyBranch: address?.agencyBranch ?? null,
      addressLine: address?.addressLine ?? null,
      reference: address?.reference ?? null,
      city: address?.city ?? null,
      state: address?.state ?? null,
      deliveryNotes: address?.deliveryNotes ?? null,
      contactId: contact?.id ?? null,
      contactName: contact?.name ?? null,
      contactRole: contact?.roleOrRelation ?? null,
      contactPhone: contact?.phone ?? null,
      contactWhatsapp: contact?.whatsapp ?? null,
      capturedAt: new Date().toISOString(),
    };
  }

  // ===== Helpers internos =====

  private async findPossibleDuplicates(
    manager: EntityManager,
    tenantId: string,
    input: CheckClientDuplicatesDto,
  ): Promise<ClientDuplicateMatchDto[]> {
    const normName = input.fullName?.trim()
      ? normalizeTextKey(input.fullName)
      : null;
    const normDoc = normalizeDocument(input.documentType, input.documentNumber);
    const digits = Array.from(
      new Set(
        [normalizeDigits(input.whatsapp), normalizeDigits(input.phone)].filter(
          (v): v is string => !!v && v.length >= 6,
        ),
      ),
    );

    if (!normName && !normDoc && digits.length === 0) {
      return [];
    }

    const qb = manager
      .createQueryBuilder(Client, 'c')
      .where('c."tenantId" = :tenantId', { tenantId });

    if (input.excludeClientId) {
      qb.andWhere('c.id <> :excludeClientId', {
        excludeClientId: input.excludeClientId,
      });
    }

    const conditions: string[] = [];
    const params: Record<string, string | string[]> = {};

    if (normDoc) {
      conditions.push('c."normalizedDocument" = :normDoc');
      params.normDoc = normDoc;
    }
    if (digits.length > 0) {
      conditions.push(
        'c."normalizedWhatsapp" IN (:...digits)',
        'c."normalizedPhone" IN (:...digits)',
      );
      params.digits = digits;
    }
    if (normName) {
      conditions.push('c."normalizedName" = :normName');
      params.normName = normName;
    }

    const matches = await qb
      .andWhere(`(${conditions.join(' OR ')})`, params)
      .orderBy('c."isActive"', 'DESC')
      .addOrderBy('c."normalizedName"', 'ASC')
      .take(10)
      .getMany();

    return matches.map((row) => {
      const reasons: ClientDuplicateReason[] = [];
      if (normDoc && row.normalizedDocument === normDoc) {
        reasons.push('DOCUMENT');
      }
      if (
        digits.length > 0 &&
        ((row.normalizedWhatsapp && digits.includes(row.normalizedWhatsapp)) ||
          (row.normalizedPhone && digits.includes(row.normalizedPhone)))
      ) {
        reasons.push('PHONE');
      }
      if (normName && row.normalizedName === normName) {
        reasons.push('NAME');
      }
      return {
        id: row.id,
        fullName: row.fullName,
        documentDisplay: formatDocumentDisplay(
          row.documentType,
          row.documentNumber,
        ),
        whatsapp: row.whatsapp,
        phone: row.phone,
        isActive: row.isActive,
        reasons,
      };
    });
  }

  private async countRelations(
    manager: EntityManager,
    tenantId: string,
    clientIds: string[],
  ) {
    const addresses = new Map<string, number>();
    const contacts = new Map<string, number>();
    const orders = new Map<string, number>();
    const pendingBalances = new Map<string, CurrencyAmountSummaryDto[]>();
    const totalPurchased = new Map<string, CurrencyAmountSummaryDto[]>();
    if (clientIds.length === 0) {
      return { addresses, contacts, orders, pendingBalances, totalPurchased };
    }

    const [addrRows, contactRows, orderRows, currencyRows] = await Promise.all([
      manager
        .createQueryBuilder(ClientAddress, 'a')
        .select('a."clientId"', 'clientId')
        .addSelect('COUNT(*)::int', 'total')
        .where(
          'a."tenantId" = :tenantId AND a."clientId" IN (:...clientIds) AND a."isActive" = true',
          { tenantId, clientIds },
        )
        .groupBy('a."clientId"')
        .getRawMany<{ clientId: string; total: number }>(),
      manager
        .createQueryBuilder(ClientContact, 'ct')
        .select('ct."clientId"', 'clientId')
        .addSelect('COUNT(*)::int', 'total')
        .where(
          'ct."tenantId" = :tenantId AND ct."clientId" IN (:...clientIds) AND ct."isActive" = true',
          { tenantId, clientIds },
        )
        .groupBy('ct."clientId"')
        .getRawMany<{ clientId: string; total: number }>(),
      manager
        .createQueryBuilder(Order, 'o')
        .select('o."clientId"', 'clientId')
        .addSelect('COUNT(*)::int', 'total')
        .where(
          'o."tenantId" = :tenantId AND o."clientId" IN (:...clientIds) AND o.status <> :cancelled',
          {
            tenantId,
            clientIds,
            cancelled: OrderStatus.CANCELLED,
          },
        )
        .groupBy('o."clientId"')
        .getRawMany<{ clientId: string; total: number }>(),
      manager
        .createQueryBuilder(Order, 'o')
        .select('o."clientId"', 'clientId')
        .addSelect('o."currencyCode"', 'currencyCode')
        .addSelect('COALESCE(SUM(o."totalAmount"), 0)', 'totalAmount')
        .addSelect(
          'COALESCE(SUM(CASE WHEN o."balanceAmount" > 0 THEN o."balanceAmount" ELSE 0 END), 0)',
          'pendingAmount',
        )
        .where(
          'o."tenantId" = :tenantId AND o."clientId" IN (:...clientIds) AND o.status <> :cancelled',
          {
            tenantId,
            clientIds,
            cancelled: OrderStatus.CANCELLED,
          },
        )
        .groupBy('o."clientId"')
        .addGroupBy('o."currencyCode"')
        .orderBy('o."currencyCode"', 'ASC')
        .getRawMany<{
          clientId: string;
          currencyCode: string;
          totalAmount: string;
          pendingAmount: string;
        }>(),
    ]);

    for (const r of addrRows) addresses.set(r.clientId, Number(r.total));
    for (const r of contactRows) contacts.set(r.clientId, Number(r.total));
    for (const r of orderRows) orders.set(r.clientId, Number(r.total));
    for (const r of currencyRows) {
      const totalVal = Number(r.totalAmount ?? 0);
      if (totalVal > 0) {
        const list = totalPurchased.get(r.clientId) ?? [];
        list.push({
          currencyCode: r.currencyCode,
          amount: totalVal.toFixed(2),
        });
        totalPurchased.set(r.clientId, list);
      }
      const pendingVal = Number(r.pendingAmount ?? 0);
      if (pendingVal > 0) {
        const list = pendingBalances.get(r.clientId) ?? [];
        list.push({
          currencyCode: r.currencyCode,
          amount: pendingVal.toFixed(2),
        });
        pendingBalances.set(r.clientId, list);
      }
    }
    return { addresses, contacts, orders, pendingBalances, totalPurchased };
  }

  private async loadAddresses(
    manager: EntityManager,
    tenantId: string,
    clientId: string,
    onlyActive = false,
  ) {
    return manager.getRepository(ClientAddress).find({
      where: onlyActive
        ? { tenantId, clientId, isActive: true }
        : { tenantId, clientId },
      order: { isPrimary: 'DESC', isActive: 'DESC', createdAt: 'ASC' },
    });
  }

  private async loadContacts(
    manager: EntityManager,
    tenantId: string,
    clientId: string,
    onlyActive = false,
  ) {
    return manager.getRepository(ClientContact).find({
      where: onlyActive
        ? { tenantId, clientId, isActive: true }
        : { tenantId, clientId },
      order: { isPrimary: 'DESC', isActive: 'DESC', createdAt: 'ASC' },
    });
  }

  private async requireClient(
    manager: EntityManager,
    tenantId: string,
    clientId: string,
    lock = false,
  ): Promise<Client> {
    const qb = manager
      .createQueryBuilder(Client, 'c')
      .where('c.id = :clientId AND c."tenantId" = :tenantId', {
        clientId,
        tenantId,
      });
    if (lock) qb.setLock('pessimistic_write');
    const client = await qb.getOne();
    if (!client) {
      throw new NotFoundException('Cliente no encontrado en la empresa activa');
    }
    return client;
  }

  private async requireTenant(
    manager: EntityManager,
    userId: string,
    tenantId: string | undefined,
    permission: TenantPermission,
  ): Promise<Tenant> {
    await this.authorization.requirePermission(
      userId,
      tenantId,
      permission,
      manager,
    );
    const tenant = await manager.getRepository(Tenant).findOne({
      where: { id: tenantId },
    });
    if (!tenant || tenant.status !== TenantStatus.ACTIVE) {
      throw new ForbiddenException('Empresa activa no disponible');
    }
    return tenant;
  }

  private requireNonEmpty(value: string, message: string): string {
    const cleaned = collapseSpaces(value ?? '');
    if (!cleaned) throw new BadRequestException(message);
    return cleaned;
  }

  private requireNonEmptyMultiline(value: string, message: string): string {
    const cleaned = (value ?? '').trim();
    if (!cleaned) throw new BadRequestException(message);
    return cleaned;
  }

  private toClientDto(
    row: ClientListRow,
    addressesCount: number,
    contactsCount: number,
    ordersCount = 0,
    pendingBalancesByCurrency: CurrencyAmountSummaryDto[] = [],
  ): ClientResponseDto {
    return {
      id: row.id,
      tenantId: row.tenantId,
      fullName: row.fullName,
      documentType: row.documentType,
      documentNumber: row.documentNumber,
      documentDisplay: formatDocumentDisplay(
        row.documentType,
        row.documentNumber,
      ),
      phone: row.phone,
      whatsapp: row.whatsapp,
      email: row.email,
      instagram: row.instagram,
      notes: row.notes,
      isActive: row.isActive,
      addressesCount,
      contactsCount,
      ordersCount,
      pendingBalancesByCurrency,
      createdByUserId: row.createdByUserId,
      updatedByUserId: row.updatedByUserId,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private toAddressDto(row: ClientAddress): ClientAddressResponseDto {
    return {
      id: row.id,
      tenantId: row.tenantId,
      clientId: row.clientId,
      label: row.label,
      addressType: row.addressType,
      courierAgency: row.courierAgency,
      agencyBranch: row.agencyBranch,
      addressLine: row.addressLine,
      reference: row.reference,
      city: row.city,
      state: row.state,
      deliveryNotes: row.deliveryNotes,
      isPrimary: row.isPrimary,
      isActive: row.isActive,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private toContactDto(row: ClientContact): ClientContactResponseDto {
    return {
      id: row.id,
      tenantId: row.tenantId,
      clientId: row.clientId,
      name: row.name,
      roleOrRelation: row.roleOrRelation,
      phone: row.phone,
      whatsapp: row.whatsapp,
      email: row.email,
      notes: row.notes,
      isPrimary: row.isPrimary,
      isActive: row.isActive,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
