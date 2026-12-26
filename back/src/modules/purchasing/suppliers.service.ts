import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import {
  collapseSpaces,
  formatDocumentDisplay,
  normalizeDigits,
  normalizeDocument,
  normalizeEmail,
  normalizeMultilineOptionalText,
  normalizeOptionalText,
  normalizeTextKey,
} from '../commercial/commercial-normalization';
import { AuditService } from '../tenants/audit.service';
import {
  TenantAuthorizationService,
  TenantPermission,
} from '../tenants/tenant-authorization.service';
import { Tenant, TenantStatus } from '../tenants/tenant.entity';
import {
  CheckSupplierDuplicatesDto,
  CreateSupplierContactDto,
  CreateSupplierDto,
  SupplierContactResponseDto,
  SupplierDetailResponseDto,
  SupplierDuplicateMatchDto,
  SupplierDuplicateReason,
  SupplierListQueryDto,
  SupplierPageDto,
  SupplierResponseDto,
  UpdateSupplierContactDto,
  UpdateSupplierDto,
} from './supplier.dto';
import {
  Supplier,
  SupplierContact,
  SupplierDocumentType,
  SupplierPersonType,
} from './supplier.entity';
import { Purchase, PurchaseStatus } from './purchase.entity';

type PrimaryContactInfo = {
  name: string;
  phone: string | null;
};

@Injectable()
export class SuppliersService {
  constructor(
    private readonly database: DataSource,
    private readonly authorization: TenantAuthorizationService,
    private readonly audit: AuditService,
  ) {}

