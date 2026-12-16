import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { ProductIdentifierKind } from '../products/product-identifier.entity';
import { loadProductVariantLabels } from '../products/product-variant-queries';
import {
  InventoryControl,
  ProductType,
  SupplyPreference,
} from '../products/product.entity';
import {
  TenantAuthorizationService,
  TenantPermission,
} from '../tenants/tenant-authorization.service';
import { Tenant, TenantStatus } from '../tenants/tenant.entity';
import { isInventoryControlled } from './inventory-balances.service';
import { normalizeDecimalString } from './inventory-decimal';
import {
  InventoryStockItemDto,
  InventoryStockListQueryDto,
  InventoryStockPageDto,
  InventoryStockStatsDto,
  InventoryStockStatus,
} from './inventory-stock.dto';
import { WarehouseLocation } from './warehouse-location.entity';
import { Warehouse, WarehouseType } from './warehouse.entity';

type StockRawRow = {
  productId: string;
  productCode: string;
  productName: string;
  productType: ProductType;
  inventoryControl: InventoryControl;
  supplyPreference: SupplyPreference;
  variantId: string;
  sku: string | null;
  baseUnitId: string;
  baseUnitCode: string;
  baseUnitSymbol: string;
  branchId: string | null;
  branchName: string | null;
  warehouseId: string | null;
  warehouseCode: string | null;
  warehouseName: string | null;
  locationId: string | null;
  locationCode: string | null;
  locationName: string | null;
  physicalQuantity: string | null;
  stockStatus: InventoryStockStatus;
  version: number;
  updatedAt: Date | null;
};

@Injectable()
export class InventoryStockService {
  constructor(
    private readonly database: DataSource,
    private readonly authorization: TenantAuthorizationService,
  ) {}

