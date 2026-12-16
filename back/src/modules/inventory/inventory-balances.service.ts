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
  SupplyPreference,
} from '../products/product.entity';
import {
  TenantAuthorizationService,
  TenantPermission,
} from '../tenants/tenant-authorization.service';
import { Tenant, TenantStatus } from '../tenants/tenant.entity';
import {
  InventoryBalanceIdentityQueryDto,
  InventoryBalanceListQueryDto,
  InventoryBalancePageDto,
  InventoryBalanceResponseDto,
  InventoryBalanceStatsDto,
} from './inventory-balance.dto';
import {
  InventoryBalance,
  InventoryOwnership,
} from './inventory-balance.entity';
import {
  formatScaledDecimal,
  normalizeDecimalString,
  parseScaledDecimal,
} from './inventory-decimal';
import { WarehouseDeactivationCheck } from './warehouse-deactivation-restrictions';
import { WarehouseLocationDeactivationCheck } from './warehouse-location-deactivation-restrictions';
import { WarehouseLocation } from './warehouse-location.entity';
import { WarehouseLocationsService } from './warehouse-locations.service';
import { Warehouse, WarehouseType } from './warehouse.entity';

export interface ApplyInventoryBalanceDeltaInput {
  tenantId: string;
  warehouseId: string;
  locationId: string;
  variantId: string;
  physicalDelta?: string;
  reservedDelta?: string;
  transitDelta?: string;
}

export interface AppliedInventoryBalanceResult {
  id: string;
  tenantId: string;
  warehouseId: string;
  locationId: string;
  variantId: string;
  physicalQuantity: string;
  reservedQuantity: string;
  availableQuantity: string;
  transitQuantity: string;
  version: number;
}

type BalanceJoinedRow = {
  id: string;
  tenantId: string;
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  warehouseType: WarehouseType;
  warehouseIsTransit: boolean;
  locationId: string;
  locationCode: string;
  locationName: string;
  locationIsDefault: boolean;
  productId: string;
  productCode: string;
  productName: string;
  productType: ProductType;
  inventoryControl: InventoryControl;
  supplyPreference: SupplyPreference;
  variantId: string;
  combinationKey: string;
  sku: string | null;
  baseUnitId: string;
  baseUnitCode: string;
  baseUnitSymbol: string;
  ownership: InventoryOwnership;
  physicalQuantity: string;
  reservedQuantity: string;
  transitQuantity: string;
  version: number;
  updatedAt: Date;
};

type VariantMetaRow = {
  variantId: string;
  combinationKey: string;
  productId: string;
  productCode: string;
  productName: string;
  productType: ProductType;
  inventoryControl: InventoryControl;
  supplyPreference: SupplyPreference;
  baseUnitId: string;
  baseUnitCode: string;
  baseUnitSymbol: string;
  sku: string | null;
};

export function isInventoryControlled(
  type: ProductType,
  control: InventoryControl,
): boolean {
  return type !== ProductType.SERVICE && control !== InventoryControl.NONE;
}

export function computeAvailableQuantity(
  warehouseType: WarehouseType,
  warehouseIsTransit: boolean,
  physicalQuantity: string,
  reservedQuantity: string,
): string {
  if (warehouseType !== WarehouseType.PHYSICAL || warehouseIsTransit) {
    return '0';
  }
  const available =
    parseScaledDecimal(physicalQuantity, 'existencia física') -
    parseScaledDecimal(reservedQuantity, 'existencia reservada');
  return formatScaledDecimal(available < 0n ? 0n : available);
}

@Injectable()
export class InventoryBalancesService {
  constructor(
    private readonly database: DataSource,
    private readonly authorization: TenantAuthorizationService,
    private readonly locations: WarehouseLocationsService,
  ) {}

