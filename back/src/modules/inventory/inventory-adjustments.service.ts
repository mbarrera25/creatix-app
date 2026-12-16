import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { UnitOfMeasure } from '../catalogs/unit-of-measure.entity';
import { ProductUnitEquivalence } from '../products/product-configuration.entity';
import {
  ProductIdentifierKind,
  ProductVariantIdentifier,
} from '../products/product-identifier.entity';
import { loadProductVariantLabels } from '../products/product-variant-queries';
import {
  InventoryControl,
  Product,
  ProductType,
  ProductVariant,
} from '../products/product.entity';
import { AuditService } from '../tenants/audit.service';
import {
  TenantAuthorizationService,
  TenantPermission,
} from '../tenants/tenant-authorization.service';
import { Tenant, TenantStatus } from '../tenants/tenant.entity';
import { User } from '../tenants/user.entity';
import {
  CreateInventoryAdjustmentDto,
  InventoryAdjustmentItemDto,
  InventoryAdjustmentListQueryDto,
  InventoryAdjustmentPageDto,
  InventoryAdjustmentStatsDto,
} from './inventory-adjustment.dto';
import { InventoryBalance } from './inventory-balance.entity';
import { isInventoryControlled } from './inventory-balances.service';
import {
  formatScaledDecimal,
  isIntegerDecimal,
  isZeroDecimal,
  multiplyDecimalsExact,
  normalizeDecimalString,
  parseScaledDecimal,
} from './inventory-decimal';
import {
  InventoryMovementDetailDto,
  ReverseInventoryMovementDto,
} from './inventory-movement.dto';
import {
  InventoryAdjustmentMode,
  InventoryMovement,
  InventoryMovementDirection,
  InventoryMovementLine,
  InventoryMovementPrecision,
  InventoryMovementSource,
  InventoryMovementStatus,
  InventoryMovementType,
} from './inventory-movement.entity';
import { InventoryMovementsService } from './inventory-movements.service';
import { WarehouseLocation } from './warehouse-location.entity';
import { WarehouseLocationsService } from './warehouse-locations.service';
import { Warehouse, WarehouseType } from './warehouse.entity';

type AdjustmentRow = {
  id: string;
  number: string;
  adjustmentMode: InventoryAdjustmentMode | null;
  precision: InventoryMovementPrecision;
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  locationId: string;
  locationCode: string;
  locationName: string;
  productId: string;
  productCode: string;
  productName: string;
  variantId: string;
  sku: string | null;
  direction: InventoryMovementDirection;
  quantity: string;
  unitSymbol: string;
  factor: string;
  baseQuantity: string;
  baseUnitSymbol: string;
  physicalBefore: string | null;
  physicalAfter: string | null;
  reason: string;
  notes: string | null;
  reference: string | null;
  reversedById: string | null;
  reversedByNumber: string | null;
  confirmedByName: string;
  confirmedAt: Date;
};

