import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { UnitOfMeasure } from '../catalogs/unit-of-measure.entity';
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
import { InventoryAdjustmentsService } from './inventory-adjustments.service';
import { isInventoryControlled } from './inventory-balances.service';
import {
  CreateInventoryConsumptionDto,
  InventoryConsumptionHistoryItemDto,
  InventoryConsumptionHistoryPageDto,
  InventoryConsumptionItemDto,
  InventoryConsumptionListQueryDto,
  InventoryConsumptionPageDto,
  InventoryConsumptionStatsDto,
} from './inventory-consumption.dto';
import {
  formatScaledDecimal,
  normalizeDecimalString,
  parseScaledDecimal,
} from './inventory-decimal';
import { InventoryMovementDetailDto } from './inventory-movement.dto';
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

type ConsumptionCatalogRow = {
  productId: string;
  productCode: string;
  productName: string;
  productType: ProductType;
  inventoryControl: InventoryControl;
  variantId: string;
  sku: string | null;
  baseUnitId: string;
  baseUnitCode: string;
  baseUnitSymbol: string;
  warehouseId: string | null;
  warehouseCode: string | null;
  warehouseName: string | null;
  locationId: string | null;
  locationCode: string | null;
  locationName: string | null;
  physicalQuantity: string | null;
  version: number;
  lastRegularizedAt: Date | null;
  lastConsumptionAt: Date | null;
  estimatedSinceLastReview: number;
};

type ConsumptionHistoryRow = {
  id: string;
  number: string;
  type: InventoryMovementType;
  precision: InventoryMovementPrecision;
  adjustmentMode: InventoryAdjustmentMode | null;
  consumptionOrigin: string | null;
  warehouseCode: string;
  warehouseName: string;
  locationCode: string;
  productName: string;
  productCode: string;
  variantId: string;
  sku: string | null;
  direction: InventoryMovementDirection;
  quantity: string;
  unitSymbol: string;
  baseQuantity: string;
  baseUnitSymbol: string;
  physicalBefore: string | null;
  physicalAfter: string | null;
  reason: string;
  notes: string | null;
  confirmedByName: string;
  confirmedAt: Date;
};

@Injectable()
export class InventoryConsumptionsService {
  constructor(
    private readonly database: DataSource,
    private readonly authorization: TenantAuthorizationService,
    private readonly audit: AuditService,
    private readonly locations: WarehouseLocationsService,
    private readonly movements: InventoryMovementsService,
    private readonly adjustments: InventoryAdjustmentsService,
  ) {}