  async list(
    userId: string,
    tenantId: string | undefined,
    query: InventoryBalanceListQueryDto,
  ): Promise<InventoryBalancePageDto> {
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

      const qb = manager
        .createQueryBuilder(InventoryBalance, 'b')
        .innerJoin(
          Warehouse,
          'w',
          'w.id = b."warehouseId" AND w."tenantId" = b."tenantId"',
        )
        .innerJoin(
          WarehouseLocation,
          'l',
          'l.id = b."locationId" AND l."tenantId" = b."tenantId" AND l."warehouseId" = b."warehouseId"',
        )
        .innerJoin(
          ProductVariant,
          'v',
          'v.id = b."variantId" AND v."tenantId" = b."tenantId"',
        )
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
        .where('b."tenantId" = :tenantId', { tenantId: tenant.id });

      if (query.warehouseId) {
        qb.andWhere('b."warehouseId" = :warehouseId', {
          warehouseId: query.warehouseId,
        });
      }

      if (query.locationId) {
        qb.andWhere('b."locationId" = :locationId', {
          locationId: query.locationId,
        });
      }

      if (query.variantId) {
        qb.andWhere('b."variantId" = :variantId', {
          variantId: query.variantId,
        });
      }

      if (query.onlyNonZero) {
        qb.andWhere(
          '(b."physicalQuantity" > 0 OR b."reservedQuantity" > 0 OR b."transitQuantity" > 0)',
        );
      }

      if (query.search) {
        qb.andWhere(
          '(p.code ILIKE :search OR p.name ILIKE :search OR sku.value ILIKE :search OR w.code ILIKE :search OR w.name ILIKE :search OR l.code ILIKE :search OR l.name ILIKE :search)',
          { search: `%${query.search}%` },
        );
      }

      const total = await qb.getCount();

      const sortDir = sort.startsWith('-') ? 'DESC' : 'ASC';
      if (sort.endsWith('physical')) {
        qb.orderBy('b."physicalQuantity"', sortDir)
          .addOrderBy('p.name', 'ASC')
          .addOrderBy('b.id', 'ASC');
      } else {
        qb.orderBy('p.name', sortDir)
          .addOrderBy('w.code', 'ASC')
          .addOrderBy('l.code', 'ASC')
          .addOrderBy('b.id', 'ASC');
      }

      const rows = await qb
        .select([
          'b.id AS "id"',
          'b."tenantId" AS "tenantId"',
          'b."warehouseId" AS "warehouseId"',
          'w.code AS "warehouseCode"',
          'w.name AS "warehouseName"',
          'w.type AS "warehouseType"',
          'w."isTransit" AS "warehouseIsTransit"',
          'b."locationId" AS "locationId"',
          'l.code AS "locationCode"',
          'l.name AS "locationName"',
          'l."isDefault" AS "locationIsDefault"',
          'p.id AS "productId"',
          'p.code AS "productCode"',
          'p.name AS "productName"',
          'p.type AS "productType"',
          'p."inventoryControl" AS "inventoryControl"',
          'p."supplyPreference" AS "supplyPreference"',
          'v.id AS "variantId"',
          'v."combinationKey" AS "combinationKey"',
          'sku.value AS "sku"',
          'u.id AS "baseUnitId"',
          'u.code AS "baseUnitCode"',
          'u.symbol AS "baseUnitSymbol"',
          'b.ownership AS "ownership"',
          'b."physicalQuantity" AS "physicalQuantity"',
          'b."reservedQuantity" AS "reservedQuantity"',
          'b."transitQuantity" AS "transitQuantity"',
          'b.version AS "version"',
          'b."updatedAt" AS "updatedAt"',
        ])
        .offset((page - 1) * pageSize)
        .limit(pageSize)
        .getRawMany<BalanceJoinedRow>();

      const variantLabels = await loadProductVariantLabels(
        manager,
        tenant.id,
        Array.from(new Set(rows.map((r) => r.variantId))),
      );

      const statsRow = await manager
        .createQueryBuilder(InventoryBalance, 'b')
        .select('COUNT(*)::int', 'totalRows')
        .addSelect(
          'COUNT(*) FILTER (WHERE b."physicalQuantity" > 0)::int',
          'positivePhysical',
        )
        .addSelect(
          'COUNT(*) FILTER (WHERE b."reservedQuantity" > 0)::int',
          'withReserved',
        )
        .addSelect(
          'COUNT(*) FILTER (WHERE b."transitQuantity" > 0)::int',
          'withTransit',
        )
        .where('b."tenantId" = :tenantId', { tenantId: tenant.id })
        .getRawOne<InventoryBalanceStatsDto>();

      return {
        items: rows.map((row) =>
          this.mapRow(
            row,
            variantLabels.get(row.variantId) ?? 'Variante predeterminada',
          ),
        ),
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
        stats: statsRow ?? {
          totalRows: 0,
          positivePhysical: 0,
          withReserved: 0,
          withTransit: 0,
        },
      };
    });
  }

  /**
   * Consulta puntual de una identidad de existencia.
   * Si el artículo es controlado y no tiene fila, retorna cantidades en 0 (exists = false).
   * Si es servicio o sin control de inventario, rechaza la solicitud.
   */
  async getByIdentity(
    userId: string,
    tenantId: string | undefined,
    query: InventoryBalanceIdentityQueryDto,
  ): Promise<InventoryBalanceResponseDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_VIEW,
      );

      const warehouse = await manager.findOne(Warehouse, {
        where: { id: query.warehouseId, tenantId: tenant.id },
      });
      if (!warehouse) {
        throw new NotFoundException('Almacén no encontrado.');
      }

      const location = await this.locations.resolveLocationOrDefault(
        manager,
        tenant.id,
        warehouse.id,
        query.locationId,
      );

      const variantMeta = await this.loadControlledVariantMeta(
        manager,
        tenant.id,
        query.variantId,
      );

      const balance = await manager.findOne(InventoryBalance, {
        where: {
          tenantId: tenant.id,
          warehouseId: warehouse.id,
          locationId: location.id,
          variantId: variantMeta.variantId,
        },
      });

      const labels = await loadProductVariantLabels(manager, tenant.id, [
        variantMeta.variantId,
      ]);
      const variantLabel =
        labels.get(variantMeta.variantId) ?? 'Variante predeterminada';

      const physical = normalizeDecimalString(balance?.physicalQuantity ?? '0');
      const reserved = normalizeDecimalString(balance?.reservedQuantity ?? '0');
      const transit = normalizeDecimalString(balance?.transitQuantity ?? '0');

      return {
        id: balance?.id ?? null,
        exists: Boolean(balance),
        tenantId: tenant.id,
        warehouseId: warehouse.id,
        warehouseCode: warehouse.code,
        warehouseName: warehouse.name,
        warehouseType: warehouse.type,
        warehouseIsTransit: warehouse.isTransit,
        locationId: location.id,
        locationCode: location.code,
        locationName: location.name,
        locationIsDefault: location.isDefault,
        productId: variantMeta.productId,
        productCode: variantMeta.productCode,
        productName: variantMeta.productName,
        productType: variantMeta.productType,
        inventoryControl: variantMeta.inventoryControl,
        supplyPreference: variantMeta.supplyPreference,
        variantId: variantMeta.variantId,
        isDefaultVariant: variantMeta.combinationKey === '',
        variantLabel,
        sku: variantMeta.sku ?? null,
        baseUnitId: variantMeta.baseUnitId,
        baseUnitCode: variantMeta.baseUnitCode,
        baseUnitSymbol: variantMeta.baseUnitSymbol,
        ownership: balance?.ownership ?? InventoryOwnership.OWNED,
        physicalQuantity: physical,
        reservedQuantity: reserved,
        availableQuantity: computeAvailableQuantity(
          warehouse.type,
          warehouse.isTransit,
          physical,
          reserved,
        ),
        transitQuantity: transit,
        version: balance?.version ?? 0,
        updatedAt: balance?.updatedAt ?? null,
      };
    });
  }

  /**
   * Contrato interno transaccional para el motor de inventario (Ola 3+).
   * Nunca se expone como endpoint CRUD directo.
   */
  async applyDelta(
    manager: EntityManager,
    input: ApplyInventoryBalanceDeltaInput,
  ): Promise<AppliedInventoryBalanceResult> {
    const physicalDelta = parseScaledDecimal(
      input.physicalDelta ?? '0',
      'variación física',
    );
    const reservedDelta = parseScaledDecimal(
      input.reservedDelta ?? '0',
      'variación reservada',
    );
    const transitDelta = parseScaledDecimal(
      input.transitDelta ?? '0',
      'variación en tránsito',
    );

    const warehouse = await manager.findOne(Warehouse, {
      where: { id: input.warehouseId, tenantId: input.tenantId },
    });
    if (!warehouse || !warehouse.isActive) {
      throw new BadRequestException(
        'El almacén no pertenece a la empresa activa o está inactivo.',
      );
    }

    const location = await manager.findOne(WarehouseLocation, {
      where: {
        id: input.locationId,
        tenantId: input.tenantId,
        warehouseId: warehouse.id,
      },
    });
    if (!location || !location.isActive) {
      throw new BadRequestException(
        'La ubicación no pertenece al almacén activo o está inactiva.',
      );
    }

    await this.loadControlledVariantMeta(
      manager,
      input.tenantId,
      input.variantId,
    );

    if (
      reservedDelta > 0n &&
      (warehouse.type !== WarehouseType.PHYSICAL || warehouse.isTransit)
    ) {
      throw new BadRequestException(
        'No se puede reservar inventario en un almacén virtual o de tránsito.',
      );
    }

    // Creación idempotente de fila seguida de bloqueo pesimista FOR UPDATE
    await manager.query(
      `INSERT INTO "inventory_balances"
        ("tenantId", "warehouseId", "locationId", "variantId", "ownership", "physicalQuantity", "reservedQuantity", "transitQuantity", "version")
       VALUES ($1, $2, $3, $4, $5, 0, 0, 0, 1)
       ON CONFLICT ("tenantId", "warehouseId", "locationId", "variantId") DO NOTHING`,
      [
        input.tenantId,
        warehouse.id,
        location.id,
        input.variantId,
        InventoryOwnership.OWNED,
      ],
    );

    const locked = await manager
      .createQueryBuilder(InventoryBalance, 'b')
      .setLock('pessimistic_write')
      .where(
        'b."tenantId" = :tenantId AND b."warehouseId" = :warehouseId AND b."locationId" = :locationId AND b."variantId" = :variantId',
        {
          tenantId: input.tenantId,
          warehouseId: warehouse.id,
          locationId: location.id,
          variantId: input.variantId,
        },
      )
      .getOneOrFail();

    const nextPhysical =
      parseScaledDecimal(locked.physicalQuantity) + physicalDelta;
    const nextReserved =
      parseScaledDecimal(locked.reservedQuantity) + reservedDelta;
    const nextTransit =
      parseScaledDecimal(locked.transitQuantity) + transitDelta;

    if (nextPhysical < 0n) {
      throw new ConflictException(
        'Inventario insuficiente: no se permite saldo físico negativo.',
      );
    }
    if (nextReserved < 0n) {
      throw new ConflictException(
        'La cantidad reservada no puede ser negativa.',
      );
    }
    if (nextReserved > nextPhysical) {
      throw new ConflictException(
        'La cantidad reservada no puede superar la existencia física.',
      );
    }
    if (nextTransit < 0n) {
      throw new ConflictException(
        'La cantidad en tránsito no puede ser negativa.',
      );
    }

    locked.physicalQuantity = formatScaledDecimal(nextPhysical);
    locked.reservedQuantity = formatScaledDecimal(nextReserved);
    locked.transitQuantity = formatScaledDecimal(nextTransit);
    locked.version += 1;

    const saved = await manager.save(InventoryBalance, locked);

    return {
      id: saved.id,
      tenantId: saved.tenantId,
      warehouseId: saved.warehouseId,
      locationId: saved.locationId,
      variantId: saved.variantId,
      physicalQuantity: saved.physicalQuantity,
      reservedQuantity: saved.reservedQuantity,
      availableQuantity: computeAvailableQuantity(
        warehouse.type,
        warehouse.isTransit,
        saved.physicalQuantity,
        saved.reservedQuantity,
      ),
      transitQuantity: saved.transitQuantity,
      version: saved.version,
    };
  }

  private async loadControlledVariantMeta(
    manager: EntityManager,
    tenantId: string,
    variantId: string,
  ): Promise<VariantMetaRow> {
    const row = await manager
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
        'v."combinationKey" AS "combinationKey"',
        'p.id AS "productId"',
        'p.code AS "productCode"',
        'p.name AS "productName"',
        'p.type AS "productType"',
        'p."inventoryControl" AS "inventoryControl"',
        'p."supplyPreference" AS "supplyPreference"',
        'u.id AS "baseUnitId"',
        'u.code AS "baseUnitCode"',
        'u.symbol AS "baseUnitSymbol"',
        'sku.value AS "sku"',
      ])
      .where('v."tenantId" = :tenantId AND v.id = :variantId', {
        tenantId,
        variantId,
      })
      .getRawOne<VariantMetaRow>();

    if (!row) {
      throw new NotFoundException(
        'Variante de producto no encontrada en la empresa activa.',
      );
    }

    if (!isInventoryControlled(row.productType, row.inventoryControl)) {
      throw new BadRequestException(
        'Este artículo no genera existencias por ser servicio o no tener control de inventario.',
      );
    }

    return row;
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

  private mapRow(
    row: BalanceJoinedRow,
    variantLabel: string,
  ): InventoryBalanceResponseDto {
    const physical = normalizeDecimalString(row.physicalQuantity);
    const reserved = normalizeDecimalString(row.reservedQuantity);
    const transit = normalizeDecimalString(row.transitQuantity);

    return {
      id: row.id,
      exists: true,
      tenantId: row.tenantId,
      warehouseId: row.warehouseId,
      warehouseCode: row.warehouseCode,
      warehouseName: row.warehouseName,
      warehouseType: row.warehouseType,
      warehouseIsTransit: Boolean(row.warehouseIsTransit),
      locationId: row.locationId,
      locationCode: row.locationCode,
      locationName: row.locationName,
      locationIsDefault: Boolean(row.locationIsDefault),
      productId: row.productId,
      productCode: row.productCode,
      productName: row.productName,
      productType: row.productType,
      inventoryControl: row.inventoryControl,
      supplyPreference: row.supplyPreference,
      variantId: row.variantId,
      isDefaultVariant: row.combinationKey === '',
      variantLabel,
      sku: row.sku ?? null,
      baseUnitId: row.baseUnitId,
      baseUnitCode: row.baseUnitCode,
      baseUnitSymbol: row.baseUnitSymbol,
      ownership: row.ownership,
      physicalQuantity: physical,
      reservedQuantity: reserved,
      availableQuantity: computeAvailableQuantity(
        row.warehouseType,
        Boolean(row.warehouseIsTransit),
        physical,
        reserved,
      ),
      transitQuantity: transit,
      version: Number(row.version),
      updatedAt: row.updatedAt,
    };
  }
}

