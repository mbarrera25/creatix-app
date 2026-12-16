import {
  BadRequestException,
  ConflictException,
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
import { InventoryMovementDetailDto } from './inventory-movement.dto';
import {
  InventoryMovement,
  InventoryMovementDirection,
  InventoryMovementLine,
  InventoryMovementPrecision,
  InventoryMovementSource,
  InventoryMovementStatus,
  InventoryMovementType,
} from './inventory-movement.entity';
import { InventoryMovementsService } from './inventory-movements.service';
import {
  CreateInventoryOpeningDto,
  InventoryOpeningListQueryDto,
  InventoryOpeningPageDto,
  InventoryOpeningStatsDto,
} from './inventory-opening.dto';
import { WarehouseLocationsService } from './warehouse-locations.service';

@Injectable()
export class InventoryOpeningsService {
  constructor(
    private readonly database: DataSource,
    private readonly authorization: TenantAuthorizationService,
    private readonly audit: AuditService,
    private readonly locations: WarehouseLocationsService,
    private readonly movements: InventoryMovementsService,
  ) {}

  async list(
    userId: string,
    tenantId: string | undefined,
    query: InventoryOpeningListQueryDto,
  ): Promise<InventoryOpeningPageDto> {
    const page = await this.movements.list(userId, tenantId, {
      page: query.page,
      pageSize: query.pageSize,
      search: query.search,
      status: query.status,
      warehouseId: query.warehouseId,
      sort: query.sort,
      type: InventoryMovementType.OPENING,
    });

    const stats = await this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_VIEW,
      );
      const row = await manager
        .createQueryBuilder(InventoryMovement, 'm')
        .select('COUNT(*)::int', 'total')
        .addSelect(
          'COUNT(*) FILTER (WHERE m.status = :confirmed)::int',
          'confirmed',
        )
        .addSelect('COUNT(*) FILTER (WHERE m.status = :draft)::int', 'drafts')
        .where('m."tenantId" = :tenantId AND m.type = :openingType', {
          tenantId: tenant.id,
          confirmed: InventoryMovementStatus.CONFIRMED,
          draft: InventoryMovementStatus.DRAFT,
          openingType: InventoryMovementType.OPENING,
        })
        .getRawOne<{ total: number; confirmed: number; drafts: number }>();

      const openedRow = await manager.query<{ count: number }[]>(
        `SELECT COUNT(DISTINCT (ml."warehouseId", ml."locationId", ml."variantId"))::int AS count
         FROM "inventory_movement_lines" ml
         INNER JOIN "inventory_movements" m
           ON m.id = ml."movementId" AND m."tenantId" = ml."tenantId"
         WHERE ml."tenantId" = $1
           AND m.type = $2
           AND m.status = $3`,
        [
          tenant.id,
          InventoryMovementType.OPENING,
          InventoryMovementStatus.CONFIRMED,
        ],
      );

      return {
        total: Number(row?.total ?? 0),
        confirmed: Number(row?.confirmed ?? 0),
        drafts: Number(row?.drafts ?? 0),
        openedIdentities: Number(openedRow[0]?.count ?? 0),
      } satisfies InventoryOpeningStatsDto;
    });

    return {
      items: page.items,
      total: page.total,
      page: page.page,
      pageSize: page.pageSize,
      totalPages: page.totalPages,
      stats,
    };
  }

  async find(
    userId: string,
    tenantId: string | undefined,
    id: string,
  ): Promise<InventoryMovementDetailDto> {
    const detail = await this.movements.find(userId, tenantId, id);
    if (detail.type !== InventoryMovementType.OPENING) {
      throw new NotFoundException(
        'Documento de inventario inicial no encontrado.',
      );
    }
    return detail;
  }

  async create(
    userId: string,
    tenantId: string | undefined,
    dto: CreateInventoryOpeningDto,
    headerIdempotencyKey?: string | null,
  ): Promise<InventoryMovementDetailDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_MANAGE,
      );

      const key = (dto.idempotencyKey ?? headerIdempotencyKey)?.trim() || null;
      if (dto.confirmNow && key) {
        await manager.query(
          'SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))',
          [`inv-idem:${tenant.id}`, key],
        );
        const existing = await manager.findOne(InventoryMovement, {
          where: { tenantId: tenant.id, idempotencyKey: key },
        });
        if (existing) {
          if (existing.type === InventoryMovementType.OPENING) {
            return this.movements.loadDetailInTransaction(
              manager,
              tenant.id,
              existing.id,
            );
          }
          throw new ConflictException(
            'La clave de idempotencia ya fue utilizada por otro movimiento.',
          );
        }
      }

      const defaultLoc = await this.locations.resolveLocationOrDefault(
        manager,
        tenant.id,
        dto.warehouseId,
        dto.locationId,
      );

      const resolvedIdentities = dto.lines.map((line) => ({
        warehouseId: dto.warehouseId,
        locationId: line.locationId ?? defaultLoc.id,
        variantId: line.variantId,
      }));

      this.assertNoDuplicateIdentities(resolvedIdentities);
      await this.lockAndAssertIdentitiesNotOperated(
        manager,
        tenant.id,
        resolvedIdentities,
      );

      const reason = dto.reason?.trim() || 'Inventario inicial de apertura';
      const systemLines = dto.lines.map((line) => ({
        warehouseId: dto.warehouseId,
        locationId: line.locationId ?? defaultLoc.id,
        variantId: line.variantId,
        direction: InventoryMovementDirection.IN,
        quantity: line.quantity,
        unitId: line.unitId ?? null,
        unitEquivalenceId: line.unitEquivalenceId ?? null,
        notes: line.notes ?? null,
      }));

      if (dto.confirmNow) {
        const header = await this.movements.postSystemMovement(manager, {
          tenant,
          userId,
          type: InventoryMovementType.OPENING,
          sourceType: InventoryMovementSource.OPENING,
          warehouseId: dto.warehouseId,
          locationId: defaultLoc.id,
          reference: dto.reference ?? null,
          reason,
          precision: InventoryMovementPrecision.REAL,
          idempotencyKey: key,
          lines: systemLines,
        });

        await this.audit.log(
          tenant.id,
          userId,
          'INVENTORY_OPENING_CONFIRMED',
          'InventoryMovement',
          header.id,
          {
            number: header.number,
            warehouseId: header.warehouseId,
            lineCount: systemLines.length,
          },
          manager,
        );

        return this.movements.loadDetailInTransaction(
          manager,
          tenant.id,
          header.id,
        );
      }

      const draft = await this.movements.createSystemDraft(manager, {
        tenant,
        userId,
        type: InventoryMovementType.OPENING,
        sourceType: InventoryMovementSource.OPENING,
        warehouseId: dto.warehouseId,
        locationId: defaultLoc.id,
        reference: dto.reference ?? null,
        reason,
        precision: InventoryMovementPrecision.REAL,
        lines: systemLines,
      });

      await this.audit.log(
        tenant.id,
        userId,
        'INVENTORY_OPENING_DRAFT_CREATED',
        'InventoryMovement',
        draft.id,
        {
          number: draft.number,
          warehouseId: draft.warehouseId,
          lineCount: systemLines.length,
        },
        manager,
      );

      return this.movements.loadDetailInTransaction(
        manager,
        tenant.id,
        draft.id,
      );
    });
  }

  async confirmDraft(
    userId: string,
    tenantId: string | undefined,
    id: string,
    idempotencyKey?: string | null,
  ): Promise<InventoryMovementDetailDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_MANAGE,
      );

      const key = idempotencyKey?.trim() || null;
      if (key) {
        await manager.query(
          'SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))',
          [`inv-idem:${tenant.id}`, key],
        );
        const existingByKey = await manager.findOne(InventoryMovement, {
          where: { tenantId: tenant.id, idempotencyKey: key },
        });
        if (existingByKey) {
          if (existingByKey.id === id) {
            return this.movements.loadDetailInTransaction(
              manager,
              tenant.id,
              existingByKey.id,
            );
          }
          throw new ConflictException(
            'La clave de idempotencia ya fue utilizada por otro movimiento.',
          );
        }
      }

      const header = await manager.findOne(InventoryMovement, {
        where: {
          id,
          tenantId: tenant.id,
          type: InventoryMovementType.OPENING,
        },
        lock: { mode: 'pessimistic_write' },
      });
      if (!header) {
        throw new NotFoundException('Documento de apertura no encontrado.');
      }
      if (header.status === InventoryMovementStatus.CONFIRMED) {
        if (key && header.idempotencyKey === key) {
          return this.movements.loadDetailInTransaction(
            manager,
            tenant.id,
            header.id,
          );
        }
        throw new ConflictException('La apertura ya fue confirmada.');
      }

      const lines = await manager.find(InventoryMovementLine, {
        where: { tenantId: tenant.id, movementId: header.id },
        order: { lineNumber: 'ASC' },
      });
      if (!lines.length) {
        throw new BadRequestException(
          'La apertura debe tener al menos una línea.',
        );
      }

      const identities = lines.map((l) => ({
        warehouseId: l.warehouseId,
        locationId: l.locationId,
        variantId: l.variantId,
      }));
      this.assertNoDuplicateIdentities(identities);
      await this.lockAndAssertIdentitiesNotOperated(
        manager,
        tenant.id,
        identities,
      );

      await this.movements.confirmSystemDraft(
        manager,
        tenant,
        userId,
        header,
        lines,
        key,
        false,
      );

      await this.audit.log(
        tenant.id,
        userId,
        'INVENTORY_OPENING_CONFIRMED',
        'InventoryMovement',
        header.id,
        { number: header.number, lineCount: lines.length },
        manager,
      );

      return this.movements.loadDetailInTransaction(
        manager,
        tenant.id,
        header.id,
      );
    });
  }

  async deleteDraft(
    userId: string,
    tenantId: string | undefined,
    id: string,
  ): Promise<{ deleted: true }> {
    return this.movements.deleteDraft(userId, tenantId, id);
  }

  private assertNoDuplicateIdentities(
    identities: {
      warehouseId: string;
      locationId: string;
      variantId: string;
    }[],
  ): void {
    const seen = new Set<string>();
    for (const item of identities) {
      const k = `${item.warehouseId}|${item.locationId}|${item.variantId}`;
      if (seen.has(k)) {
        throw new BadRequestException(
          'La apertura contiene líneas duplicadas para la misma variante, almacén y ubicación.',
        );
      }
      seen.add(k);
    }
  }

  private async lockAndAssertIdentitiesNotOperated(
    manager: EntityManager,
    tenantId: string,
    identities: {
      warehouseId: string;
      locationId: string;
      variantId: string;
    }[],
  ): Promise<void> {
    const sortedKeys = Array.from(
      new Set(
        identities.map(
          (i) => `${i.warehouseId}|${i.locationId}|${i.variantId}`,
        ),
      ),
    ).sort();

    for (const key of sortedKeys) {
      await manager.query(
        'SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))',
        [`inv-open:${tenantId}`, key],
      );
      const [warehouseId, locationId, variantId] = key.split('|');
      const existing = await manager.query<{ number: string; type: string }[]>(
        `SELECT m.number, m.type
         FROM "inventory_movement_lines" ml
         INNER JOIN "inventory_movements" m
           ON m.id = ml."movementId" AND m."tenantId" = ml."tenantId"
         WHERE ml."tenantId" = $1
           AND ml."warehouseId" = $2
           AND ml."locationId" = $3
           AND ml."variantId" = $4
           AND m.status = $5
         LIMIT 1`,
        [
          tenantId,
          warehouseId,
          locationId,
          variantId,
          InventoryMovementStatus.CONFIRMED,
        ],
      );

      if (existing.length) {
        throw new ConflictException(
          `Una de las variantes ya fue abierta u operada (${existing[0].number}). Utiliza un ajuste de inventario para corregir existencias posteriores.`,
        );
      }
    }
  }

  private async requireTenant(
    manager: EntityManager,
    userId: string,
    tenantId: string | undefined,
    permission: TenantPermission,
  ): Promise<Tenant> {
    if (!tenantId) {
      throw new ForbiddenException('Empresa activa no disponible.');
    }
    await this.authorization.requirePermission(
      userId,
      tenantId,
      permission,
      manager,
    );
    const tenant = await manager.findOne(Tenant, {
      where: { id: tenantId, status: TenantStatus.ACTIVE },
    });
    if (!tenant) {
      throw new ForbiddenException('Empresa activa no disponible.');
    }
    return tenant;
  }
}