  async list(
    userId: string,
    tenantId: string | undefined,
    query: SupplierListQueryDto,
  ): Promise<SupplierPageDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_VIEW,
      );

      const page = Math.max(1, query.page ?? 1);
      const pageSize = query.pageSize ?? 10;
      const status = query.status ?? 'all';
      const personType = query.personType ?? 'all';
      const sort = query.sort ?? 'name';

      const qb = manager
        .createQueryBuilder(Supplier, 's')
        .where('s."tenantId" = :tenantId', { tenantId: tenant.id });

      if (status === 'active') {
        qb.andWhere('s."isActive" = true');
      } else if (status === 'inactive') {
        qb.andWhere('s."isActive" = false');
      }

      if (personType !== 'all') {
        qb.andWhere('s."personType" = :personType', { personType });
      }

      const rawSearch = query.search?.trim() ?? '';
      if (rawSearch.length > 0) {
        const textPattern = `%${normalizeTextKey(rawSearch)}%`;
        const digits = normalizeDigits(rawSearch);
        const doc = normalizeDocument(null, rawSearch);
        const conditions = [
          's."normalizedName" LIKE :textPattern',
          `LOWER(COALESCE(s.email, '')) LIKE :textPattern`,
        ];
        const params: Record<string, string> = { textPattern };
        if (doc && doc.length >= 2) {
          conditions.push('s."normalizedDocument" LIKE :docPattern');
          params.docPattern = `%${doc}%`;
        }
        if (digits && digits.length >= 3) {
          conditions.push('s."normalizedPhone" LIKE :digitsPattern');
          conditions.push('s."normalizedWhatsapp" LIKE :digitsPattern');
          params.digitsPattern = `%${digits}%`;
        }
        qb.andWhere(`(${conditions.join(' OR ')})`, params);
      }

      const total = await qb.getCount();

      switch (sort) {
        case '-name':
          qb.orderBy('s."normalizedName"', 'DESC').addOrderBy('s.id', 'ASC');
          break;
        case 'recent':
          qb.orderBy('s."createdAt"', 'DESC').addOrderBy('s.id', 'DESC');
          break;
        case '-recent':
          qb.orderBy('s."createdAt"', 'ASC').addOrderBy('s.id', 'ASC');
          break;
        default:
          qb.orderBy('s."normalizedName"', 'ASC').addOrderBy('s.id', 'ASC');
          break;
      }

      const rows = await qb
        .skip((page - 1) * pageSize)
        .take(pageSize)
        .getMany();

      const [contactSummary, purchaseSummary, statsRow] = await Promise.all([
        this.loadContactsSummary(
          manager,
          tenant.id,
          rows.map((r) => r.id),
        ),
        this.loadPurchasesSummary(
          manager,
          tenant.id,
          rows.map((r) => r.id),
        ),
        manager
          .createQueryBuilder(Supplier, 's')
          .select('COUNT(*)::int', 'total')
          .addSelect(
            'COUNT(*) FILTER (WHERE s."isActive" = true)::int',
            'active',
          )
          .addSelect(
            'COUNT(*) FILTER (WHERE s."isActive" = false)::int',
            'inactive',
          )
          .addSelect(
            `COUNT(*) FILTER (WHERE s."personType" = 'LEGAL')::int`,
            'legal',
          )
          .addSelect(
            `COUNT(*) FILTER (WHERE s."personType" = 'NATURAL')::int`,
            'natural',
          )
          .where('s."tenantId" = :tenantId', { tenantId: tenant.id })
          .getRawOne<{
            total: number;
            active: number;
            inactive: number;
            legal: number;
            natural: number;
          }>(),
      ]);

      return {
        items: rows.map((row) =>
          this.toSupplierDto(
            row,
            contactSummary.counts.get(row.id) ?? 0,
            contactSummary.primaries.get(row.id) ?? null,
            purchaseSummary.counts.get(row.id) ?? 0,
            purchaseSummary.balances.get(row.id) ?? [],
          ),
        ),
        total,
        page,
        pageSize,
        totalPages: total > 0 ? Math.ceil(total / pageSize) : 1,
        stats: {
          total: Number(statsRow?.total ?? 0),
          active: Number(statsRow?.active ?? 0),
          inactive: Number(statsRow?.inactive ?? 0),
          legal: Number(statsRow?.legal ?? 0),
          natural: Number(statsRow?.natural ?? 0),
        },
      };
    });
  }

  async checkDuplicates(
    userId: string,
    tenantId: string | undefined,
    dto: CheckSupplierDuplicatesDto,
  ): Promise<SupplierDuplicateMatchDto[]> {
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
    supplierId: string,
  ): Promise<SupplierDetailResponseDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_VIEW,
      );
      const supplier = await this.requireSupplier(
        manager,
        tenant.id,
        supplierId,
      );
      const [contacts, purchaseSummary] = await Promise.all([
        this.loadContacts(manager, tenant.id, supplier.id),
        this.loadPurchasesSummary(manager, tenant.id, [supplier.id]),
      ]);
      const activeContacts = contacts.filter((c) => c.isActive);
      const primary = activeContacts.find((c) => c.isPrimary) ?? null;

      return {
        ...this.toSupplierDto(
          supplier,
          activeContacts.length,
          primary
            ? { name: primary.name, phone: primary.whatsapp ?? primary.phone }
            : null,
          purchaseSummary.counts.get(supplier.id) ?? 0,
          purchaseSummary.balances.get(supplier.id) ?? [],
        ),
        contacts: contacts.map((c) => this.toContactDto(c)),
      };
    });
  }

  async create(
    userId: string,
    tenantId: string | undefined,
    dto: CreateSupplierDto,
  ): Promise<SupplierResponseDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_MANAGE,
      );

      const name = this.requireNonEmpty(
        dto.name,
        'El nombre o razón social del proveedor es obligatorio',
      );
      const personType = dto.personType ?? SupplierPersonType.LEGAL;
      const documentNumber = normalizeOptionalText(dto.documentNumber);
      const documentType: SupplierDocumentType | null = documentNumber
        ? (dto.documentType ??
          (personType === SupplierPersonType.LEGAL
            ? SupplierDocumentType.J
            : SupplierDocumentType.V))
        : null;
      const phone = normalizeOptionalText(dto.phone);
      const whatsapp = normalizeOptionalText(dto.whatsapp);
      const email = normalizeEmail(dto.email);
      const address = normalizeOptionalText(dto.address);
      const notes = normalizeMultilineOptionalText(dto.notes);

      const entity = manager.getRepository(Supplier).create({
        tenantId: tenant.id,
        personType,
        name,
        normalizedName: normalizeTextKey(name),
        documentType,
        documentNumber,
        normalizedDocument: documentNumber
          ? normalizeDocument(documentType, documentNumber)
          : null,
        phone,
        normalizedPhone: normalizeDigits(phone),
        whatsapp,
        normalizedWhatsapp: normalizeDigits(whatsapp),
        email,
        address,
        notes,
        isActive: dto.isActive ?? true,
        createdByUserId: userId,
        updatedByUserId: userId,
      });

      const saved = await manager.getRepository(Supplier).save(entity);

      await this.audit.log(
        tenant.id,
        userId,
        'PURCHASING_SUPPLIER_CREATED',
        'supplier',
        saved.id,
        {
          personType: saved.personType,
          name: saved.name,
          documentDisplay: formatDocumentDisplay(
            saved.documentType,
            saved.documentNumber,
          ),
          isActive: saved.isActive,
        },
        manager,
      );

      return this.toSupplierDto(saved, 0, null);
    });
  }

  async update(
    userId: string,
    tenantId: string | undefined,
    supplierId: string,
    dto: UpdateSupplierDto,
  ): Promise<SupplierResponseDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_MANAGE,
      );
      const supplier = await this.requireSupplier(
        manager,
        tenant.id,
        supplierId,
        true,
      );

      const before = {
        personType: supplier.personType,
        name: supplier.name,
        documentDisplay: formatDocumentDisplay(
          supplier.documentType,
          supplier.documentNumber,
        ),
        phone: supplier.phone,
        whatsapp: supplier.whatsapp,
        email: supplier.email,
      };

      if (dto.personType !== undefined) {
        supplier.personType = dto.personType;
      }
      if (dto.name !== undefined) {
        const cleaned = this.requireNonEmpty(
          dto.name,
          'El nombre o razón social del proveedor es obligatorio',
        );
        supplier.name = cleaned;
        supplier.normalizedName = normalizeTextKey(cleaned);
      }
      if (dto.documentNumber !== undefined || dto.documentType !== undefined) {
        const nextNumber =
          dto.documentNumber !== undefined
            ? normalizeOptionalText(dto.documentNumber)
            : supplier.documentNumber;
        const nextType: SupplierDocumentType | null = nextNumber
          ? (dto.documentType ??
            supplier.documentType ??
            (supplier.personType === SupplierPersonType.LEGAL
              ? SupplierDocumentType.J
              : SupplierDocumentType.V))
          : null;
        supplier.documentNumber = nextNumber;
        supplier.documentType = nextType;
        supplier.normalizedDocument = nextNumber
          ? normalizeDocument(nextType, nextNumber)
          : null;
      }
      if (dto.phone !== undefined) {
        supplier.phone = normalizeOptionalText(dto.phone);
        supplier.normalizedPhone = normalizeDigits(supplier.phone);
      }
      if (dto.whatsapp !== undefined) {
        supplier.whatsapp = normalizeOptionalText(dto.whatsapp);
        supplier.normalizedWhatsapp = normalizeDigits(supplier.whatsapp);
      }
      if (dto.email !== undefined) {
        supplier.email = normalizeEmail(dto.email);
      }
      if (dto.address !== undefined) {
        supplier.address = normalizeOptionalText(dto.address);
      }
      if (dto.notes !== undefined) {
        supplier.notes = normalizeMultilineOptionalText(dto.notes);
      }

      supplier.updatedByUserId = userId;
      const saved = await manager.getRepository(Supplier).save(supplier);
      const summary = await this.loadContactsSummary(manager, tenant.id, [
        saved.id,
      ]);

      await this.audit.log(
        tenant.id,
        userId,
        'PURCHASING_SUPPLIER_UPDATED',
        'supplier',
        saved.id,
        {
          before,
          after: {
            personType: saved.personType,
            name: saved.name,
            documentDisplay: formatDocumentDisplay(
              saved.documentType,
              saved.documentNumber,
            ),
            phone: saved.phone,
            whatsapp: saved.whatsapp,
            email: saved.email,
          },
        },
        manager,
      );

      return this.toSupplierDto(
        saved,
        summary.counts.get(saved.id) ?? 0,
        summary.primaries.get(saved.id) ?? null,
      );
    });
  }

  async setStatus(
    userId: string,
    tenantId: string | undefined,
    supplierId: string,
    isActive: boolean,
  ): Promise<SupplierResponseDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_MANAGE,
      );
      const supplier = await this.requireSupplier(
        manager,
        tenant.id,
        supplierId,
        true,
      );

      const previous = supplier.isActive;
      supplier.isActive = isActive;
      supplier.updatedByUserId = userId;
      const saved = await manager.getRepository(Supplier).save(supplier);
      const summary = await this.loadContactsSummary(manager, tenant.id, [
        saved.id,
      ]);

      await this.audit.log(
        tenant.id,
        userId,
        'PURCHASING_SUPPLIER_STATUS_CHANGED',
        'supplier',
        saved.id,
        { previous, isActive: saved.isActive },
        manager,
      );

      return this.toSupplierDto(
        saved,
        summary.counts.get(saved.id) ?? 0,
        summary.primaries.get(saved.id) ?? null,
      );
    });
  }

  // ===== Contactos de proveedor (CREAT-56 / CRX-067) =====

  async listContacts(
    userId: string,
    tenantId: string | undefined,
    supplierId: string,
  ): Promise<SupplierContactResponseDto[]> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_VIEW,
      );
      await this.requireSupplier(manager, tenant.id, supplierId);
      const rows = await this.loadContacts(manager, tenant.id, supplierId);
      return rows.map((c) => this.toContactDto(c));
    });
  }

  async createContact(
    userId: string,
    tenantId: string | undefined,
    supplierId: string,
    dto: CreateSupplierContactDto,
  ): Promise<SupplierContactResponseDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_MANAGE,
      );
      const supplier = await this.requireSupplier(
        manager,
        tenant.id,
        supplierId,
        true,
      );

      const name = this.requireNonEmpty(
        dto.name,
        'El nombre del contacto es obligatorio',
      );
      const isPrimary = dto.isPrimary === true;

      if (isPrimary) {
        await this.clearPrimaryContact(manager, tenant.id, supplier.id);
      }

      const contact = manager.getRepository(SupplierContact).create({
        tenantId: tenant.id,
        supplierId: supplier.id,
        name,
        roleOrDepartment: normalizeOptionalText(dto.roleOrDepartment),
        phone: normalizeOptionalText(dto.phone),
        whatsapp: normalizeOptionalText(dto.whatsapp),
        email: normalizeEmail(dto.email),
        notes: normalizeMultilineOptionalText(dto.notes),
        isPrimary,
        isActive: true,
        createdByUserId: userId,
        updatedByUserId: userId,
      });

      const saved = await manager.getRepository(SupplierContact).save(contact);

      await this.audit.log(
        tenant.id,
        userId,
        'PURCHASING_SUPPLIER_CONTACT_CREATED',
        'supplier_contact',
        saved.id,
        {
          supplierId: supplier.id,
          name: saved.name,
          isPrimary: saved.isPrimary,
        },
        manager,
      );

      return this.toContactDto(saved);
    });
  }

  async updateContact(
    userId: string,
    tenantId: string | undefined,
    supplierId: string,
    contactId: string,
    dto: UpdateSupplierContactDto,
  ): Promise<SupplierContactResponseDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_MANAGE,
      );
      await this.requireSupplier(manager, tenant.id, supplierId, true);
      const contact = await this.requireContact(
        manager,
        tenant.id,
        supplierId,
        contactId,
        true,
      );

      if (dto.name !== undefined) {
        contact.name = this.requireNonEmpty(
          dto.name,
          'El nombre del contacto es obligatorio',
        );
      }
      if (dto.roleOrDepartment !== undefined) {
        contact.roleOrDepartment = normalizeOptionalText(dto.roleOrDepartment);
      }
      if (dto.phone !== undefined) {
        contact.phone = normalizeOptionalText(dto.phone);
      }
      if (dto.whatsapp !== undefined) {
        contact.whatsapp = normalizeOptionalText(dto.whatsapp);
      }
      if (dto.email !== undefined) {
        contact.email = normalizeEmail(dto.email);
      }
      if (dto.notes !== undefined) {
        contact.notes = normalizeMultilineOptionalText(dto.notes);
      }
      if (dto.isPrimary !== undefined) {
        if (dto.isPrimary && !contact.isActive) {
          throw new BadRequestException(
            'No se puede marcar como principal un contacto inactivo',
          );
        }
        if (dto.isPrimary && !contact.isPrimary) {
          await this.clearPrimaryContact(
            manager,
            tenant.id,
            supplierId,
            contact.id,
          );
        }
        contact.isPrimary = dto.isPrimary;
      }

      contact.updatedByUserId = userId;
      const saved = await manager.getRepository(SupplierContact).save(contact);

      await this.audit.log(
        tenant.id,
        userId,
        'PURCHASING_SUPPLIER_CONTACT_UPDATED',
        'supplier_contact',
        saved.id,
        {
          supplierId,
          name: saved.name,
          isPrimary: saved.isPrimary,
        },
        manager,
      );

      return this.toContactDto(saved);
    });
  }

  async setContactStatus(
    userId: string,
    tenantId: string | undefined,
    supplierId: string,
    contactId: string,
    isActive: boolean,
  ): Promise<SupplierContactResponseDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_MANAGE,
      );
      await this.requireSupplier(manager, tenant.id, supplierId, true);
      const contact = await this.requireContact(
        manager,
        tenant.id,
        supplierId,
        contactId,
        true,
      );

      const previous = contact.isActive;
      contact.isActive = isActive;
      if (!isActive) {
        contact.isPrimary = false;
      }
      contact.updatedByUserId = userId;
      const saved = await manager.getRepository(SupplierContact).save(contact);

      await this.audit.log(
        tenant.id,
        userId,
        'PURCHASING_SUPPLIER_CONTACT_STATUS_CHANGED',
        'supplier_contact',
        saved.id,
        { supplierId, previous, isActive: saved.isActive },
        manager,
      );

      return this.toContactDto(saved);
    });
  }

  // ===== Helpers internos =====

  private async findPossibleDuplicates(
    manager: EntityManager,
    tenantId: string,
    dto: CheckSupplierDuplicatesDto,
  ): Promise<SupplierDuplicateMatchDto[]> {
    const docRaw = normalizeOptionalText(dto.documentNumber);
    const normDoc = docRaw
      ? normalizeDocument(dto.documentType ?? null, docRaw)
      : null;
    const normName = dto.name ? normalizeTextKey(dto.name) : '';
    const digits = Array.from(
      new Set(
        [normalizeDigits(dto.phone), normalizeDigits(dto.whatsapp)].filter(
          (v): v is string => !!v && v.length >= 6,
        ),
      ),
    );

    const conditions: string[] = [];
    const params: Record<string, unknown> = { tenantId };
    if (normDoc && normDoc.length >= 4) {
      conditions.push('s."normalizedDocument" = :normDoc');
      params.normDoc = normDoc;
    }
    if (digits.length > 0) {
      conditions.push(
        '(s."normalizedPhone" IN (:...digits) OR s."normalizedWhatsapp" IN (:...digits))',
      );
      params.digits = digits;
    }
    if (normName.length >= 3) {
      conditions.push('s."normalizedName" = :normName');
      params.normName = normName;
    }
    if (conditions.length === 0) return [];

    const qb = manager
      .createQueryBuilder(Supplier, 's')
      .where('s."tenantId" = :tenantId', { tenantId });
    if (dto.excludeSupplierId) {
      qb.andWhere('s.id <> :excludeId', { excludeId: dto.excludeSupplierId });
    }
    const matches = await qb
      .andWhere(`(${conditions.join(' OR ')})`, params)
      .orderBy('s."isActive"', 'DESC')
      .addOrderBy('s."normalizedName"', 'ASC')
      .take(10)
      .getMany();

    return matches.map((row) => {
      const reasons: SupplierDuplicateReason[] = [];
      if (normDoc && row.normalizedDocument === normDoc) {
        reasons.push('DOCUMENT');
      }
      if (
        digits.length > 0 &&
        ((row.normalizedPhone && digits.includes(row.normalizedPhone)) ||
          (row.normalizedWhatsapp && digits.includes(row.normalizedWhatsapp)))
      ) {
        reasons.push('PHONE');
      }
      if (normName && row.normalizedName === normName) {
        reasons.push('NAME');
      }
      return {
        id: row.id,
        personType: row.personType,
        name: row.name,
        documentDisplay: formatDocumentDisplay(
          row.documentType,
          row.documentNumber,
        ),
        phone: row.phone,
        whatsapp: row.whatsapp,
        isActive: row.isActive,
        reasons,
      };
    });
  }

  private async loadContactsSummary(
    manager: EntityManager,
    tenantId: string,
    supplierIds: string[],
  ) {
    const counts = new Map<string, number>();
    const primaries = new Map<string, PrimaryContactInfo>();
    if (supplierIds.length === 0) return { counts, primaries };

    const [countRows, primaryRows] = await Promise.all([
      manager
        .createQueryBuilder(SupplierContact, 'ct')
        .select('ct."supplierId"', 'supplierId')
        .addSelect('COUNT(*)::int', 'total')
        .where(
          'ct."tenantId" = :tenantId AND ct."supplierId" IN (:...supplierIds) AND ct."isActive" = true',
          { tenantId, supplierIds },
        )
        .groupBy('ct."supplierId"')
        .getRawMany<{ supplierId: string; total: number }>(),
      manager
        .createQueryBuilder(SupplierContact, 'ct')
        .where(
          'ct."tenantId" = :tenantId AND ct."supplierId" IN (:...supplierIds) AND ct."isActive" = true AND ct."isPrimary" = true',
          { tenantId, supplierIds },
        )
        .getMany(),
    ]);

    for (const r of countRows) counts.set(r.supplierId, Number(r.total));
    for (const c of primaryRows) {
      primaries.set(c.supplierId, {
        name: c.name,
        phone: c.whatsapp ?? c.phone,
      });
    }
    return { counts, primaries };
  }

  private async loadContacts(
    manager: EntityManager,
    tenantId: string,
    supplierId: string,
  ): Promise<SupplierContact[]> {
    return manager.getRepository(SupplierContact).find({
      where: { tenantId, supplierId },
      order: { isPrimary: 'DESC', isActive: 'DESC', createdAt: 'ASC' },
    });
  }

  private async clearPrimaryContact(
    manager: EntityManager,
    tenantId: string,
    supplierId: string,
    excludeContactId?: string,
  ) {
    const qb = manager
      .createQueryBuilder()
      .update(SupplierContact)
      .set({ isPrimary: false })
      .where(
        '"tenantId" = :tenantId AND "supplierId" = :supplierId AND "isPrimary" = true',
        { tenantId, supplierId },
      );
    if (excludeContactId) {
      qb.andWhere('id <> :excludeContactId', { excludeContactId });
    }
    await qb.execute();
  }

  private async requireSupplier(
    manager: EntityManager,
    tenantId: string,
    supplierId: string,
    lock = false,
  ): Promise<Supplier> {
    const qb = manager
      .createQueryBuilder(Supplier, 's')
      .where('s.id = :supplierId AND s."tenantId" = :tenantId', {
        supplierId,
        tenantId,
      });
    if (lock) qb.setLock('pessimistic_write');
    const supplier = await qb.getOne();
    if (!supplier) {
      throw new NotFoundException(
        'Proveedor no encontrado en la empresa activa',
      );
    }
    return supplier;
  }

  private async requireContact(
    manager: EntityManager,
    tenantId: string,
    supplierId: string,
    contactId: string,
    lock = false,
  ): Promise<SupplierContact> {
    const qb = manager
      .createQueryBuilder(SupplierContact, 'ct')
      .where(
        'ct.id = :contactId AND ct."supplierId" = :supplierId AND ct."tenantId" = :tenantId',
        { contactId, supplierId, tenantId },
      );
    if (lock) qb.setLock('pessimistic_write');
    const contact = await qb.getOne();
    if (!contact) {
      throw new NotFoundException(
        'Contacto de proveedor no encontrado en la empresa activa',
      );
    }
    return contact;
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

  private async loadPurchasesSummary(
    manager: EntityManager,
    tenantId: string,
    supplierIds: string[],
  ) {
    const counts = new Map<string, number>();
    const balances = new Map<
      string,
      { currencyCode: string; amount: string }[]
    >();
    if (supplierIds.length === 0) return { counts, balances };

    const [countRows, balanceRows] = await Promise.all([
      manager
        .createQueryBuilder(Purchase, 'p')
        .select('p."supplierId"', 'supplierId')
        .addSelect('COUNT(*)::int', 'total')
        .where(
          'p."tenantId" = :tenantId AND p."supplierId" IN (:...supplierIds) AND p.status <> :cancelled',
          { tenantId, supplierIds, cancelled: PurchaseStatus.CANCELLED },
        )
        .groupBy('p."supplierId"')
        .getRawMany<{ supplierId: string; total: number }>(),
      manager
        .createQueryBuilder(Purchase, 'p')
        .select('p."supplierId"', 'supplierId')
        .addSelect('p."currencyCode"', 'currencyCode')
        .addSelect('COALESCE(SUM(p."balanceAmount"), 0)::text', 'amount')
        .where(
          'p."tenantId" = :tenantId AND p."supplierId" IN (:...supplierIds) AND p.status = :confirmed AND p."balanceAmount" > 0',
          { tenantId, supplierIds, confirmed: PurchaseStatus.CONFIRMED },
        )
        .groupBy('p."supplierId"')
        .addGroupBy('p."currencyCode"')
        .orderBy('p."currencyCode"', 'ASC')
        .getRawMany<{
          supplierId: string;
          currencyCode: string;
          amount: string;
        }>(),
    ]);

    for (const r of countRows) counts.set(r.supplierId, Number(r.total));
    for (const r of balanceRows) {
      const list = balances.get(r.supplierId) ?? [];
      list.push({
        currencyCode: r.currencyCode,
        amount: Number(r.amount).toFixed(2),
      });
      balances.set(r.supplierId, list);
    }
    return { counts, balances };
  }

  private toSupplierDto(
    row: Supplier,
    contactsCount: number,
    primaryContact: PrimaryContactInfo | null,
    purchasesCount = 0,
    pendingBalancesByCurrency: { currencyCode: string; amount: string }[] = [],
  ): SupplierResponseDto {
    return {
      id: row.id,
      tenantId: row.tenantId,
      personType: row.personType,
      name: row.name,
      documentType: row.documentType,
      documentNumber: row.documentNumber,
      documentDisplay: formatDocumentDisplay(
        row.documentType,
        row.documentNumber,
      ),
      phone: row.phone,
      whatsapp: row.whatsapp,
      email: row.email,
      address: row.address,
      notes: row.notes,
      isActive: row.isActive,
      contactsCount,
      primaryContactName: primaryContact?.name ?? null,
      primaryContactPhone: primaryContact?.phone ?? null,
      purchasesCount,
      pendingBalancesByCurrency,
      createdByUserId: row.createdByUserId,
      updatedByUserId: row.updatedByUserId,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private toContactDto(row: SupplierContact): SupplierContactResponseDto {
    return {
      id: row.id,
      tenantId: row.tenantId,
      supplierId: row.supplierId,
      name: row.name,
      roleOrDepartment: row.roleOrDepartment,
      phone: row.phone,
      whatsapp: row.whatsapp,
      email: row.email,
      notes: row.notes,
      isPrimary: row.isPrimary,
      isActive: row.isActive,
      createdByUserId: row.createdByUserId,
      updatedByUserId: row.updatedByUserId,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