@Injectable()
export class InventoryAdjustmentsService {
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
    query: InventoryAdjustmentListQueryDto,
  ): Promise<InventoryAdjustmentPageDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_VIEW,
      );

      const page = query.page ?? 1;
      const pageSize = query.pageSize ?? 10;
      const sort = query.sort ?? '-createdAt';

      const qb = manager
        .createQueryBuilder(InventoryMovement, 'm')
        .innerJoin(
          InventoryMovementLine,
          'ml',
          'ml."movementId" = m.id AND ml."tenantId" = m."tenantId" AND ml."lineNumber" = 1',
        )
        .innerJoin(
          Warehouse,
          'w',
          'w.id = ml."warehouseId" AND w."tenantId" = ml."tenantId"',
        )
        .innerJoin(
          WarehouseLocation,
          'l',
          'l.id = ml."locationId" AND l."tenantId" = ml."tenantId" AND l."warehouseId" = ml."warehouseId"',
        )
        .innerJoin(
          Product,
          'p',
          'p.id = ml."productId" AND p."tenantId" = ml."tenantId"',
        )
        .innerJoin(UnitOfMeasure, 'u', 'u.id = ml."unitId"')
        .innerJoin(UnitOfMeasure, 'bu', 'bu.id = p."baseUnitId"')
        .innerJoin(User, 'fu', 'fu.id = m."confirmedById"')
        .leftJoin(
          ProductVariantIdentifier,
          'sku',
          'sku."tenantId" = ml."tenantId" AND sku."productId" = ml."productId" AND sku."variantId" = ml."variantId" AND sku.kind = :skuKind AND sku."retiredAt" IS NULL',
          { skuKind: ProductIdentifierKind.SKU },
        )
        .leftJoin(
          InventoryMovement,
          'rev',
          'rev."reversalOfId" = m.id AND rev."tenantId" = m."tenantId"',
        )
        .where(
          'm."tenantId" = :tenantId AND m.type = :adjType AND m.status = :confirmed',
          {
            tenantId: tenant.id,
            adjType: InventoryMovementType.ADJUSTMENT,
            confirmed: InventoryMovementStatus.CONFIRMED,
          },
        );

      if (query.warehouseId) {
        qb.andWhere('ml."warehouseId" = :warehouseId', {
          warehouseId: query.warehouseId,
        });
      }
      if (query.adjustmentMode) {
        qb.andWhere('m."adjustmentMode" = :mode', {
          mode: query.adjustmentMode,
        });
      }
      if (query.search) {
        qb.andWhere(
          `(m.number ILIKE :search OR m.reason ILIKE :search OR COALESCE(ml.notes, '') ILIKE :search OR COALESCE(m.reference, '') ILIKE :search OR p.name ILIKE :search OR p.code ILIKE :search OR COALESCE(sku.value, '') ILIKE :search OR w.code ILIKE :search OR w.name ILIKE :search)`,
          { search: `%${query.search}%` },
        );
      }

      const total = await qb.getCount();
      const sortDir = sort.startsWith('-') ? 'DESC' : 'ASC';
      if (sort.endsWith('number')) {
        qb.orderBy('m.number', sortDir).addOrderBy('m.id', 'DESC');
      } else {
        qb.orderBy('m."confirmedAt"', sortDir).addOrderBy('m.id', sortDir);
      }

      const rows = await qb
        .select([
          'm.id AS "id"',
          'm.number AS "number"',
          'm."adjustmentMode" AS "adjustmentMode"',
          'm.precision AS "precision"',
          'ml."warehouseId" AS "warehouseId"',
          'w.code AS "warehouseCode"',
          'w.name AS "warehouseName"',
          'ml."locationId" AS "locationId"',
          'l.code AS "locationCode"',
          'l.name AS "locationName"',
          'ml."productId" AS "productId"',
          'p.code AS "productCode"',
          'p.name AS "productName"',
          'ml."variantId" AS "variantId"',
          'sku.value AS "sku"',
          'ml.direction AS "direction"',
          'ml.quantity AS "quantity"',
          'u.symbol AS "unitSymbol"',
          'ml.factor AS "factor"',
          'ml."baseQuantity" AS "baseQuantity"',
          'bu.symbol AS "baseUnitSymbol"',
          'ml."physicalBefore" AS "physicalBefore"',
          'ml."physicalAfter" AS "physicalAfter"',
          'm.reason AS "reason"',
          'ml.notes AS "notes"',
          'm.reference AS "reference"',
          'rev.id AS "reversedById"',
          'rev.number AS "reversedByNumber"',
          `btrim(fu."firstName" || ' ' || COALESCE(fu."lastName", '')) AS "confirmedByName"`,
          'm."confirmedAt" AS "confirmedAt"',
        ])
        .offset((page - 1) * pageSize)
        .limit(pageSize)
        .getRawMany<AdjustmentRow>();

      const labels = await loadProductVariantLabels(
        manager,
        tenant.id,
        Array.from(new Set(rows.map((r) => r.variantId))),
      );

      const statsRow = await manager.query<InventoryAdjustmentStatsDto[]>(
        `SELECT
           COUNT(*)::int AS total,
           COUNT(*) FILTER (WHERE ml.direction = 'IN')::int AS positive,
           COUNT(*) FILTER (WHERE ml.direction = 'OUT')::int AS negative,
           COUNT(*) FILTER (WHERE EXISTS (
             SELECT 1 FROM "inventory_movements" rev
             WHERE rev."tenantId" = m."tenantId" AND rev."reversalOfId" = m.id
           ))::int AS reversed
         FROM "inventory_movements" m
         INNER JOIN "inventory_movement_lines" ml
           ON ml."movementId" = m.id AND ml."tenantId" = m."tenantId" AND ml."lineNumber" = 1
         WHERE m."tenantId" = $1
           AND m.type = $2
           AND m.status = $3`,
        [
          tenant.id,
          InventoryMovementType.ADJUSTMENT,
          InventoryMovementStatus.CONFIRMED,
        ],
      );

      const items: InventoryAdjustmentItemDto[] = rows.map((row) => {
        const baseQty = normalizeDecimalString(row.baseQuantity);
        const signedDelta =
          row.direction === InventoryMovementDirection.IN
            ? `+${baseQty}`
            : `-${baseQty}`;
        const after = normalizeDecimalString(row.physicalAfter ?? '0');
        const before =
          row.physicalBefore !== null
            ? normalizeDecimalString(row.physicalBefore)
            : formatScaledDecimal(
                parseScaledDecimal(after) -
                  (row.direction === InventoryMovementDirection.IN
                    ? parseScaledDecimal(baseQty)
                    : -parseScaledDecimal(baseQty)),
              );
        return {
          id: row.id,
          number: row.number,
          adjustmentMode: row.adjustmentMode,
          precision: row.precision ?? InventoryMovementPrecision.REAL,
          warehouseId: row.warehouseId,
          warehouseCode: row.warehouseCode,
          warehouseName: row.warehouseName,
          locationId: row.locationId,
          locationCode: row.locationCode,
          locationName: row.locationName,
          productId: row.productId,
          productCode: row.productCode,
          productName: row.productName,
          variantId: row.variantId,
          variantLabel: labels.get(row.variantId) ?? 'Variante predeterminada',
          sku: row.sku ?? null,
          direction: row.direction,
          quantity: normalizeDecimalString(row.quantity),
          unitSymbol: row.unitSymbol,
          factor: normalizeDecimalString(row.factor),
          baseQuantity: baseQty,
          signedDelta,
          baseUnitSymbol: row.baseUnitSymbol,
          physicalBefore: before,
          physicalAfter: after,
          reason: row.reason,
          notes: row.notes ?? null,
          reference: row.reference ?? null,
          reversedById: row.reversedById ?? null,
          reversedByNumber: row.reversedByNumber ?? null,
          confirmedByName: row.confirmedByName,
          confirmedAt: row.confirmedAt,
        };
      });

      return {
        items,
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
        stats: statsRow[0] ?? {
          total: 0,
          positive: 0,
          negative: 0,
          reversed: 0,
        },
      };
    });
  }

  async find(
    userId: string,
    tenantId: string | undefined,
    id: string,
  ): Promise<InventoryMovementDetailDto> {
    const detail = await this.movements.find(userId, tenantId, id);
    if (detail.type !== InventoryMovementType.ADJUSTMENT) {
      throw new NotFoundException('Ajuste de inventario no encontrado.');
    }
    return detail;
  }

  async create(
    userId: string,
    tenantId: string | undefined,
    dto: CreateInventoryAdjustmentDto,
    headerIdempotencyKey?: string | null,
  ): Promise<InventoryMovementDetailDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_MANAGE,
      );
      return this.createInTransaction(
        manager,
        tenant,
        userId,
        dto,
        headerIdempotencyKey ?? null,
      );
    });
  }

  /**
   * Contrato transaccional reutilizado también por Consumos periódicos (CREAT-33).
   */
  async createInTransaction(
    manager: EntityManager,
    tenant: Tenant,
    userId: string,
    dto: CreateInventoryAdjustmentDto,
    headerIdempotencyKey: string | null,
    options?: {
      precision?: InventoryMovementPrecision;
      consumptionOrigin?: string | null;
    },
  ): Promise<InventoryMovementDetailDto> {
    const key = (dto.idempotencyKey ?? headerIdempotencyKey)?.trim() || null;
    if (key) {
      await manager.query(
        'SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))',
        [`inv-idem:${tenant.id}`, key],
      );
      const existing = await manager.findOne(InventoryMovement, {
        where: { tenantId: tenant.id, idempotencyKey: key },
      });
      if (existing) {
        if (existing.type === InventoryMovementType.ADJUSTMENT) {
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

    const warehouse = await manager.findOne(Warehouse, {
      where: { id: dto.warehouseId, tenantId: tenant.id, isActive: true },
    });
    if (!warehouse) {
      throw new BadRequestException(
        'El almacén seleccionado no pertenece a la empresa activa o está inactivo.',
      );
    }
    if (warehouse.type !== WarehouseType.PHYSICAL || warehouse.isTransit) {
      throw new BadRequestException(
        'Los ajustes solo se permiten sobre almacenes físicos activos.',
      );
    }

    const location = await this.locations.resolveLocationOrDefault(
      manager,
      tenant.id,
      warehouse.id,
      dto.locationId,
    );
    if (!location.isActive) {
      throw new BadRequestException('La ubicación seleccionada está inactiva.');
    }

    const variantMeta = await manager
      .createQueryBuilder(ProductVariant, 'v')
      .innerJoin(
        Product,
        'p',
        'p.id = v."productId" AND p."tenantId" = v."tenantId"',
      )
      .select([
        'v.id AS "variantId"',
        'p.id AS "productId"',
        'p.type AS "productType"',
        'p."inventoryControl" AS "inventoryControl"',
        'p."baseUnitId" AS "baseUnitId"',
      ])
      .where('v."tenantId" = :tenantId AND v.id = :variantId', {
        tenantId: tenant.id,
        variantId: dto.variantId,
      })
      .getRawOne<{
        variantId: string;
        productId: string;
        productType: ProductType;
        inventoryControl: InventoryControl;
        baseUnitId: string;
      }>();

    if (!variantMeta) {
      throw new NotFoundException(
        'Variante no encontrada en la empresa activa.',
      );
    }
    if (
      !isInventoryControlled(
        variantMeta.productType,
        variantMeta.inventoryControl,
      )
    ) {
      throw new BadRequestException(
        'Este artículo no genera existencias por ser servicio o no tener control de inventario.',
      );
    }

    // Serializar identidad antes de verificar versión y saldo actual
    const lockKey = `${warehouse.id}|${location.id}|${variantMeta.variantId}`;
    await manager.query(
      'SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))',
      [`inv-adj:${tenant.id}`, lockKey],
    );

    const lockedBalance = await manager
      .createQueryBuilder(InventoryBalance, 'b')
      .setLock('pessimistic_write')
      .where(
        'b."tenantId" = :tenantId AND b."warehouseId" = :warehouseId AND b."locationId" = :locationId AND b."variantId" = :variantId',
        {
          tenantId: tenant.id,
          warehouseId: warehouse.id,
          locationId: location.id,
          variantId: variantMeta.variantId,
        },
      )
      .getOne();

    const currentVersion = lockedBalance ? Number(lockedBalance.version) : 0;
    if (
      dto.expectedVersion !== undefined &&
      dto.expectedVersion !== currentVersion
    ) {
      throw new ConflictException(
        `El saldo de esta variante fue modificado concurrentemente (versión esperada ${dto.expectedVersion}, versión actual ${currentVersion}). Actualiza el saldo actual y vuelve a confirmar el ajuste.`,
      );
    }

    const currentPhysical = parseScaledDecimal(
      lockedBalance?.physicalQuantity ?? '0',
      'existencia física actual',
    );

    let direction: InventoryMovementDirection;
    let quantityForMotor: string;
    let unitIdForMotor: string | null = dto.unitId ?? null;
    let unitEquivalenceIdForMotor: string | null =
      dto.unitEquivalenceId ?? null;

    if (dto.mode === InventoryAdjustmentMode.DELTA) {
      if (!dto.direction) {
        throw new BadRequestException(
          'Indica la dirección del ajuste (IN para aumento o OUT para disminución).',
        );
      }
      if (!dto.quantity || parseScaledDecimal(dto.quantity, 'cantidad') <= 0n) {
        throw new BadRequestException(
          'La cantidad del ajuste por diferencia debe ser mayor que cero.',
        );
      }
      direction = dto.direction;
      quantityForMotor = normalizeDecimalString(dto.quantity);
    } else {
      if (dto.countedQuantity === undefined || dto.countedQuantity === null) {
        throw new BadRequestException(
          'Indica el saldo físico observado para calcular la diferencia.',
        );
      }
      const observedRaw = parseScaledDecimal(
        dto.countedQuantity,
        'cantidad observada',
      );
      if (observedRaw < 0n) {
        throw new BadRequestException(
          'El saldo físico observado no puede ser negativo.',
        );
      }

      const observedBaseStr = await this.convertToBaseQuantity(
        manager,
        tenant.id,
        variantMeta.productId,
        variantMeta.baseUnitId,
        formatScaledDecimal(observedRaw),
        dto.unitId ?? null,
        dto.unitEquivalenceId ?? null,
      );
      const observedBase = parseScaledDecimal(observedBaseStr, 'saldo base');
      const diff = observedBase - currentPhysical;
      if (diff === 0n) {
        throw new BadRequestException(
          'El saldo observado coincide con la existencia actual; no existe diferencia que ajustar.',
        );
      }
      direction =
        diff > 0n
          ? InventoryMovementDirection.IN
          : InventoryMovementDirection.OUT;
      quantityForMotor = formatScaledDecimal(diff > 0n ? diff : -diff);
      // La diferencia ya se calculó en unidad base exacta
      unitIdForMotor = variantMeta.baseUnitId;
      unitEquivalenceIdForMotor = null;
    }

    const header = await this.movements.postSystemMovement(manager, {
      tenant,
      userId,
      type: InventoryMovementType.ADJUSTMENT,
      sourceType: InventoryMovementSource.ADJUSTMENT,
      warehouseId: warehouse.id,
      locationId: location.id,
      reference: dto.reference ?? null,
      reason: dto.reason,
      precision: options?.precision ?? InventoryMovementPrecision.REAL,
      adjustmentMode: dto.mode,
      consumptionOrigin: options?.consumptionOrigin ?? null,
      idempotencyKey: key,
      lines: [
        {
          warehouseId: warehouse.id,
          locationId: location.id,
          variantId: variantMeta.variantId,
          direction,
          quantity: quantityForMotor,
          unitId: unitIdForMotor,
          unitEquivalenceId: unitEquivalenceIdForMotor,
          notes: dto.notes ?? null,
        },
      ],
    });

    await this.audit.log(
      tenant.id,
      userId,
      'INVENTORY_ADJUSTMENT_CONFIRMED',
      'InventoryMovement',
      header.id,
      {
        number: header.number,
        mode: dto.mode,
        warehouseId: warehouse.id,
        locationId: location.id,
        variantId: variantMeta.variantId,
        direction,
        reason: dto.reason,
      },
      manager,
    );

    return this.movements.loadDetailInTransaction(
      manager,
      tenant.id,
      header.id,
    );
  }

  async reverse(
    userId: string,
    tenantId: string | undefined,
    id: string,
    dto: ReverseInventoryMovementDto,
    headerIdempotencyKey?: string | null,
  ): Promise<InventoryMovementDetailDto> {
    await this.find(userId, tenantId, id);
    return this.movements.reverse(
      userId,
      tenantId,
      id,
      dto,
      headerIdempotencyKey ?? null,
    );
  }

  private async convertToBaseQuantity(
    manager: EntityManager,
    tenantId: string,
    productId: string,
    baseUnitId: string,
    quantity: string,
    unitId: string | null,
    unitEquivalenceId: string | null,
  ): Promise<string> {
    if (isZeroDecimal(quantity)) return '0';
    const requestedUnitId = unitId ?? baseUnitId;
    if (!unitEquivalenceId && requestedUnitId === baseUnitId) {
      return quantity;
    }
    const eq = await manager.findOne(ProductUnitEquivalence, {
      where: unitEquivalenceId
        ? { id: unitEquivalenceId, tenantId, productId, isActive: true }
        : {
            tenantId,
            productId,
            baseUnitId,
            unitId: requestedUnitId,
            isActive: true,
          },
    });
    if (!eq) {
      throw new BadRequestException(
        'La unidad seleccionada no tiene una equivalencia activa configurada para este producto.',
      );
    }
    if (!eq.allowsFractional && !isIntegerDecimal(quantity)) {
      throw new BadRequestException(
        'La unidad alternativa seleccionada no permite cantidades fraccionarias.',
      );
    }
    const computed = multiplyDecimalsExact(quantity, eq.factor);
    if (!computed) {
      throw new BadRequestException(
        'La conversión de cantidad excede la precisión decimal exacta de 12 decimales.',
      );
    }
    return computed;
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
