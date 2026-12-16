import {
  BadRequestException,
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
import {
  TenantAuthorizationService,
  TenantPermission,
} from '../tenants/tenant-authorization.service';
import { Tenant, TenantStatus } from '../tenants/tenant.entity';
import { isInventoryControlled } from './inventory-balances.service';
import {
  formatScaledDecimal,
  normalizeDecimalString,
  parseScaledDecimal,
} from './inventory-decimal';
import {
  InventoryKardexEntryDto,
  InventoryKardexPageDto,
  InventoryKardexQueryDto,
} from './inventory-kardex.dto';
import {
  InventoryAdjustmentMode,
  InventoryMovementDirection,
  InventoryMovementPrecision,
  InventoryMovementSource,
  InventoryMovementType,
} from './inventory-movement.entity';
import { WarehouseLocation } from './warehouse-location.entity';
import { Warehouse } from './warehouse.entity';

type KardexRow = {
  lineId: string;
  movementId: string;
  lineNumber: number;
  number: string;
  type: InventoryMovementType;
  sourceType: InventoryMovementSource;
  precision: InventoryMovementPrecision;
  adjustmentMode: InventoryAdjustmentMode | null;
  consumptionOrigin: string | null;
  confirmedAt: Date;
  confirmedByName: string;
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  locationId: string;
  locationCode: string;
  locationName: string;
  direction: InventoryMovementDirection;
  originalQuantity: string;
  unitSymbol: string;
  factor: string;
  baseQuantity: string;
  runningBalance: string;
  reference: string | null;
  reason: string;
  notes: string | null;
  reversalOfId: string | null;
  reversalOfNumber: string | null;
  reversedById: string | null;
  reversedByNumber: string | null;
};

@Injectable()
export class InventoryKardexService {
  constructor(
    private readonly database: DataSource,
    private readonly authorization: TenantAuthorizationService,
  ) {}

  async query(
    userId: string,
    tenantId: string | undefined,
    query: InventoryKardexQueryDto,
  ): Promise<InventoryKardexPageDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_VIEW,
      );

      if (query.dateFrom && query.dateTo && query.dateFrom > query.dateTo) {
        throw new BadRequestException(
          'La fecha inicial (dateFrom) no puede ser posterior a la fecha final (dateTo).',
        );
      }

      if (query.locationId && !query.warehouseId) {
        throw new BadRequestException(
          'Selecciona un almacén antes de filtrar por ubicación.',
        );
      }

      let warehouse: Warehouse | null = null;
      let location: WarehouseLocation | null = null;
      if (query.warehouseId) {
        warehouse = await manager.findOne(Warehouse, {
          where: { id: query.warehouseId, tenantId: tenant.id },
        });
        if (!warehouse) {
          throw new NotFoundException('Almacén no encontrado.');
        }
        if (query.locationId) {
          location = await manager.findOne(WarehouseLocation, {
            where: {
              id: query.locationId,
              tenantId: tenant.id,
              warehouseId: warehouse.id,
            },
          });
          if (!location) {
            throw new NotFoundException(
              'Ubicación no encontrada en el almacén seleccionado.',
            );
          }
        }
      }

      const variantMeta = await manager
        .createQueryBuilder(ProductVariant, 'v')
        .innerJoin(
          Product,
          'p',
          'p.id = v."productId" AND p."tenantId" = v."tenantId"',
        )
        .innerJoin(UnitOfMeasure, 'u', 'u.id = p."baseUnitId"')
        .leftJoin(
          ProductVariantIdentifier,
          'sku',
          'sku."tenantId" = v."tenantId" AND sku."productId" = v."productId" AND sku."variantId" = v.id AND sku.kind = :skuKind AND sku."retiredAt" IS NULL',
          { skuKind: ProductIdentifierKind.SKU },
        )
        .select([
          'v.id AS "variantId"',
          'p.id AS "productId"',
          'p.code AS "productCode"',
          'p.name AS "productName"',
          'p.type AS "productType"',
          'p."inventoryControl" AS "inventoryControl"',
          'u.code AS "baseUnitCode"',
          'u.symbol AS "baseUnitSymbol"',
          'sku.value AS "sku"',
        ])
        .where('v."tenantId" = :tenantId AND v.id = :variantId', {
          tenantId: tenant.id,
          variantId: query.variantId,
        })
        .getRawOne<{
          variantId: string;
          productId: string;
          productCode: string;
          productName: string;
          productType: ProductType;
          inventoryControl: InventoryControl;
          baseUnitCode: string;
          baseUnitSymbol: string;
          sku: string | null;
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
          'Este artículo no tiene control de inventario y no posee Kardex.',
        );
      }

      const labels = await loadProductVariantLabels(manager, tenant.id, [
        variantMeta.variantId,
      ]);

      const page = query.page ?? 1;
      const pageSize = query.pageSize ?? 10;

      // Construir parámetros compartidos para ámbito
      const scopeParams: unknown[] = [tenant.id, variantMeta.variantId];
      const scopeConds: string[] = [
        'ml."tenantId" = $1',
        'ml."variantId" = $2',
        `m.status = 'CONFIRMED'`,
      ];

      if (warehouse) {
        scopeParams.push(warehouse.id);
        scopeConds.push(`ml."warehouseId" = $${scopeParams.length}`);
      } else {
        scopeConds.push(`w.type = 'PHYSICAL' AND w."isTransit" = false`);
      }

      if (location) {
        scopeParams.push(location.id);
        scopeConds.push(`ml."locationId" = $${scopeParams.length}`);
      }

      const scopeWhere = scopeConds.join(' AND ');

      // 1. Saldo de apertura anterior a dateFrom (0 si no se envía dateFrom)
      let openingScaled = 0n;
      if (query.dateFrom) {
        const openParams = [...scopeParams, query.dateFrom];
        const openRows = await manager.query<{ opening: string }[]>(
          `SELECT COALESCE(SUM(CASE WHEN ml.direction = 'IN' THEN ml."baseQuantity" ELSE -ml."baseQuantity" END), 0)::text AS opening
           FROM "inventory_movement_lines" ml
           INNER JOIN "inventory_movements" m
             ON m.id = ml."movementId" AND m."tenantId" = ml."tenantId"
           INNER JOIN "warehouses" w
             ON w.id = ml."warehouseId" AND w."tenantId" = ml."tenantId"
           WHERE ${scopeWhere}
             AND m."confirmedAt" < $${openParams.length}::date`,
          openParams,
        );
        openingScaled = parseScaledDecimal(openRows[0]?.opening ?? '0');
      }
      const openingBalanceStr = formatScaledDecimal(openingScaled);

      // 2. Condiciones de rango temporal sobre la serie acumulada
      const seriesParams = [...scopeParams];
      const dateConds: string[] = [];
      if (query.dateFrom) {
        seriesParams.push(query.dateFrom);
        dateConds.push(`m."confirmedAt" >= $${seriesParams.length}::date`);
      }
      if (query.dateTo) {
        seriesParams.push(query.dateTo);
        dateConds.push(
          `m."confirmedAt" < ($${seriesParams.length}::date + interval '1 day')`,
        );
      }
      const rangeWhere = dateConds.length
        ? `AND ${dateConds.join(' AND ')}`
        : '';

      // Filtros de presentación (aplicados después de calcular runningBalance)
      const viewConds: string[] = [];
      if (query.type) {
        seriesParams.push(query.type);
        viewConds.push(`k.type = $${seriesParams.length}`);
      }
      if (query.sourceType) {
        seriesParams.push(query.sourceType);
        viewConds.push(`k."sourceType" = $${seriesParams.length}`);
      }
      const viewWhere = viewConds.length
        ? `WHERE ${viewConds.join(' AND ')}`
        : '';

      seriesParams.push(openingBalanceStr);
      const openingParamIdx = seriesParams.length;

      const cteSql = `
        WITH series AS (
          SELECT
            ml.id AS "lineId",
            m.id AS "movementId",
            ml."lineNumber" AS "lineNumber",
            m.number AS "number",
            m.type AS "type",
            m."sourceType" AS "sourceType",
            m.precision AS "precision",
            m."adjustmentMode" AS "adjustmentMode",
            m."consumptionOrigin" AS "consumptionOrigin",
            m."confirmedAt" AS "confirmedAt",
            btrim(fu."firstName" || ' ' || COALESCE(fu."lastName", '')) AS "confirmedByName",
            ml."warehouseId" AS "warehouseId",
            w.code AS "warehouseCode",
            w.name AS "warehouseName",
            ml."locationId" AS "locationId",
            l.code AS "locationCode",
            l.name AS "locationName",
            ml.direction AS "direction",
            ml.quantity AS "originalQuantity",
            u.symbol AS "unitSymbol",
            ml.factor AS "factor",
            ml."baseQuantity" AS "baseQuantity",
            ($${openingParamIdx}::numeric(30,12) + SUM(
              CASE WHEN ml.direction = 'IN' THEN ml."baseQuantity" ELSE -ml."baseQuantity" END
            ) OVER (
              ORDER BY m."confirmedAt" ASC, m.id ASC, ml."lineNumber" ASC
              ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
            ))::text AS "runningBalance",
            m.reference AS "reference",
            m.reason AS "reason",
            ml.notes AS "notes",
            m."reversalOfId" AS "reversalOfId",
            orig.number AS "reversalOfNumber",
            rev.id AS "reversedById",
            rev.number AS "reversedByNumber"
          FROM "inventory_movement_lines" ml
          INNER JOIN "inventory_movements" m
            ON m.id = ml."movementId" AND m."tenantId" = ml."tenantId"
          INNER JOIN "warehouses" w
            ON w.id = ml."warehouseId" AND w."tenantId" = ml."tenantId"
          INNER JOIN "warehouse_locations" l
            ON l.id = ml."locationId" AND l."tenantId" = ml."tenantId" AND l."warehouseId" = ml."warehouseId"
          INNER JOIN "units_of_measure" u
            ON u.id = ml."unitId"
          INNER JOIN "users" fu
            ON fu.id = m."confirmedById"
          LEFT JOIN "inventory_movements" orig
            ON orig.id = m."reversalOfId" AND orig."tenantId" = m."tenantId"
          LEFT JOIN "inventory_movements" rev
            ON rev."reversalOfId" = m.id AND rev."tenantId" = m."tenantId"
          WHERE ${scopeWhere}
            ${rangeWhere}
        )
      `;

      const summaryRows = await manager.query<
        {
          total: number;
          inTotal: string;
          outTotal: string;
          lastBalance: string | null;
        }[]
      >(
        `${cteSql}
         SELECT
           COUNT(*)::int AS total,
           COALESCE(SUM(CASE WHEN k.direction = 'IN' THEN k."baseQuantity" ELSE 0 END), 0)::text AS "inTotal",
           COALESCE(SUM(CASE WHEN k.direction = 'OUT' THEN k."baseQuantity" ELSE 0 END), 0)::text AS "outTotal",
           (SELECT s."runningBalance" FROM series s ORDER BY s."confirmedAt" DESC, s."movementId" DESC, s."lineNumber" DESC LIMIT 1) AS "lastBalance"
         FROM series k
         ${viewWhere}`,
        seriesParams,
      );

      const total = Number(summaryRows[0]?.total ?? 0);
      const periodInTotal = normalizeDecimalString(
        summaryRows[0]?.inTotal ?? '0',
      );
      const periodOutTotal = normalizeDecimalString(
        summaryRows[0]?.outTotal ?? '0',
      );
      const closingBalance = normalizeDecimalString(
        summaryRows[0]?.lastBalance ?? openingBalanceStr,
      );

      const pageParams = [...seriesParams, pageSize, (page - 1) * pageSize];
      const limitIdx = pageParams.length - 1;
      const offsetIdx = pageParams.length;

      const rows = await manager.query<KardexRow[]>(
        `${cteSql}
         SELECT *
         FROM series k
         ${viewWhere}
         ORDER BY k."confirmedAt" ASC, k."movementId" ASC, k."lineNumber" ASC
         LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
        pageParams,
      );

      const items: InventoryKardexEntryDto[] = rows.map((r) => {
        const baseQty = normalizeDecimalString(r.baseQuantity);
        return {
          lineId: r.lineId,
          movementId: r.movementId,
          lineNumber: Number(r.lineNumber),
          number: r.number,
          type: r.type,
          sourceType: r.sourceType,
          precision: r.precision ?? InventoryMovementPrecision.REAL,
          adjustmentMode: r.adjustmentMode,
          consumptionOrigin: r.consumptionOrigin ?? null,
          confirmedAt: r.confirmedAt,
          confirmedByName: r.confirmedByName,
          warehouseId: r.warehouseId,
          warehouseCode: r.warehouseCode,
          warehouseName: r.warehouseName,
          locationId: r.locationId,
          locationCode: r.locationCode,
          locationName: r.locationName,
          direction: r.direction,
          originalQuantity: normalizeDecimalString(r.originalQuantity),
          unitSymbol: r.unitSymbol,
          factor: normalizeDecimalString(r.factor),
          baseQuantity: baseQty,
          inQuantity:
            r.direction === InventoryMovementDirection.IN ? baseQty : '0',
          outQuantity:
            r.direction === InventoryMovementDirection.OUT ? baseQty : '0',
          runningBalance: normalizeDecimalString(r.runningBalance),
          baseUnitSymbol: variantMeta.baseUnitSymbol,
          reference: r.reference ?? null,
          reason: r.reason,
          notes: r.notes ?? null,
          reversalOfId: r.reversalOfId ?? null,
          reversalOfNumber: r.reversalOfNumber ?? null,
          reversedById: r.reversedById ?? null,
          reversedByNumber: r.reversedByNumber ?? null,
        };
      });

      return {
        scope: {
          productId: variantMeta.productId,
          productCode: variantMeta.productCode,
          productName: variantMeta.productName,
          variantId: variantMeta.variantId,
          variantLabel:
            labels.get(variantMeta.variantId) ?? 'Variante predeterminada',
          sku: variantMeta.sku ?? null,
          inventoryControl: variantMeta.inventoryControl,
          baseUnitCode: variantMeta.baseUnitCode,
          baseUnitSymbol: variantMeta.baseUnitSymbol,
          warehouseCode: warehouse?.code ?? null,
          warehouseName: warehouse?.name ?? null,
          locationCode: location?.code ?? null,
          locationName: location?.name ?? null,
        },
        summary: {
          openingBalance: openingBalanceStr,
          periodInTotal,
          periodOutTotal,
          closingBalance,
          movementCount: total,
        },
        items,
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      };
    });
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