  async list(
    userId: string,
    tenantId: string | undefined,
    query: InventoryStockListQueryDto,
  ): Promise<InventoryStockPageDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_VIEW,
      );

      if (query.locationId && !query.warehouseId) {
        throw new BadRequestException(
          'Selecciona un almacén antes de filtrar por ubicación.',
        );
      }

      let filteredWh: Warehouse | null = null;
      let filteredLoc: WarehouseLocation | null = null;
      if (query.warehouseId) {
        filteredWh = await manager.findOne(Warehouse, {
          where: { id: query.warehouseId, tenantId: tenant.id },
        });
        if (!filteredWh) {
          throw new BadRequestException('Almacén no encontrado.');
        }
        if (query.locationId) {
          filteredLoc = await manager.findOne(WarehouseLocation, {
            where: {
              id: query.locationId,
              tenantId: tenant.id,
              warehouseId: filteredWh.id,
            },
          });
          if (!filteredLoc) {
            throw new BadRequestException(
              'Ubicación no encontrada en el almacén seleccionado.',
            );
          }
        }
      }

      const page = query.page ?? 1;
      const pageSize = query.pageSize ?? 10;
      const sort = query.sort ?? 'product';

      const params: unknown[] = [tenant.id, ProductIdentifierKind.SKU];
      const addParam = (val: unknown) => {
        params.push(val);
        return `$${params.length}`;
      };

      const whFilterParam = addParam(query.warehouseId ?? null);
      const locFilterParam = addParam(query.locationId ?? null);
      const branchFilterParam = addParam(query.branchId ?? null);

      const postFilters: string[] = [];
      if (query.inventoryControl) {
        const p = addParam(query.inventoryControl);
        postFilters.push(`s."effectiveControl" = ${p}`);
      }
      if (query.stockStatus) {
        const p = addParam(query.stockStatus);
        postFilters.push(`s."stockStatus" = ${p}`);
      }
      if (query.search) {
        const p = addParam(`%${query.search}%`);
        postFilters.push(
          `(s."productCode" ILIKE ${p} OR s."productName" ILIKE ${p} OR COALESCE(s.sku, '') ILIKE ${p} OR COALESCE(s."warehouseCode", '') ILIKE ${p} OR COALESCE(s."warehouseName", '') ILIKE ${p} OR COALESCE(s."locationCode", '') ILIKE ${p} OR COALESCE(s."locationName", '') ILIKE ${p})`,
        );
      }

      const hasLocationScope = Boolean(
        query.branchId || query.warehouseId || query.locationId,
      );

      const nonControlledBranch = hasLocationScope
        ? ''
        : `
        UNION ALL
        SELECT
          p.id AS "productId",
          p.code AS "productCode",
          p.name AS "productName",
          p.type AS "productType",
          p."inventoryControl" AS "inventoryControl",
          'NONE'::varchar AS "effectiveControl",
          p."supplyPreference" AS "supplyPreference",
          v.id AS "variantId",
          sku.value AS "sku",
          u.id AS "baseUnitId",
          u.code AS "baseUnitCode",
          u.symbol AS "baseUnitSymbol",
          NULL::uuid AS "branchId",
          NULL::varchar AS "branchName",
          NULL::uuid AS "warehouseId",
          NULL::varchar AS "warehouseCode",
          NULL::varchar AS "warehouseName",
          NULL::uuid AS "locationId",
          NULL::varchar AS "locationCode",
          NULL::varchar AS "locationName",
          NULL::numeric(30,12) AS "physicalQuantityNum",
          NULL::text AS "physicalQuantity",
          'NOT_APPLICABLE'::varchar AS "stockStatus",
          0::int AS "version",
          NULL::timestamp AS "updatedAt"
        FROM "product_variants" v
        INNER JOIN "products" p
          ON p.id = v."productId" AND p."tenantId" = v."tenantId"
        INNER JOIN "units_of_measure" u
          ON u.id = p."baseUnitId"
        LEFT JOIN "product_variant_identifiers" sku
          ON sku."tenantId" = v."tenantId" AND sku."productId" = v."productId"
         AND sku."variantId" = v.id AND sku.kind = $2 AND sku."retiredAt" IS NULL
        WHERE v."tenantId" = $1
          AND v."isActive" = true
          AND p."isActive" = true
          AND (p.type = 'SERVICE' OR p."inventoryControl" = 'NONE')
      `;

      const cteSql = `
        WITH matched_balances AS (
          SELECT
            b."variantId",
            b."warehouseId",
            b."locationId",
            b."physicalQuantity",
            b.version,
            b."updatedAt",
            w."branchId",
            br.name AS "branchName",
            w.code AS "warehouseCode",
            w.name AS "warehouseName",
            l.code AS "locationCode",
            l.name AS "locationName"
          FROM "inventory_balances" b
          INNER JOIN "warehouses" w
            ON w.id = b."warehouseId" AND w."tenantId" = b."tenantId"
          INNER JOIN "branches" br
            ON br.id = w."branchId" AND br."tenantId" = w."tenantId"
          INNER JOIN "warehouse_locations" l
            ON l.id = b."locationId" AND l."tenantId" = b."tenantId" AND l."warehouseId" = b."warehouseId"
          WHERE b."tenantId" = $1
            AND w.type = '${WarehouseType.PHYSICAL}'
            AND w."isTransit" = false
            AND (${whFilterParam}::uuid IS NULL OR b."warehouseId" = ${whFilterParam}::uuid)
            AND (${locFilterParam}::uuid IS NULL OR b."locationId" = ${locFilterParam}::uuid)
            AND (${branchFilterParam}::uuid IS NULL OR w."branchId" = ${branchFilterParam}::uuid)
        ),
        stock_entries AS (
          SELECT
            p.id AS "productId",
            p.code AS "productCode",
            p.name AS "productName",
            p.type AS "productType",
            p."inventoryControl" AS "inventoryControl",
            p."inventoryControl" AS "effectiveControl",
            p."supplyPreference" AS "supplyPreference",
            v.id AS "variantId",
            sku.value AS "sku",
            u.id AS "baseUnitId",
            u.code AS "baseUnitCode",
            u.symbol AS "baseUnitSymbol",
            mb."branchId" AS "branchId",
            mb."branchName" AS "branchName",
            mb."warehouseId" AS "warehouseId",
            mb."warehouseCode" AS "warehouseCode",
            mb."warehouseName" AS "warehouseName",
            mb."locationId" AS "locationId",
            mb."locationCode" AS "locationCode",
            mb."locationName" AS "locationName",
            mb."physicalQuantity" AS "physicalQuantityNum",
            mb."physicalQuantity"::text AS "physicalQuantity",
            CASE WHEN mb."physicalQuantity" > 0 THEN 'IN_STOCK' ELSE 'OUT_OF_STOCK' END AS "stockStatus",
            mb.version AS "version",
            mb."updatedAt" AS "updatedAt"
          FROM matched_balances mb
          INNER JOIN "product_variants" v
            ON v.id = mb."variantId" AND v."tenantId" = $1
          INNER JOIN "products" p
            ON p.id = v."productId" AND p."tenantId" = v."tenantId"
          INNER JOIN "units_of_measure" u
            ON u.id = p."baseUnitId"
          LEFT JOIN "product_variant_identifiers" sku
            ON sku."tenantId" = v."tenantId" AND sku."productId" = v."productId"
           AND sku."variantId" = v.id AND sku.kind = $2 AND sku."retiredAt" IS NULL
          WHERE v."isActive" = true
            AND p."isActive" = true
            AND p.type <> 'SERVICE'
            AND p."inventoryControl" <> 'NONE'

          UNION ALL

          SELECT
            p.id AS "productId",
            p.code AS "productCode",
            p.name AS "productName",
            p.type AS "productType",
            p."inventoryControl" AS "inventoryControl",
            p."inventoryControl" AS "effectiveControl",
            p."supplyPreference" AS "supplyPreference",
            v.id AS "variantId",
            sku.value AS "sku",
            u.id AS "baseUnitId",
            u.code AS "baseUnitCode",
            u.symbol AS "baseUnitSymbol",
            fw."branchId" AS "branchId",
            fbr.name AS "branchName",
            fw.id AS "warehouseId",
            fw.code AS "warehouseCode",
            fw.name AS "warehouseName",
            fl.id AS "locationId",
            fl.code AS "locationCode",
            fl.name AS "locationName",
            0::numeric(30,12) AS "physicalQuantityNum",
            '0'::text AS "physicalQuantity",
            'OUT_OF_STOCK'::varchar AS "stockStatus",
            0::int AS "version",
            NULL::timestamp AS "updatedAt"
          FROM "product_variants" v
          INNER JOIN "products" p
            ON p.id = v."productId" AND p."tenantId" = v."tenantId"
          INNER JOIN "units_of_measure" u
            ON u.id = p."baseUnitId"
          LEFT JOIN "product_variant_identifiers" sku
            ON sku."tenantId" = v."tenantId" AND sku."productId" = v."productId"
           AND sku."variantId" = v.id AND sku.kind = $2 AND sku."retiredAt" IS NULL
          LEFT JOIN "warehouses" fw
            ON fw.id = ${whFilterParam}::uuid AND fw."tenantId" = $1
          LEFT JOIN "branches" fbr
            ON fbr.id = fw."branchId" AND fbr."tenantId" = $1
          LEFT JOIN "warehouse_locations" fl
            ON fl.id = ${locFilterParam}::uuid AND fl."tenantId" = $1
          WHERE v."tenantId" = $1
            AND v."isActive" = true
            AND p."isActive" = true
            AND p.type <> 'SERVICE'
            AND p."inventoryControl" <> 'NONE'
            AND NOT EXISTS (
              SELECT 1 FROM matched_balances mb WHERE mb."variantId" = v.id
            )
          ${nonControlledBranch}
        )
      `;

      const whereClause = postFilters.length
        ? `WHERE ${postFilters.join(' AND ')}`
        : '';

      const countRows = await manager.query<{ total: number }[]>(
        `${cteSql} SELECT COUNT(*)::int AS total FROM stock_entries s ${whereClause}`,
        params,
      );
      const total = Number(countRows[0]?.total ?? 0);

      let orderBy: string;
      switch (sort) {
        case '-product':
          orderBy =
            's."productName" DESC, COALESCE(s."warehouseCode", \'\') ASC, COALESCE(s."locationCode", \'\') ASC, s."variantId" ASC';
          break;
        case 'physical':
          orderBy =
            's."physicalQuantityNum" ASC NULLS LAST, s."productName" ASC, s."variantId" ASC';
          break;
        case '-physical':
          orderBy =
            's."physicalQuantityNum" DESC NULLS LAST, s."productName" ASC, s."variantId" ASC';
          break;
        default:
          orderBy =
            's."productName" ASC, COALESCE(s."warehouseCode", \'\') ASC, COALESCE(s."locationCode", \'\') ASC, s."variantId" ASC';
      }

      const pageParams = [...params, pageSize, (page - 1) * pageSize];
      const limitIdx = pageParams.length - 1;
      const offsetIdx = pageParams.length;

      const rows = await manager.query<StockRawRow[]>(
        `${cteSql}
         SELECT
           s."productId", s."productCode", s."productName", s."productType",
           s."inventoryControl", s."supplyPreference", s."variantId", s.sku,
           s."baseUnitId", s."baseUnitCode", s."baseUnitSymbol",
           s."branchId", s."branchName", s."warehouseId", s."warehouseCode", s."warehouseName",
           s."locationId", s."locationCode", s."locationName",
           s."physicalQuantity", s."stockStatus", s.version, s."updatedAt"
         FROM stock_entries s
         ${whereClause}
         ORDER BY ${orderBy}
         LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
        pageParams,
      );

      const labels = await loadProductVariantLabels(
        manager,
        tenant.id,
        Array.from(new Set(rows.map((r) => r.variantId))),
      );

      // Estadísticas globales por conteo de variantes (sin sumar unidades incompatibles)
      const statsRows = await manager.query<InventoryStockStatsDto[]>(
        `WITH variant_totals AS (
           SELECT
             v.id AS "variantId",
             p.type AS "productType",
             p."inventoryControl" AS "inventoryControl",
             COALESCE((
               SELECT SUM(b."physicalQuantity")
               FROM "inventory_balances" b
               INNER JOIN "warehouses" w
                 ON w.id = b."warehouseId" AND w."tenantId" = b."tenantId"
               WHERE b."tenantId" = $1
                 AND b."variantId" = v.id
                 AND w.type = '${WarehouseType.PHYSICAL}'
                 AND w."isTransit" = false
             ), 0) AS "totalPhysical"
           FROM "product_variants" v
           INNER JOIN "products" p
             ON p.id = v."productId" AND p."tenantId" = v."tenantId"
           WHERE v."tenantId" = $1
             AND v."isActive" = true
             AND p."isActive" = true
         )
         SELECT
           COUNT(*) FILTER (WHERE "productType" <> 'SERVICE' AND "inventoryControl" <> 'NONE' AND "totalPhysical" > 0)::int AS "variantsWithStock",
           COUNT(*) FILTER (WHERE "productType" <> 'SERVICE' AND "inventoryControl" <> 'NONE' AND "totalPhysical" <= 0)::int AS "variantsOutOfStock",
           COUNT(*) FILTER (WHERE "productType" = 'SERVICE' OR "inventoryControl" = 'NONE')::int AS "nonControlledVariants",
           COUNT(*) FILTER (WHERE "productType" <> 'SERVICE' AND "inventoryControl" IN ('ESTIMATED', 'PERIODIC'))::int AS "estimatedOrPeriodicVariants"
         FROM variant_totals`,
        [tenant.id],
      );

      const items: InventoryStockItemDto[] = rows.map((row) => {
        const controlled = isInventoryControlled(
          row.productType,
          row.inventoryControl,
        );
        return {
          rowKey: `${row.variantId}|${row.warehouseId ?? 'none'}|${row.locationId ?? 'none'}`,
          productId: row.productId,
          productCode: row.productCode,
          productName: row.productName,
          productType: row.productType,
          inventoryControl: controlled
            ? row.inventoryControl
            : InventoryControl.NONE,
          supplyPreference: row.supplyPreference,
          variantId: row.variantId,
          variantLabel: labels.get(row.variantId) ?? 'Variante predeterminada',
          sku: row.sku ?? null,
          baseUnitId: row.baseUnitId,
          baseUnitCode: row.baseUnitCode,
          baseUnitSymbol: row.baseUnitSymbol,
          branchId: row.branchId ?? null,
          branchName: row.branchName ?? null,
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
          stockStatus: row.stockStatus,
          controlled,
          version: Number(row.version ?? 0),
          updatedAt: row.updatedAt ?? null,
        };
      });

      return {
        items,
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
        stats: statsRows[0] ?? {
          variantsWithStock: 0,
          variantsOutOfStock: 0,
          nonControlledVariants: 0,
          estimatedOrPeriodicVariants: 0,
        },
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