export class InventoryBalancesWarehouseBlocker implements WarehouseDeactivationCheck {
  async inspect(
    manager: EntityManager,
    tenant: Tenant,
    warehouseIds: readonly string[],
  ): Promise<ReadonlyMap<string, string>> {
    if (!warehouseIds.length) return new Map();
    const rows = await manager
      .createQueryBuilder(InventoryBalance, 'b')
      .select('DISTINCT b."warehouseId"', 'warehouseId')
      .where('b."tenantId" = :tenantId', { tenantId: tenant.id })
      .andWhere('b."warehouseId" IN (:...warehouseIds)', { warehouseIds })
      .andWhere(
        '(b."physicalQuantity" > 0 OR b."reservedQuantity" > 0 OR b."transitQuantity" > 0)',
      )
      .getRawMany<{ warehouseId: string }>();

    return new Map(
      rows.map(({ warehouseId }) => [
        warehouseId,
        'No se puede desactivar el almacén porque tiene existencias, reservas o mercancía en tránsito.',
      ]),
    );
  }
}

export class InventoryBalancesLocationBlocker implements WarehouseLocationDeactivationCheck {
  async inspect(
    manager: EntityManager,
    tenant: Tenant,
    locationIds: readonly string[],
  ): Promise<ReadonlyMap<string, string>> {
    if (!locationIds.length) return new Map();
    const rows = await manager
      .createQueryBuilder(InventoryBalance, 'b')
      .select('DISTINCT b."locationId"', 'locationId')
      .where('b."tenantId" = :tenantId', { tenantId: tenant.id })
      .andWhere('b."locationId" IN (:...locationIds)', { locationIds })
      .andWhere(
        '(b."physicalQuantity" > 0 OR b."reservedQuantity" > 0 OR b."transitQuantity" > 0)',
      )
      .getRawMany<{ locationId: string }>();

    return new Map(
      rows.map(({ locationId }) => [
        locationId,
        'No se puede desactivar la ubicación porque tiene existencias, reservas o mercancía en tránsito.',
      ]),
    );
  }
}