  async list(
    userId: string,
    tenantId: string | undefined,
    query: InventoryConsumptionListQueryDto,
  ): Promise<InventoryConsumptionPageDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_VIEW,
      );

      const page = query.page ?? 1;
      const pageSize = query.pageSize ?? 10;
      const sort = query.sort ?? 'product';

      let targetWarehouse: Warehouse | null = null;
      let targetLocation: WarehouseLocation | null = null;
      if (query.warehouseId) {
        targetWarehouse = await manager.findOne(Warehouse, {
          where: {
            id: query.warehouseId,
            tenantId: tenant.id,
            type: WarehouseType.PHYSICAL,
            isTransit: false,
          },
        });
        if (!targetWarehouse) {
          throw new BadRequestException('Almacén físico no encontrado.');
        }
        targetLocation = await this.locations.resolveLocationOrDefault(
          manager,
          tenant.id,
          targetWarehouse.id,
          null,
        );
      } else {
        targetWarehouse =
          (await manager.findOne(Warehouse, {
            where: {
              tenantId: tenant.id,
              isActive: true,
              type: WarehouseType.PHYSICAL,
              isTransit: false,
              isDefault: true,
            },
          })) ??
          (await manager.findOne(Warehouse, {
            where: {
              tenantId: tenant.id,
              isActive: true,
              type: WarehouseType.PHYSICAL,
              isTransit: false,
            },
            order: { code: 'ASC' },
          }));
        if (targetWarehouse) {
          targetLocation = await this.locations.resolveLocationOrDefault(
            manager,
            tenant.id,
            targetWarehouse.id,
            null,
          );
        }
      }

      const params: unknown[] = [tenant.id, ProductIdentifierKind.SKU];
      const filters: string[] = [];

      if (query.inventoryControl) {
        if (query.inventoryControl === InventoryControl.NONE) {
          filters.push(`(p.type = 'SERVICE' OR p."inventoryControl" = 'NONE')`);
        } else {
          params.push(query.inventoryControl);
          filters.push(
            `(p.type <> 'SERVICE' AND p."inventoryControl" = $${params.length})`,
          );
        }
      }

      if (query.search) {
        params.push(`%${query.search}%`);
        const idx = params.length;
        filters.push(
          `(p.name ILIKE $${idx} OR p.code ILIKE $${idx} OR COALESCE(sku.value, '') ILIKE $${idx})`,
        );
      }

      const whereExtra = filters.length ? `AND ${filters.join(' AND ')}` : '';
      const whIdParam = targetWarehouse ? targetWarehouse.id : null;
      const locIdParam = targetLocation ? targetLocation.id : null;

      params.push(whIdParam, locIdParam);
      const whParamIdx = params.length - 1;
      const locParamIdx = params.length;

      const countRows = await manager.query<{ total: number }[]>(
        `SELECT COUNT(*)::int AS total
         FROM "product_variants" v
         INNER JOIN "products" p
           ON p.id = v."productId" AND p."tenantId" = v."tenantId"
         LEFT JOIN "product_variant_identifiers" sku
           ON sku."tenantId" = v."tenantId" AND sku."productId" = v."productId"
          AND sku."variantId" = v.id AND sku.kind = $2 AND sku."retiredAt" IS NULL
         WHERE v."tenantId" = $1
           AND v."isActive" = true
           AND p."isActive" = true
           ${whereExtra}`,
        params.slice(0, params.length - 2),
      );
      const total = Number(countRows[0]?.total ?? 0);

      const orderDir = sort === '-product' ? 'DESC' : 'ASC';
      params.push(pageSize, (page - 1) * pageSize);
      const limitIdx = params.length - 1;
      const offsetIdx = params.length;

      const rows = await manager.query<ConsumptionCatalogRow[]>(
        `SELECT
           p.id AS "productId",
           p.code AS "productCode",
           p.name AS "productName",
           p.type AS "productType",
           CASE WHEN p.type = 'SERVICE' THEN 'NONE' ELSE p."inventoryControl" END AS "inventoryControl",
           v.id AS "variantId",
           sku.value AS "sku",
           u.id AS "baseUnitId",
           u.code AS "baseUnitCode",
           u.symbol AS "baseUnitSymbol",
           CASE WHEN p.type = 'SERVICE' OR p."inventoryControl" = 'NONE' THEN NULL ELSE w.id END AS "warehouseId",
           CASE WHEN p.type = 'SERVICE' OR p."inventoryControl" = 'NONE' THEN NULL ELSE w.code END AS "warehouseCode",
           CASE WHEN p.type = 'SERVICE' OR p."inventoryControl" = 'NONE' THEN NULL ELSE w.name END AS "warehouseName",
           CASE WHEN p.type = 'SERVICE' OR p."inventoryControl" = 'NONE' THEN NULL ELSE l.id END AS "locationId",
           CASE WHEN p.type = 'SERVICE' OR p."inventoryControl" = 'NONE' THEN NULL ELSE l.code END AS "locationCode",
           CASE WHEN p.type = 'SERVICE' OR p."inventoryControl" = 'NONE' THEN NULL ELSE l.name END AS "locationName",
           CASE
             WHEN p.type = 'SERVICE' OR p."inventoryControl" = 'NONE' THEN NULL
             ELSE COALESCE(b."physicalQuantity", 0)::text
           END AS "physicalQuantity",
           COALESCE(b.version, 0)::int AS "version",
           (
             SELECT MAX(m."confirmedAt")
             FROM "inventory_movement_lines" ml
             INNER JOIN "inventory_movements" m
               ON m.id = ml."movementId" AND m."tenantId" = ml."tenantId"
             WHERE ml."tenantId" = $1
               AND ml."variantId" = v.id
               AND ($${whParamIdx}::uuid IS NULL OR ml."warehouseId" = $${whParamIdx}::uuid)
               AND m.status = 'CONFIRMED'
               AND m.type = 'ADJUSTMENT'
           ) AS "lastRegularizedAt",
           (
             SELECT MAX(m."confirmedAt")
             FROM "inventory_movement_lines" ml
             INNER JOIN "inventory_movements" m
               ON m.id = ml."movementId" AND m."tenantId" = ml."tenantId"
             WHERE ml."tenantId" = $1
               AND ml."variantId" = v.id
               AND ($${whParamIdx}::uuid IS NULL OR ml."warehouseId" = $${whParamIdx}::uuid)
               AND m.status = 'CONFIRMED'
               AND m.type = 'CONSUMPTION'
           ) AS "lastConsumptionAt",
           (
             SELECT COUNT(*)::int
             FROM "inventory_movement_lines" ml
             INNER JOIN "inventory_movements" m
               ON m.id = ml."movementId" AND m."tenantId" = ml."tenantId"
             WHERE ml."tenantId" = $1
               AND ml."variantId" = v.id
               AND ($${whParamIdx}::uuid IS NULL OR ml."warehouseId" = $${whParamIdx}::uuid)
               AND m.status = 'CONFIRMED'
               AND m.type = 'CONSUMPTION'
               AND m.precision = 'ESTIMATED'
               AND m."confirmedAt" > COALESCE(
                 (
                   SELECT MAX(m2."confirmedAt")
                   FROM "inventory_movement_lines" ml2
                   INNER JOIN "inventory_movements" m2
                     ON m2.id = ml2."movementId" AND m2."tenantId" = ml2."tenantId"
                   WHERE ml2."tenantId" = $1
                     AND ml2."variantId" = v.id
                     AND ($${whParamIdx}::uuid IS NULL OR ml2."warehouseId" = $${whParamIdx}::uuid)
                     AND m2.status = 'CONFIRMED'
                     AND m2.type = 'ADJUSTMENT'
                 ),
                 '1970-01-01'::timestamp
               )
           ) AS "estimatedSinceLastReview"
         FROM "product_variants" v
         INNER JOIN "products" p
           ON p.id = v."productId" AND p."tenantId" = v."tenantId"
         INNER JOIN "units_of_measure" u
           ON u.id = p."baseUnitId"
         LEFT JOIN "product_variant_identifiers" sku
           ON sku."tenantId" = v."tenantId" AND sku."productId" = v."productId"
          AND sku."variantId" = v.id AND sku.kind = $2 AND sku."retiredAt" IS NULL
         LEFT JOIN "warehouses" w
           ON w.id = $${whParamIdx}::uuid AND w."tenantId" = $1
         LEFT JOIN "warehouse_locations" l
           ON l.id = $${locParamIdx}::uuid AND l."tenantId" = $1
         LEFT JOIN "inventory_balances" b
           ON b."tenantId" = $1
          AND b."warehouseId" = $${whParamIdx}::uuid
          AND b."locationId" = $${locParamIdx}::uuid
          AND b."variantId" = v.id
         WHERE v."tenantId" = $1
           AND v."isActive" = true
           AND p."isActive" = true
           ${whereExtra}
         ORDER BY p.name ${orderDir}, v.id ASC
         LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
        params,
      );

      const labels = await loadProductVariantLabels(
        manager,
        tenant.id,
        rows.map((r) => r.variantId),
      );

      const statsRow = await manager.query<InventoryConsumptionStatsDto[]>(
        `SELECT
           COUNT(*) FILTER (WHERE p.type <> 'SERVICE' AND p."inventoryControl" = 'EXACT')::int AS exact,
           COUNT(*) FILTER (WHERE p.type <> 'SERVICE' AND p."inventoryControl" = 'ESTIMATED')::int AS estimated,
           COUNT(*) FILTER (WHERE p.type <> 'SERVICE' AND p."inventoryControl" = 'PERIODIC')::int AS periodic,
           COUNT(*) FILTER (WHERE p.type = 'SERVICE' OR p."inventoryControl" = 'NONE')::int AS none
         FROM "product_variants" v
         INNER JOIN "products" p
           ON p.id = v."productId" AND p."tenantId" = v."tenantId"
         WHERE v."tenantId" = $1
           AND v."isActive" = true
           AND p."isActive" = true`,
        [tenant.id],
      );

      const items: InventoryConsumptionItemDto[] = rows.map((row) => {
        const controlled = isInventoryControlled(
          row.productType,
          row.inventoryControl,
        );
        return {
          productId: row.productId,
          productCode: row.productCode,
          productName: row.productName,
          productType: row.productType,
          inventoryControl: controlled
            ? row.inventoryControl
            : InventoryControl.NONE,
          variantId: row.variantId,
          variantLabel: labels.get(row.variantId) ?? 'Variante predeterminada',
          sku: row.sku ?? null,
          baseUnitId: row.baseUnitId,
          baseUnitCode: row.baseUnitCode,
          baseUnitSymbol: row.baseUnitSymbol,
          warehouseId: row.warehouseId ?? null,
          warehouseCode: row.warehouseCode ?? null,
          warehouseName: row.warehouseName ?? null,
          locationId: row.locationId ?? null,
          locationCode: row.locationCode ?? null,
          locationName: row.locationName ?? null,
          physicalQuantity:
            controlled && row.physicalQuantity !== null
              ? normalizeDecimalString(row.physicalQuantity)
              : null,
          version: Number(row.version ?? 0),
          lastRegularizedAt: row.lastRegularizedAt ?? null,
          lastConsumptionAt: row.lastConsumptionAt ?? null,
          estimatedSinceLastReview: Number(row.estimatedSinceLastReview ?? 0),
          controlled,
          trackingSummary: this.trackingSummary(
            controlled ? row.inventoryControl : InventoryControl.NONE,
          ),
        };
      });

      return {
        items,
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
        stats: statsRow[0] ?? {
          exact: 0,
          estimated: 0,
          periodic: 0,
          none: 0,
        },
      };
    });
  }

  async listHistory(
    userId: string,
    tenantId: string | undefined,
    page = 1,
    pageSize: 5 | 10 | 20 | 50 = 10,
    warehouseId?: string,
  ): Promise<InventoryConsumptionHistoryPageDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_VIEW,
      );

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
        .where(
          `m."tenantId" = :tenantId AND m.status = :confirmed AND (m.type = :consumptionType OR (m.type = :adjustmentType AND m."adjustmentMode" = :periodicMode))`,
          {
            tenantId: tenant.id,
            confirmed: InventoryMovementStatus.CONFIRMED,
            consumptionType: InventoryMovementType.CONSUMPTION,
            adjustmentType: InventoryMovementType.ADJUSTMENT,
            periodicMode: InventoryAdjustmentMode.PERIODIC_REVIEW,
          },
        );

      if (warehouseId) {
        qb.andWhere('ml."warehouseId" = :warehouseId', { warehouseId });
      }

      const total = await qb.getCount();
      const rows = await qb
        .select([
          'm.id AS "id"',
          'm.number AS "number"',
          'm.type AS "type"',
          'm.precision AS "precision"',
          'm."adjustmentMode" AS "adjustmentMode"',
          'm."consumptionOrigin" AS "consumptionOrigin"',
          'w.code AS "warehouseCode"',
          'w.name AS "warehouseName"',
          'l.code AS "locationCode"',
          'p.name AS "productName"',
          'p.code AS "productCode"',
          'ml."variantId" AS "variantId"',
          'sku.value AS "sku"',
          'ml.direction AS "direction"',
          'ml.quantity AS "quantity"',
          'u.symbol AS "unitSymbol"',
          'ml."baseQuantity" AS "baseQuantity"',
          'bu.symbol AS "baseUnitSymbol"',
          'ml."physicalBefore" AS "physicalBefore"',
          'ml."physicalAfter" AS "physicalAfter"',
          'm.reason AS "reason"',
          'ml.notes AS "notes"',
          `btrim(fu."firstName" || ' ' || COALESCE(fu."lastName", '')) AS "confirmedByName"`,
          'm."confirmedAt" AS "confirmedAt"',
        ])
        .orderBy('m."confirmedAt"', 'DESC')
        .addOrderBy('m.id', 'DESC')
        .offset((page - 1) * pageSize)
        .limit(pageSize)
        .getRawMany<ConsumptionHistoryRow>();

      const labels = await loadProductVariantLabels(
        manager,
        tenant.id,
        Array.from(new Set(rows.map((r) => r.variantId))),
      );

      const items: InventoryConsumptionHistoryItemDto[] = rows.map((row) => {
        const baseQty = normalizeDecimalString(row.baseQuantity);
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
          type: row.type,
          precision: row.precision ?? InventoryMovementPrecision.REAL,
          adjustmentMode: row.adjustmentMode,
          consumptionOrigin: row.consumptionOrigin ?? null,
          warehouseCode: row.warehouseCode,
          warehouseName: row.warehouseName,
          locationCode: row.locationCode,
          productName: row.productName,
          productCode: row.productCode,
          variantLabel: labels.get(row.variantId) ?? 'Variante predeterminada',
          sku: row.sku ?? null,
          direction: row.direction,
          quantity: normalizeDecimalString(row.quantity),
          unitSymbol: row.unitSymbol,
          baseQuantity: baseQty,
          baseUnitSymbol: row.baseUnitSymbol,
          physicalBefore: before,
          physicalAfter: after,
          reason: row.reason,
          notes: row.notes ?? null,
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
      };
    });
  }

  async register(
    userId: string,
    tenantId: string | undefined,
    dto: CreateInventoryConsumptionDto,
    headerIdempotencyKey?: string | null,
  ): Promise<InventoryMovementDetailDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_MANAGE,
      );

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
          'Este artículo no controla inventario (servicio o sin control) y no genera movimientos de consumo.',
        );
      }

      const key = (dto.idempotencyKey ?? headerIdempotencyKey)?.trim() || null;

      // Modalidad PERIODIC con saldo observado -> reutiliza Ajustes (CREAT-31)
      if (
        variantMeta.inventoryControl === InventoryControl.PERIODIC &&
        dto.observedQuantity !== undefined &&
        dto.observedQuantity !== null
      ) {
        const origin = dto.origin?.trim() || 'Revisión periódica';
        const reason =
          dto.reason?.trim() || 'Regularización periódica por saldo observado';
        const result = await this.adjustments.createInTransaction(
          manager,
          tenant,
          userId,
          {
            warehouseId: dto.warehouseId,
            locationId: dto.locationId ?? null,
            variantId: dto.variantId,
            mode: InventoryAdjustmentMode.PERIODIC_REVIEW,
            countedQuantity: dto.observedQuantity,
            unitId: dto.unitId ?? null,
            unitEquivalenceId: dto.unitEquivalenceId ?? null,
            expectedVersion: dto.expectedVersion,
            reason,
            notes: dto.notes ?? null,
            reference: dto.reference ?? null,
            idempotencyKey: key,
          },
          key,
          {
            precision: InventoryMovementPrecision.REAL,
            consumptionOrigin: origin,
          },
        );

        await this.audit.log(
          tenant.id,
          userId,
          'INVENTORY_PERIODIC_CONSUMPTION_REVIEWED',
          'InventoryMovement',
          result.id,
          {
            number: result.number,
            variantId: dto.variantId,
            origin,
          },
          manager,
        );

        return result;
      }

      if (
        variantMeta.inventoryControl === InventoryControl.PERIODIC &&
        !dto.quantity
      ) {
        throw new BadRequestException(
          'Para artículos con control periódico indica el saldo físico observado para generar el ajuste por diferencia.',
        );
      }

      // Modalidad EXACT o ESTIMATED (o consumo manual aproximado) -> motor CREAT-29
      if (!dto.quantity || parseScaledDecimal(dto.quantity, 'cantidad') <= 0n) {
        throw new BadRequestException(
          'La cantidad consumida debe ser mayor que cero.',
        );
      }

      if (key) {
        await manager.query(
          'SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))',
          [`inv-idem:${tenant.id}`, key],
        );
        const existing = await manager.findOne(InventoryMovement, {
          where: { tenantId: tenant.id, idempotencyKey: key },
        });
        if (existing) {
          if (existing.type === InventoryMovementType.CONSUMPTION) {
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

      const precision =
        variantMeta.inventoryControl === InventoryControl.EXACT
          ? InventoryMovementPrecision.REAL
          : InventoryMovementPrecision.ESTIMATED;

      const origin =
        dto.origin?.trim() ||
        (precision === InventoryMovementPrecision.REAL
          ? 'Consumo manual real'
          : 'Consumo manual estimado');

      const reason =
        dto.reason?.trim() ||
        (precision === InventoryMovementPrecision.REAL
          ? 'Registro de consumo real'
          : 'Registro de consumo estimado');

      const location = await this.locations.resolveLocationOrDefault(
        manager,
        tenant.id,
        dto.warehouseId,
        dto.locationId,
      );

      const header = await this.movements.postSystemMovement(manager, {
        tenant,
        userId,
        type: InventoryMovementType.CONSUMPTION,
        sourceType: InventoryMovementSource.CONSUMPTION,
        warehouseId: dto.warehouseId,
        locationId: location.id,
        reference: dto.reference ?? null,
        reason,
        precision,
        consumptionOrigin: origin,
        idempotencyKey: key,
        lines: [
          {
            warehouseId: dto.warehouseId,
            locationId: location.id,
            variantId: dto.variantId,
            direction: InventoryMovementDirection.OUT,
            quantity: dto.quantity,
            unitId: dto.unitId ?? null,
            unitEquivalenceId: dto.unitEquivalenceId ?? null,
            notes: dto.notes ?? null,
          },
        ],
      });

      await this.audit.log(
        tenant.id,
        userId,
        'INVENTORY_CONSUMPTION_REGISTERED',
        'InventoryMovement',
        header.id,
        {
          number: header.number,
          variantId: dto.variantId,
          control: variantMeta.inventoryControl,
          precision,
          origin,
        },
        manager,
      );

      return this.movements.loadDetailInTransaction(
        manager,
        tenant.id,
        header.id,
      );
    });
  }

  private trackingSummary(control: InventoryControl): string {
    switch (control) {
      case InventoryControl.EXACT:
        return 'Exacto · consumo manual real';
      case InventoryControl.ESTIMATED:
        return 'Estimado · consumo aproximado sin medición por pedido';
      case InventoryControl.PERIODIC:
        return 'Periódico · revisión física por saldo observado';
      default:
        return 'Sin control · no genera movimientos';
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
