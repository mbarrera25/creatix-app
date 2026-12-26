import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, QueryFailedError } from 'typeorm';
import { AuditService } from '../tenants/audit.service';
import {
  TenantAuthorizationService,
  TenantPermission,
} from '../tenants/tenant-authorization.service';
import { Tenant, TenantStatus } from '../tenants/tenant.entity';
import {
  CampaignListQueryDto,
  CampaignPageDto,
  CampaignResponseDto,
  CreateCampaignDto,
  UpdateCampaignDto,
} from './campaign.dto';
import { Campaign, CampaignStatus } from './campaign.entity';
import { Order } from './order.entity';
import {
  collapseSpaces,
  normalizeMultilineOptionalText,
  normalizeTextKey,
} from './commercial-normalization';

@Injectable()
export class CampaignsService {
  constructor(
    private readonly database: DataSource,
    private readonly authorization: TenantAuthorizationService,
    private readonly audit: AuditService,
  ) {}

  async list(
    userId: string,
    tenantId: string | undefined,
    query: CampaignListQueryDto,
  ): Promise<CampaignPageDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_VIEW,
      );

      const page = query.page ?? 1;
      const pageSize = query.pageSize ?? 12;
      const sort = query.sort ?? 'recent';

      const qb = manager
        .createQueryBuilder(Campaign, 'cp')
        .where('cp."tenantId" = :tenantId', { tenantId: tenant.id });

      if (query.selectableForOrder) {
        qb.andWhere('cp.status IN (:...selectable)', {
          selectable: [CampaignStatus.ACTIVE, CampaignStatus.PLANNED],
        });
      } else if (query.status && query.status !== 'all') {
        qb.andWhere('cp.status = :status', { status: query.status });
      }

      const rawSearch = query.search?.trim() ?? '';
      if (rawSearch.length > 0) {
        const pattern = `%${normalizeTextKey(rawSearch)}%`;
        qb.andWhere(
          '(cp."normalizedName" LIKE :pattern OR LOWER(COALESCE(cp.description, \'\')) LIKE :pattern)',
          { pattern },
        );
      }

      const total = await qb.getCount();

      switch (sort) {
        case 'name':
          qb.orderBy('cp."normalizedName"', 'ASC').addOrderBy('cp.id', 'ASC');
          break;
        case '-name':
          qb.orderBy('cp."normalizedName"', 'DESC').addOrderBy('cp.id', 'ASC');
          break;
        case 'startDate':
          qb.orderBy('cp."startDate"', 'ASC', 'NULLS LAST').addOrderBy(
            'cp."normalizedName"',
            'ASC',
          );
          break;
        case '-startDate':
          qb.orderBy('cp."startDate"', 'DESC', 'NULLS LAST').addOrderBy(
            'cp."normalizedName"',
            'ASC',
          );
          break;
        default:
          qb.orderBy(
            `CASE cp.status WHEN 'ACTIVE' THEN 0 WHEN 'PLANNED' THEN 1 WHEN 'FINISHED' THEN 2 ELSE 3 END`,
            'ASC',
          )
            .addOrderBy('cp."isPermanent"', 'ASC')
            .addOrderBy('cp."createdAt"', 'DESC')
            .addOrderBy('cp.id', 'DESC');
          break;
      }

      const rows = await qb
        .skip((page - 1) * pageSize)
        .take(pageSize)
        .getMany();

      const statsRow = await manager
        .createQueryBuilder(Campaign, 'cp')
        .select('COUNT(*)::int', 'total')
        .addSelect(
          `COUNT(*) FILTER (WHERE cp.status = 'ACTIVE')::int`,
          'active',
        )
        .addSelect(
          `COUNT(*) FILTER (WHERE cp.status = 'PLANNED')::int`,
          'planned',
        )
        .addSelect(
          `COUNT(*) FILTER (WHERE cp.status = 'FINISHED')::int`,
          'finished',
        )
        .addSelect(
          `COUNT(*) FILTER (WHERE cp.status = 'INACTIVE')::int`,
          'inactive',
        )
        .where('cp."tenantId" = :tenantId', { tenantId: tenant.id })
        .getRawOne<{
          total: number;
          active: number;
          planned: number;
          finished: number;
          inactive: number;
        }>();

      const orderCounts = await this.countOrdersByCampaign(
        manager,
        tenant.id,
        rows.map((r) => r.id),
      );

      return {
        items: rows.map((row) => this.toDto(row, orderCounts.get(row.id) ?? 0)),
        total,
        page,
        pageSize,
        totalPages: total > 0 ? Math.ceil(total / pageSize) : 1,
        stats: {
          total: Number(statsRow?.total ?? 0),
          active: Number(statsRow?.active ?? 0),
          planned: Number(statsRow?.planned ?? 0),
          finished: Number(statsRow?.finished ?? 0),
          inactive: Number(statsRow?.inactive ?? 0),
        },
      };
    });
  }

  async find(
    userId: string,
    tenantId: string | undefined,
    id: string,
  ): Promise<CampaignResponseDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_VIEW,
      );
      const campaign = await this.requireCampaign(manager, tenant.id, id);
      const orderCounts = await this.countOrdersByCampaign(manager, tenant.id, [
        campaign.id,
      ]);
      return this.toDto(campaign, orderCounts.get(campaign.id) ?? 0);
    });
  }

  async create(
    userId: string,
    tenantId: string | undefined,
    dto: CreateCampaignDto,
  ): Promise<CampaignResponseDto> {
    try {
      return await this.database.transaction(async (manager) => {
        const tenant = await this.requireTenant(
          manager,
          userId,
          tenantId,
          TenantPermission.OPERATIONS_MANAGE,
        );

        const name = this.requireNonEmpty(
          dto.name,
          'El nombre de la campaña es obligatorio',
        );
        const normalizedName = normalizeTextKey(name);
        const isPermanent = dto.isPermanent === true;
        const { startDate, endDate } = this.validateDates(
          dto.startDate,
          dto.endDate,
          isPermanent,
        );
        const status = dto.status ?? CampaignStatus.ACTIVE;

        const repo = manager.getRepository(Campaign);
        const saved = await repo.save(
          repo.create({
            tenantId: tenant.id,
            name,
            normalizedName,
            description: normalizeMultilineOptionalText(dto.description),
            startDate,
            endDate,
            isPermanent,
            status,
            createdByUserId: userId,
            updatedByUserId: userId,
          }),
        );

        await this.audit.log(
          tenant.id,
          userId,
          'COMMERCIAL_CAMPAIGN_CREATED',
          'campaign',
          saved.id,
          {
            name: saved.name,
            status: saved.status,
            isPermanent: saved.isPermanent,
            startDate: saved.startDate,
            endDate: saved.endDate,
          },
          manager,
        );

        return this.toDto(saved);
      });
    } catch (error) {
      this.handleDbError(error);
    }
  }

  async update(
    userId: string,
    tenantId: string | undefined,
    id: string,
    dto: UpdateCampaignDto,
  ): Promise<CampaignResponseDto> {
    try {
      return await this.database.transaction(async (manager) => {
        const tenant = await this.requireTenant(
          manager,
          userId,
          tenantId,
          TenantPermission.OPERATIONS_MANAGE,
        );
        const existing = await this.requireCampaign(
          manager,
          tenant.id,
          id,
          true,
        );

        const before = {
          name: existing.name,
          status: existing.status,
          startDate: existing.startDate,
          endDate: existing.endDate,
          isPermanent: existing.isPermanent,
        };

        if (dto.name !== undefined) {
          existing.name = this.requireNonEmpty(
            dto.name,
            'El nombre de la campaña es obligatorio',
          );
          existing.normalizedName = normalizeTextKey(existing.name);
        }
        if (dto.description !== undefined) {
          existing.description = normalizeMultilineOptionalText(
            dto.description,
          );
        }

        const nextPermanent =
          dto.isPermanent !== undefined
            ? dto.isPermanent
            : existing.isPermanent;
        const rawStart =
          dto.startDate !== undefined
            ? dto.startDate
            : nextPermanent
              ? null
              : existing.startDate;
        const rawEnd =
          dto.endDate !== undefined
            ? dto.endDate
            : nextPermanent
              ? null
              : existing.endDate;
        const { startDate, endDate } = this.validateDates(
          rawStart,
          rawEnd,
          nextPermanent,
        );

        existing.isPermanent = nextPermanent;
        existing.startDate = startDate;
        existing.endDate = endDate;

        if (dto.status !== undefined) {
          existing.status = dto.status;
        }

        existing.updatedByUserId = userId;
        const saved = await manager.getRepository(Campaign).save(existing);

        await this.audit.log(
          tenant.id,
          userId,
          'COMMERCIAL_CAMPAIGN_UPDATED',
          'campaign',
          saved.id,
          {
            before,
            after: {
              name: saved.name,
              status: saved.status,
              startDate: saved.startDate,
              endDate: saved.endDate,
              isPermanent: saved.isPermanent,
            },
          },
          manager,
        );

        return this.toDto(saved);
      });
    } catch (error) {
      this.handleDbError(error);
    }
  }

  async setStatus(
    userId: string,
    tenantId: string | undefined,
    id: string,
    status: CampaignStatus,
  ): Promise<CampaignResponseDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_MANAGE,
      );
      const existing = await this.requireCampaign(manager, tenant.id, id, true);
      const previous = existing.status;
      existing.status = status;
      existing.updatedByUserId = userId;
      const saved = await manager.getRepository(Campaign).save(existing);

      await this.audit.log(
        tenant.id,
        userId,
        'COMMERCIAL_CAMPAIGN_STATUS_CHANGED',
        'campaign',
        saved.id,
        { name: saved.name, before: previous, after: saved.status },
        manager,
      );

      return this.toDto(saved);
    });
  }

  // ===== Helpers internos =====

  private validateDates(
    rawStart: string | null | undefined,
    rawEnd: string | null | undefined,
    isPermanent: boolean,
  ): { startDate: string | null; endDate: string | null } {
    const startDate = this.normalizeDateOnly(rawStart);
    const endDate = this.normalizeDateOnly(rawEnd);

    if (isPermanent) {
      if (startDate || endDate) {
        throw new BadRequestException(
          'Una campaña permanente no debe tener fecha de inicio ni fin',
        );
      }
      return { startDate: null, endDate: null };
    }

    if (startDate && endDate && endDate < startDate) {
      throw new BadRequestException(
        'La fecha de fin no puede ser anterior a la fecha de inicio',
      );
    }

    return { startDate, endDate };
  }

  private normalizeDateOnly(value: string | null | undefined): string | null {
    if (!value) return null;
    const trimmed = value.trim();
    if (!trimmed) return null;
    const match = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
    if (!match) {
      throw new BadRequestException(
        'Formato de fecha inválido; usa YYYY-MM-DD',
      );
    }
    return match[1];
  }

  private async requireCampaign(
    manager: EntityManager,
    tenantId: string,
    id: string,
    lock = false,
  ): Promise<Campaign> {
    const qb = manager
      .createQueryBuilder(Campaign, 'cp')
      .where('cp.id = :id AND cp."tenantId" = :tenantId', { id, tenantId });
    if (lock) qb.setLock('pessimistic_write');
    const campaign = await qb.getOne();
    if (!campaign) {
      throw new NotFoundException('Campaña no encontrada en la empresa activa');
    }
    return campaign;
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

  private handleDbError(error: unknown): never {
    if (error instanceof QueryFailedError) {
      const driverError = error.driverError as { code?: string } | undefined;
      if (driverError?.code === '23505') {
        throw new ConflictException(
          'Ya existe una campaña con ese nombre en la empresa activa',
        );
      }
    }
    throw error;
  }

  private async countOrdersByCampaign(
    manager: EntityManager,
    tenantId: string,
    campaignIds: string[],
  ): Promise<Map<string, number>> {
    const map = new Map<string, number>();
    if (!campaignIds.length) return map;
    const rows = await manager
      .createQueryBuilder(Order, 'o')
      .select('o."campaignId"', 'campaignId')
      .addSelect('COUNT(*)::int', 'total')
      .where(
        'o."tenantId" = :tenantId AND o."campaignId" IN (:...campaignIds) AND o.status <> :cancelled',
        { tenantId, campaignIds, cancelled: 'CANCELLED' },
      )
      .groupBy('o."campaignId"')
      .getRawMany<{ campaignId: string; total: number }>();
    for (const r of rows) {
      map.set(r.campaignId, Number(r.total));
    }
    return map;
  }

  private toDto(row: Campaign, ordersCount = 0): CampaignResponseDto {
    return {
      id: row.id,
      tenantId: row.tenantId,
      name: row.name,
      description: row.description,
      startDate: row.startDate,
      endDate: row.endDate,
      isPermanent: row.isPermanent,
      status: row.status,
      ordersCount,
      createdByUserId: row.createdByUserId,
      updatedByUserId: row.updatedByUserId,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
