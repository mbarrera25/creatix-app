import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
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
  InventoryBalance,
  InventoryOwnership,
} from './inventory-balance.entity';
import { isInventoryControlled } from './inventory-balances.service';
import {
  formatScaledDecimal,
  isIntegerDecimal,
  isZeroDecimal,
  multiplyDecimalsExact,
  negateDecimal,
  normalizeDecimalString,
  parseScaledDecimal,
} from './inventory-decimal';
import {
  INVENTORY_MOVEMENT_HOOKS,
  InventoryMovementHook,
} from './inventory-movement-hooks';
import {
  CreateInventoryMovementDto,
  InventoryMovementDetailDto,
  InventoryMovementLineInputDto,
  InventoryMovementLineResponseDto,
  InventoryMovementListQueryDto,
  InventoryMovementPageDto,
  InventoryMovementStatsDto,
  InventoryMovementSummaryDto,
  InventoryVariantOptionDto,
  ReverseInventoryMovementDto,
  UpdateInventoryMovementDto,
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
import { WarehouseLocation } from './warehouse-location.entity';
import { WarehouseLocationsService } from './warehouse-locations.service';
import { Warehouse, WarehouseType } from './warehouse.entity';

export interface SystemMovementLineSpec {
  warehouseId?: string;
  locationId?: string | null;
  variantId: string;
  direction: InventoryMovementDirection;
  quantity: string;
  unitId?: string | null;
  unitEquivalenceId?: string | null;
  reservedDelta?: string;
  transitDelta?: string;
  notes?: string | null;
}

export interface PostSystemMovementInput {
  tenant: Tenant;
  userId: string;
  type: InventoryMovementType;
  sourceType: InventoryMovementSource;
  sourceId?: string | null;
  warehouseId: string;
  locationId?: string | null;
  reference?: string | null;
  reason: string;
  precision?: InventoryMovementPrecision;
  adjustmentMode?: InventoryAdjustmentMode | null;
  consumptionOrigin?: string | null;
  idempotencyKey?: string | null;
  allowVirtualWarehouse?: boolean;
  lines: SystemMovementLineSpec[];
}

interface ResolvedLineDraft {
  warehouseId: string;
  locationId: string;
  productId: string;
  variantId: string;
  direction: InventoryMovementDirection;
  quantity: string;
  unitId: string;
  unitEquivalenceId: string | null;
  factor: string;
  baseQuantity: string;
  reservedDelta: string;
  transitDelta: string;
  notes: string | null;
}

type MovementHeaderRow = {
  id: string;
  tenantId: string;
  number: string;
  type: InventoryMovementType;
  status: InventoryMovementStatus;
  sourceType: InventoryMovementSource;
  sourceId: string | null;
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  locationId: string;
  locationCode: string;
  locationName: string;
  reference: string | null;
  reason: string;
  precision: InventoryMovementPrecision;
  adjustmentMode: InventoryAdjustmentMode | null;
  consumptionOrigin: string | null;
  reversalOfId: string | null;
  reversalOfNumber: string | null;
  reversedById: string | null;
  reversedByNumber: string | null;
  lineCount: number;
  totalBaseQuantity: string;
  firstProductName: string | null;
  firstSku: string | null;
  firstProductCode: string | null;
  createdById: string;
  createdByName: string;
  confirmedById: string | null;
  confirmedByName: string | null;
  confirmedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

type MovementLineRow = {
  id: string;
  lineNumber: number;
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
  unitId: string;
  unitCode: string;
  unitSymbol: string;
  unitEquivalenceId: string | null;
  factor: string;
  baseQuantity: string;
  baseUnitId: string;
  baseUnitCode: string;
  baseUnitSymbol: string;
  reservedDelta: string;
  transitDelta: string;
  physicalBefore: string | null;
  physicalAfter: string | null;
  notes: string | null;
};

type VariantUnitRow = {
  variantId: string;
  productId: string;
  productType: ProductType;
  inventoryControl: InventoryControl;
  baseUnitId: string;
};

const PREFIX_BY_TYPE: Record<InventoryMovementType, string> = {
  [InventoryMovementType.ENTRY]: 'MOV',
  [InventoryMovementType.EXIT]: 'MOV',
  [InventoryMovementType.REVERSAL]: 'REV',
  [InventoryMovementType.OPENING]: 'INI',
  [InventoryMovementType.ADJUSTMENT]: 'AJU',
  [InventoryMovementType.TRANSFER_OUT]: 'TRS',
  [InventoryMovementType.TRANSFER_IN]: 'TRE',
  [InventoryMovementType.COUNT]: 'CNT',
  [InventoryMovementType.CONSUMPTION]: 'CON',
};

@Injectable()
export class InventoryMovementsService {
  constructor(
    private readonly database: DataSource,
    private readonly authorization: TenantAuthorizationService,
    private readonly audit: AuditService,
    private readonly locations: WarehouseLocationsService,
    @Optional()
    @Inject(INVENTORY_MOVEMENT_HOOKS)
    private readonly hooks: readonly InventoryMovementHook[] = [],
  ) {}

  async list(
    userId: string,
    tenantId: string | undefined,
    query: InventoryMovementListQueryDto,
  ): Promise<InventoryMovementPageDto> {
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
          Warehouse,
          'w',
          'w.id = m."warehouseId" AND w."tenantId" = m."tenantId"',
        )
        .innerJoin(
          WarehouseLocation,
          'l',
          'l.id = m."locationId" AND l."tenantId" = m."tenantId" AND l."warehouseId" = m."warehouseId"',
        )
        .innerJoin(User, 'cu', 'cu.id = m."createdById"')
        .leftJoin(User, 'fu', 'fu.id = m."confirmedById"')
        .leftJoin(
          InventoryMovement,
          'orig',
          'orig.id = m."reversalOfId" AND orig."tenantId" = m."tenantId"',
        )
        .leftJoin(
          InventoryMovement,
          'rev',
          'rev."reversalOfId" = m.id AND rev."tenantId" = m."tenantId"',
        )
        .where('m."tenantId" = :tenantId', { tenantId: tenant.id });

      if (query.status) {
        qb.andWhere('m.status = :status', { status: query.status });
      }
      if (query.type) {
        qb.andWhere('m.type = :type', { type: query.type });
      }
      if (query.warehouseId) {
        qb.andWhere('m."warehouseId" = :warehouseId', {
          warehouseId: query.warehouseId,
        });
      }
      if (query.search) {
        qb.andWhere(
          `(m.number ILIKE :search OR COALESCE(m.reference, '') ILIKE :search OR m.reason ILIKE :search OR w.code ILIKE :search OR w.name ILIKE :search OR EXISTS (
            SELECT 1 FROM inventory_movement_lines ml
            JOIN products p ON p.id = ml."productId" AND p."tenantId" = ml."tenantId"
            LEFT JOIN product_variant_identifiers sku ON sku."tenantId" = ml."tenantId" AND sku."variantId" = ml."variantId" AND sku.kind = 'SKU' AND sku."retiredAt" IS NULL
            WHERE ml."movementId" = m.id AND ml."tenantId" = m."tenantId"
              AND (p.name ILIKE :search OR p.code ILIKE :search OR COALESCE(sku.value, '') ILIKE :search)
          ))`,
          { search: `%${query.search}%` },
        );
      }

      const total = await qb.getCount();

      const sortDir = sort.startsWith('-') ? 'DESC' : 'ASC';
      if (sort.endsWith('number')) {
        qb.orderBy('m.number', sortDir).addOrderBy('m.id', 'DESC');
      } else {
        qb.orderBy('m."createdAt"', sortDir).addOrderBy('m.id', sortDir);
      }

      const rows = await qb
        .select([
          'm.id AS "id"',
          'm."tenantId" AS "tenantId"',
          'm.number AS "number"',
          'm.type AS "type"',
          'm.status AS "status"',
          'm."sourceType" AS "sourceType"',
          'm."sourceId" AS "sourceId"',
          'm."warehouseId" AS "warehouseId"',
          'w.code AS "warehouseCode"',
          'w.name AS "warehouseName"',
          'm."locationId" AS "locationId"',
          'l.code AS "locationCode"',
          'l.name AS "locationName"',
          'm.reference AS "reference"',
          'm.reason AS "reason"',
          'm.precision AS "precision"',
          'm."adjustmentMode" AS "adjustmentMode"',
          'm."consumptionOrigin" AS "consumptionOrigin"',
          'm."reversalOfId" AS "reversalOfId"',
          'orig.number AS "reversalOfNumber"',
          'rev.id AS "reversedById"',
          'rev.number AS "reversedByNumber"',
          'm."createdById" AS "createdById"',
          `btrim(cu."firstName" || ' ' || COALESCE(cu."lastName", '')) AS "createdByName"`,
          'm."confirmedById" AS "confirmedById"',
          `CASE WHEN fu.id IS NULL THEN NULL ELSE btrim(fu."firstName" || ' ' || COALESCE(fu."lastName", '')) END AS "confirmedByName"`,
          'm."confirmedAt" AS "confirmedAt"',
          'm."createdAt" AS "createdAt"',
          'm."updatedAt" AS "updatedAt"',
          '(SELECT COUNT(*)::int FROM inventory_movement_lines ml WHERE ml."movementId" = m.id AND ml."tenantId" = m."tenantId") AS "lineCount"',
          'COALESCE((SELECT SUM(ml."baseQuantity") FROM inventory_movement_lines ml WHERE ml."movementId" = m.id AND ml."tenantId" = m."tenantId"), 0) AS "totalBaseQuantity"',
          `(SELECT p.name FROM inventory_movement_lines ml JOIN products p ON p.id = ml."productId" AND p."tenantId" = ml."tenantId" WHERE ml."movementId" = m.id AND ml."tenantId" = m."tenantId" ORDER BY ml."lineNumber" ASC LIMIT 1) AS "firstProductName"`,
          `(SELECT p.code FROM inventory_movement_lines ml JOIN products p ON p.id = ml."productId" AND p."tenantId" = ml."tenantId" WHERE ml."movementId" = m.id AND ml."tenantId" = m."tenantId" ORDER BY ml."lineNumber" ASC LIMIT 1) AS "firstProductCode"`,
          `(SELECT sku.value FROM inventory_movement_lines ml LEFT JOIN product_variant_identifiers sku ON sku."tenantId" = ml."tenantId" AND sku."variantId" = ml."variantId" AND sku.kind = 'SKU' AND sku."retiredAt" IS NULL WHERE ml."movementId" = m.id AND ml."tenantId" = m."tenantId" ORDER BY ml."lineNumber" ASC LIMIT 1) AS "firstSku"`,
        ])
        .offset((page - 1) * pageSize)
        .limit(pageSize)
        .getRawMany<MovementHeaderRow>();

      const statsRow = await manager
        .createQueryBuilder(InventoryMovement, 'm')
        .select('COUNT(*)::int', 'total')
        .addSelect(
          'COUNT(*) FILTER (WHERE m.status = :confirmed)::int',
          'confirmed',
        )
        .addSelect('COUNT(*) FILTER (WHERE m.status = :draft)::int', 'drafts')
        .addSelect(
          'COUNT(*) FILTER (WHERE m.type = :reversal)::int',
          'reversals',
        )
        .where('m."tenantId" = :tenantId', {
          tenantId: tenant.id,
          confirmed: InventoryMovementStatus.CONFIRMED,
          draft: InventoryMovementStatus.DRAFT,
          reversal: InventoryMovementType.REVERSAL,
        })
        .getRawOne<InventoryMovementStatsDto>();

      return {
        items: rows.map((row) => this.mapSummary(row)),
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
        stats: statsRow ?? { total: 0, confirmed: 0, drafts: 0, reversals: 0 },
      };
    });
  }

  async find(
    userId: string,
    tenantId: string | undefined,
    id: string,
  ): Promise<InventoryMovementDetailDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_VIEW,
      );
      return this.loadDetail(manager, tenant.id, id);
    });
  }

  async listControlledVariants(
    userId: string,
    tenantId: string | undefined,
    search?: string,
  ): Promise<InventoryVariantOptionDto[]> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_VIEW,
      );

      const qb = manager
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
        .where('v."tenantId" = :tenantId', { tenantId: tenant.id })
        .andWhere('v."isActive" = true AND p."isActive" = true')
        .andWhere('p.type <> :serviceType AND p."inventoryControl" <> :none', {
          serviceType: ProductType.SERVICE,
          none: InventoryControl.NONE,
        });

      if (search?.trim()) {
        qb.andWhere(
          "(p.name ILIKE :search OR p.code ILIKE :search OR COALESCE(sku.value, '') ILIKE :search)",
          { search: `%${search.trim()}%` },
        );
      }

      const rawVariants = await qb
        .select([
          'v.id AS "variantId"',
          'p.id AS "productId"',
          'p.code AS "productCode"',
          'p.name AS "productName"',
          'sku.value AS "sku"',
          'p."inventoryControl" AS "inventoryControl"',
          'u.id AS "baseUnitId"',
          'u.code AS "baseUnitCode"',
          'u.symbol AS "baseUnitSymbol"',
          'u.name AS "baseUnitName"',
        ])
        .orderBy('p.name', 'ASC')
        .addOrderBy('v.id', 'ASC')
        .limit(100)
        .getRawMany<{
          variantId: string;
          productId: string;
          productCode: string;
          productName: string;
          sku: string | null;
          inventoryControl: InventoryControl;
          baseUnitId: string;
          baseUnitCode: string;
          baseUnitSymbol: string;
          baseUnitName: string;
        }>();

      if (!rawVariants.length) return [];

      const labels = await loadProductVariantLabels(
        manager,
        tenant.id,
        rawVariants.map((r) => r.variantId),
      );

      const productIds = Array.from(
        new Set(rawVariants.map((r) => r.productId)),
      );
      const eqRows = await manager
        .createQueryBuilder(ProductUnitEquivalence, 'eq')
        .innerJoin(UnitOfMeasure, 'u', 'u.id = eq."unitId"')
        .select([
          'eq.id AS "id"',
          'eq."productId" AS "productId"',
          'eq."unitId" AS "unitId"',
          'u.code AS "unitCode"',
          'u.symbol AS "unitSymbol"',
          'u.name AS "unitName"',
          'eq.factor AS "factor"',
          'eq."allowsFractional" AS "allowsFractional"',
          'eq.use AS "use"',
        ])
        .where(
          'eq."tenantId" = :tenantId AND eq."productId" IN (:...productIds) AND eq."isActive" = true',
          { tenantId: tenant.id, productIds },
        )
        .orderBy('u.name', 'ASC')
        .getRawMany<{
          id: string;
          productId: string;
          unitId: string;
          unitCode: string;
          unitSymbol: string;
          unitName: string;
          factor: string;
          allowsFractional: boolean;
          use: string;
        }>();

      const eqByProduct = new Map<string, typeof eqRows>();
      for (const eq of eqRows) {
        const list = eqByProduct.get(eq.productId) ?? [];
        list.push(eq);
        eqByProduct.set(eq.productId, list);
      }

      return rawVariants.map((row) => ({
        variantId: row.variantId,
        productId: row.productId,
        productCode: row.productCode,
        productName: row.productName,
        variantLabel: labels.get(row.variantId) ?? 'Variante predeterminada',
        sku: row.sku ?? null,
        inventoryControl: row.inventoryControl,
        baseUnitId: row.baseUnitId,
        baseUnitCode: row.baseUnitCode,
        baseUnitSymbol: row.baseUnitSymbol,
        baseUnitName: row.baseUnitName,
        equivalences: (eqByProduct.get(row.productId) ?? []).map((eq) => ({
          id: eq.id,
          unitId: eq.unitId,
          unitCode: eq.unitCode,
          unitSymbol: eq.unitSymbol,
          unitName: eq.unitName,
          factor: normalizeDecimalString(eq.factor),
          allowsFractional: Boolean(eq.allowsFractional),
          use: eq.use,
        })),
      }));
    });
  }

  async createDraft(
    userId: string,
    tenantId: string | undefined,
    dto: CreateInventoryMovementDto,
  ): Promise<InventoryMovementDetailDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_MANAGE,
      );

      const { warehouse, location } = await this.resolveHeaderDestination(
        manager,
        tenant.id,
        dto.warehouseId,
        dto.locationId,
        false,
      );

      const direction =
        dto.type === InventoryMovementType.EXIT
          ? InventoryMovementDirection.OUT
          : InventoryMovementDirection.IN;

      const resolvedLines = await this.resolveManualLines(
        manager,
        tenant.id,
        warehouse.id,
        location.id,
        direction,
        dto.lines,
        false,
      );

      const number = await this.nextDocumentNumber(
        manager,
        tenant.id,
        dto.type,
      );

      const header = await manager.save(
        InventoryMovement,
        manager.create(InventoryMovement, {
          tenantId: tenant.id,
          number,
          type: dto.type,
          status: InventoryMovementStatus.DRAFT,
          sourceType: InventoryMovementSource.MANUAL,
          sourceId: null,
          warehouseId: warehouse.id,
          locationId: location.id,
          reference: dto.reference ?? null,
          reason: dto.reason,
          reversalOfId: null,
          idempotencyKey: null,
          createdById: userId,
          confirmedById: null,
          confirmedAt: null,
        }),
      );

      await this.insertLines(manager, tenant.id, header.id, resolvedLines);

      await this.audit.log(
        tenant.id,
        userId,
        'INVENTORY_MOVEMENT_DRAFT_CREATED',
        'InventoryMovement',
        header.id,
        {
          number: header.number,
          type: header.type,
          warehouseId: header.warehouseId,
          lineCount: resolvedLines.length,
        },
        manager,
      );

      return this.loadDetail(manager, tenant.id, header.id);
    });
  }

  async updateDraft(
    userId: string,
    tenantId: string | undefined,
    id: string,
    dto: UpdateInventoryMovementDto,
  ): Promise<InventoryMovementDetailDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_MANAGE,
      );

      const header = await manager.findOne(InventoryMovement, {
        where: { id, tenantId: tenant.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!header) {
        throw new NotFoundException('Movimiento no encontrado.');
      }
      if (header.status !== InventoryMovementStatus.DRAFT) {
        throw new ConflictException(
          'Los movimientos confirmados son inmutables. Utiliza una reversión compensatoria.',
        );
      }
      if (header.sourceType !== InventoryMovementSource.MANUAL) {
        throw new ConflictException(
          'Solo los borradores manuales pueden editarse directamente.',
        );
      }

      const nextType = dto.type ?? header.type;
      const nextWarehouseId = dto.warehouseId ?? header.warehouseId;
      const nextLocationId =
        dto.locationId !== undefined
          ? dto.locationId
          : dto.warehouseId && dto.warehouseId !== header.warehouseId
            ? null
            : header.locationId;

      const { warehouse, location } = await this.resolveHeaderDestination(
        manager,
        tenant.id,
        nextWarehouseId,
        nextLocationId,
        false,
      );

      header.type = nextType;
      header.warehouseId = warehouse.id;
      header.locationId = location.id;
      if (dto.reference !== undefined) header.reference = dto.reference;
      if (dto.reason !== undefined) header.reason = dto.reason;

      await manager.save(InventoryMovement, header);

      if (dto.lines) {
        const direction =
          nextType === InventoryMovementType.EXIT
            ? InventoryMovementDirection.OUT
            : InventoryMovementDirection.IN;
        const resolvedLines = await this.resolveManualLines(
          manager,
          tenant.id,
          warehouse.id,
          location.id,
          direction,
          dto.lines,
          false,
        );
        await manager.delete(InventoryMovementLine, {
          tenantId: tenant.id,
          movementId: header.id,
        });
        await this.insertLines(manager, tenant.id, header.id, resolvedLines);
      } else if (dto.type) {
        const direction =
          nextType === InventoryMovementType.EXIT
            ? InventoryMovementDirection.OUT
            : InventoryMovementDirection.IN;
        await manager.update(
          InventoryMovementLine,
          { tenantId: tenant.id, movementId: header.id },
          { direction },
        );
      }

      await this.audit.log(
        tenant.id,
        userId,
        'INVENTORY_MOVEMENT_DRAFT_UPDATED',
        'InventoryMovement',
        header.id,
        { number: header.number, type: header.type },
        manager,
      );

      return this.loadDetail(manager, tenant.id, header.id);
    });
  }

  async deleteDraft(
    userId: string,
    tenantId: string | undefined,
    id: string,
  ): Promise<{ deleted: true }> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_MANAGE,
      );

      const header = await manager.findOne(InventoryMovement, {
        where: { id, tenantId: tenant.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!header) {
        throw new NotFoundException('Movimiento no encontrado.');
      }
      if (header.status !== InventoryMovementStatus.DRAFT) {
        throw new ConflictException(
          'Los movimientos confirmados son inmutables y no pueden eliminarse.',
        );
      }

      await manager.delete(InventoryMovement, {
        id: header.id,
        tenantId: tenant.id,
      });

      await this.audit.log(
        tenant.id,
        userId,
        'INVENTORY_MOVEMENT_DRAFT_DELETED',
        'InventoryMovement',
        header.id,
        { number: header.number },
        manager,
      );

      return { deleted: true };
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
        await this.acquireIdempotencyLock(manager, tenant.id, key);
        const existingByKey = await manager.findOne(InventoryMovement, {
          where: { tenantId: tenant.id, idempotencyKey: key },
        });
        if (existingByKey) {
          if (existingByKey.id === id) {
            return this.loadDetail(manager, tenant.id, existingByKey.id);
          }
          throw new ConflictException(
            'La clave de idempotencia ya fue utilizada por otro movimiento.',
          );
        }
      }

      const header = await manager.findOne(InventoryMovement, {
        where: { id, tenantId: tenant.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!header) {
        throw new NotFoundException('Movimiento no encontrado.');
      }

      if (header.status === InventoryMovementStatus.CONFIRMED) {
        if (key && header.idempotencyKey === key) {
          return this.loadDetail(manager, tenant.id, header.id);
        }
        throw new ConflictException('El movimiento ya fue confirmado.');
      }

      const lines = await manager.find(InventoryMovementLine, {
        where: { tenantId: tenant.id, movementId: header.id },
        order: { lineNumber: 'ASC' },
      });
      if (!lines.length) {
        throw new BadRequestException(
          'El movimiento debe tener al menos una línea para confirmarse.',
        );
      }

      await this.commitMovementInTransaction(
        manager,
        tenant,
        userId,
        header,
        lines,
        key,
        false,
      );

      return this.loadDetail(manager, tenant.id, header.id);
    });
  }

  async reverse(
    userId: string,
    tenantId: string | undefined,
    id: string,
    dto: ReverseInventoryMovementDto,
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
      if (key) {
        await this.acquireIdempotencyLock(manager, tenant.id, key);
        const existingByKey = await manager.findOne(InventoryMovement, {
          where: { tenantId: tenant.id, idempotencyKey: key },
        });
        if (existingByKey) {
          if (existingByKey.reversalOfId === id) {
            return this.loadDetail(manager, tenant.id, existingByKey.id);
          }
          throw new ConflictException(
            'La clave de idempotencia ya fue utilizada por otro movimiento.',
          );
        }
      }

      const original = await manager.findOne(InventoryMovement, {
        where: { id, tenantId: tenant.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!original) {
        throw new NotFoundException('Movimiento no encontrado.');
      }
      if (original.status !== InventoryMovementStatus.CONFIRMED) {
        throw new BadRequestException(
          'Solo los movimientos confirmados pueden revertirse.',
        );
      }
      if (original.type === InventoryMovementType.REVERSAL) {
        throw new ConflictException(
          'No se puede revertir un movimiento de reversión.',
        );
      }

      const existingReversal = await manager.findOne(InventoryMovement, {
        where: { tenantId: tenant.id, reversalOfId: original.id },
      });
      if (existingReversal) {
        if (key && existingReversal.idempotencyKey === key) {
          return this.loadDetail(manager, tenant.id, existingReversal.id);
        }
        throw new ConflictException(
          `El movimiento ${original.number} ya fue revertido por ${existingReversal.number}.`,
        );
      }

      const originalLines = await manager.find(InventoryMovementLine, {
        where: { tenantId: tenant.id, movementId: original.id },
        order: { lineNumber: 'ASC' },
      });

      const number = await this.nextDocumentNumber(
        manager,
        tenant.id,
        InventoryMovementType.REVERSAL,
      );

      const reversalHeader = await manager.save(
        InventoryMovement,
        manager.create(InventoryMovement, {
          tenantId: tenant.id,
          number,
          type: InventoryMovementType.REVERSAL,
          status: InventoryMovementStatus.DRAFT,
          sourceType: InventoryMovementSource.REVERSAL,
          sourceId: original.id,
          warehouseId: original.warehouseId,
          locationId: original.locationId,
          reference: original.number,
          reason: dto.reason,
          reversalOfId: original.id,
          idempotencyKey: null,
          createdById: userId,
          confirmedById: null,
          confirmedAt: null,
        }),
      );

      const reversalDrafts: ResolvedLineDraft[] = originalLines.map((line) => ({
        warehouseId: line.warehouseId,
        locationId: line.locationId,
        productId: line.productId,
        variantId: line.variantId,
        direction:
          line.direction === InventoryMovementDirection.IN
            ? InventoryMovementDirection.OUT
            : InventoryMovementDirection.IN,
        quantity: normalizeDecimalString(line.quantity),
        unitId: line.unitId,
        unitEquivalenceId: line.unitEquivalenceId,
        factor: normalizeDecimalString(line.factor),
        baseQuantity: normalizeDecimalString(line.baseQuantity),
        reservedDelta: negateDecimal(line.reservedDelta),
        transitDelta: negateDecimal(line.transitDelta),
        notes: line.notes,
      }));

      const savedLines = await this.insertLines(
        manager,
        tenant.id,
        reversalHeader.id,
        reversalDrafts,
      );

      const allowVirtual =
        original.type === InventoryMovementType.TRANSFER_OUT ||
        original.type === InventoryMovementType.TRANSFER_IN;

      await this.commitMovementInTransaction(
        manager,
        tenant,
        userId,
        reversalHeader,
        savedLines,
        key,
        allowVirtual,
      );

      await this.audit.log(
        tenant.id,
        userId,
        'INVENTORY_MOVEMENT_REVERSED',
        'InventoryMovement',
        original.id,
        {
          originalNumber: original.number,
          reversalId: reversalHeader.id,
          reversalNumber: reversalHeader.number,
          reason: dto.reason,
        },
        manager,
      );

      return this.loadDetail(manager, tenant.id, reversalHeader.id);
    });
  }

  /**
   * Contrato transaccional congelado para Ola 4 y Ola 5 (apertura, ajustes,
   * transferencias, consumos, reservas y conteos físicos).
   * Crea, valida, bloquea saldos en orden estable y confirma en la transacción del llamador.
   */
  async postSystemMovement(
    manager: EntityManager,
    input: PostSystemMovementInput,
  ): Promise<InventoryMovement> {
    if (!input.lines.length) {
      throw new BadRequestException(
        'El movimiento del sistema requiere al menos una línea.',
      );
    }

    const key = input.idempotencyKey?.trim() || null;
    if (key) {
      await this.acquireIdempotencyLock(manager, input.tenant.id, key);
      const existing = await manager.findOne(InventoryMovement, {
        where: { tenantId: input.tenant.id, idempotencyKey: key },
      });
      if (existing) {
        return existing;
      }
    }

    const allowVirtual = Boolean(input.allowVirtualWarehouse);
    const { warehouse, location } = await this.resolveHeaderDestination(
      manager,
      input.tenant.id,
      input.warehouseId,
      input.locationId,
      allowVirtual,
    );

    const resolvedLines: ResolvedLineDraft[] = [];
    for (const spec of input.lines) {
      const targetWhId = spec.warehouseId ?? warehouse.id;
      const dest =
        targetWhId === warehouse.id && !spec.locationId
          ? { warehouse, location }
          : await this.resolveHeaderDestination(
              manager,
              input.tenant.id,
              targetWhId,
              spec.locationId,
              allowVirtual,
            );

      const lineDraft = await this.resolveSingleLine(
        manager,
        input.tenant.id,
        dest.warehouse.id,
        dest.location.id,
        spec.direction,
        {
          variantId: spec.variantId,
          locationId: dest.location.id,
          quantity: spec.quantity,
          unitId: spec.unitId ?? null,
          unitEquivalenceId: spec.unitEquivalenceId ?? null,
          notes: spec.notes ?? null,
        },
        spec.reservedDelta ?? '0',
        spec.transitDelta ?? '0',
      );
      resolvedLines.push(lineDraft);
    }

    const number = await this.nextDocumentNumber(
      manager,
      input.tenant.id,
      input.type,
    );

    const header = await manager.save(
      InventoryMovement,
      manager.create(InventoryMovement, {
        tenantId: input.tenant.id,
        number,
        type: input.type,
        status: InventoryMovementStatus.DRAFT,
        sourceType: input.sourceType,
        sourceId: input.sourceId ?? null,
        warehouseId: warehouse.id,
        locationId: location.id,
        reference: input.reference ?? null,
        reason: input.reason,
        precision: input.precision ?? InventoryMovementPrecision.REAL,
        adjustmentMode: input.adjustmentMode ?? null,
        consumptionOrigin: input.consumptionOrigin ?? null,
        reversalOfId: null,
        idempotencyKey: null,
        createdById: input.userId,
        confirmedById: null,
        confirmedAt: null,
      }),
    );

    const savedLines = await this.insertLines(
      manager,
      input.tenant.id,
      header.id,
      resolvedLines,
    );

    await this.commitMovementInTransaction(
      manager,
      input.tenant,
      input.userId,
      header,
      savedLines,
      key,
      allowVirtual,
    );

    return header;
  }

  /**
   * Revierte un movimiento confirmado dentro de la transacción del llamador
   * (usado por reversión auditada de recepciones de compra, CREAT-60).
   */
  async reverseSystemMovementInTransaction(
    manager: EntityManager,
    tenant: Tenant,
    userId: string,
    movementId: string,
    reason: string,
    idempotencyKey?: string | null,
  ): Promise<InventoryMovement> {
    const key = idempotencyKey?.trim() || null;
    if (key) {
      await this.acquireIdempotencyLock(manager, tenant.id, key);
      const existingByKey = await manager.findOne(InventoryMovement, {
        where: { tenantId: tenant.id, idempotencyKey: key },
      });
      if (existingByKey) {
        return existingByKey;
      }
    }

    const original = await manager.findOne(InventoryMovement, {
      where: { id: movementId, tenantId: tenant.id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!original) {
      throw new NotFoundException('Movimiento de inventario no encontrado.');
    }
    if (original.status !== InventoryMovementStatus.CONFIRMED) {
      throw new BadRequestException(
        'Solo los movimientos confirmados pueden revertirse.',
      );
    }
    if (original.type === InventoryMovementType.REVERSAL) {
      throw new ConflictException(
        'No se puede revertir un movimiento de reversión.',
      );
    }

    const existingReversal = await manager.findOne(InventoryMovement, {
      where: { tenantId: tenant.id, reversalOfId: original.id },
    });
    if (existingReversal) {
      if (key && existingReversal.idempotencyKey === key) {
        return existingReversal;
      }
      throw new ConflictException(
        `El movimiento ${original.number} ya fue revertido por ${existingReversal.number}.`,
      );
    }

    const originalLines = await manager.find(InventoryMovementLine, {
      where: { tenantId: tenant.id, movementId: original.id },
      order: { lineNumber: 'ASC' },
    });

    const number = await this.nextDocumentNumber(
      manager,
      tenant.id,
      InventoryMovementType.REVERSAL,
    );

    const reversalHeader = await manager.save(
      InventoryMovement,
      manager.create(InventoryMovement, {
        tenantId: tenant.id,
        number,
        type: InventoryMovementType.REVERSAL,
        status: InventoryMovementStatus.DRAFT,
        sourceType: InventoryMovementSource.REVERSAL,
        sourceId: original.id,
        warehouseId: original.warehouseId,
        locationId: original.locationId,
        reference: original.number,
        reason,
        reversalOfId: original.id,
        idempotencyKey: null,
        createdById: userId,
        confirmedById: null,
        confirmedAt: null,
      }),
    );

    const reversalDrafts: ResolvedLineDraft[] = originalLines.map((line) => ({
      warehouseId: line.warehouseId,
      locationId: line.locationId,
      productId: line.productId,
      variantId: line.variantId,
      direction:
        line.direction === InventoryMovementDirection.IN
          ? InventoryMovementDirection.OUT
          : InventoryMovementDirection.IN,
      quantity: normalizeDecimalString(line.quantity),
      unitId: line.unitId,
      unitEquivalenceId: line.unitEquivalenceId,
      factor: normalizeDecimalString(line.factor),
      baseQuantity: normalizeDecimalString(line.baseQuantity),
      reservedDelta: negateDecimal(line.reservedDelta),
      transitDelta: negateDecimal(line.transitDelta),
      notes: line.notes,
    }));

    const savedLines = await this.insertLines(
      manager,
      tenant.id,
      reversalHeader.id,
      reversalDrafts,
    );

    await this.commitMovementInTransaction(
      manager,
      tenant,
      userId,
      reversalHeader,
      savedLines,
      key,
      false,
    );

    await this.audit.log(
      tenant.id,
      userId,
      'INVENTORY_MOVEMENT_REVERSED',
      'InventoryMovement',
      original.id,
      {
        originalNumber: original.number,
        reversalId: reversalHeader.id,
        reversalNumber: reversalHeader.number,
        reason,
      },
      manager,
    );

    return reversalHeader;
  }

  /**
   * Crea un borrador de movimiento del sistema (ej. apertura) sin confirmar ni afectar saldos.
   */
  async createSystemDraft(
    manager: EntityManager,
    input: Omit<PostSystemMovementInput, 'idempotencyKey'>,
  ): Promise<InventoryMovement> {
    if (!input.lines.length) {
      throw new BadRequestException(
        'El documento requiere al menos una línea.',
      );
    }
    const allowVirtual = Boolean(input.allowVirtualWarehouse);
    const { warehouse, location } = await this.resolveHeaderDestination(
      manager,
      input.tenant.id,
      input.warehouseId,
      input.locationId,
      allowVirtual,
    );

    const resolvedLines: ResolvedLineDraft[] = [];
    for (const spec of input.lines) {
      const targetWhId = spec.warehouseId ?? warehouse.id;
      const dest =
        targetWhId === warehouse.id && !spec.locationId
          ? { warehouse, location }
          : await this.resolveHeaderDestination(
              manager,
              input.tenant.id,
              targetWhId,
              spec.locationId,
              allowVirtual,
            );
      resolvedLines.push(
        await this.resolveSingleLine(
          manager,
          input.tenant.id,
          dest.warehouse.id,
          dest.location.id,
          spec.direction,
          {
            variantId: spec.variantId,
            locationId: dest.location.id,
            quantity: spec.quantity,
            unitId: spec.unitId ?? null,
            unitEquivalenceId: spec.unitEquivalenceId ?? null,
            notes: spec.notes ?? null,
          },
          spec.reservedDelta ?? '0',
          spec.transitDelta ?? '0',
        ),
      );
    }

    const number = await this.nextDocumentNumber(
      manager,
      input.tenant.id,
      input.type,
    );

    const header = await manager.save(
      InventoryMovement,
      manager.create(InventoryMovement, {
        tenantId: input.tenant.id,
        number,
        type: input.type,
        status: InventoryMovementStatus.DRAFT,
        sourceType: input.sourceType,
        sourceId: input.sourceId ?? null,
        warehouseId: warehouse.id,
        locationId: location.id,
        reference: input.reference ?? null,
        reason: input.reason,
        precision: input.precision ?? InventoryMovementPrecision.REAL,
        adjustmentMode: input.adjustmentMode ?? null,
        consumptionOrigin: input.consumptionOrigin ?? null,
        reversalOfId: null,
        idempotencyKey: null,
        createdById: input.userId,
        confirmedById: null,
        confirmedAt: null,
      }),
    );

    await this.insertLines(manager, input.tenant.id, header.id, resolvedLines);
    return header;
  }

  /**
   * Confirma un borrador ya existente dentro de la transacción del llamador.
   */
  async confirmSystemDraft(
    manager: EntityManager,
    tenant: Tenant,
    userId: string,
    header: InventoryMovement,
    lines: InventoryMovementLine[],
    idempotencyKey: string | null,
    allowVirtualWarehouse = false,
  ): Promise<void> {
    await this.commitMovementInTransaction(
      manager,
      tenant,
      userId,
      header,
      lines,
      idempotencyKey,
      allowVirtualWarehouse,
    );
  }

  async loadDetailInTransaction(
    manager: EntityManager,
    tenantId: string,
    id: string,
  ): Promise<InventoryMovementDetailDto> {
    return this.loadDetail(manager, tenantId, id);
  }

  /**
   * Núcleo atómico de confirmación:
   * 1. Valida almacenes, ubicaciones y variantes controladas.
   * 2. Ordena las identidades (warehouseId, locationId, variantId) para prevenir deadlocks.
   * 3. Crea filas faltantes con ON CONFLICT DO NOTHING y las bloquea con FOR UPDATE.
   * 4. Aplica líneas con aritmética BigInt exacta, impidiendo físico negativo o salida de reservas ajenas.
   * 5. Actualiza saldos y physicalAfter mientras el documento sigue en DRAFT, luego pasa a CONFIRMED.
   */
  private async commitMovementInTransaction(
    manager: EntityManager,
    tenant: Tenant,
    userId: string,
    header: InventoryMovement,
    lines: InventoryMovementLine[],
    idempotencyKey: string | null,
    allowVirtualWarehouse: boolean,
  ): Promise<void> {
    const hookCtx = { manager, tenant, userId, movement: header, lines };
    for (const hook of this.hooks) {
      await hook.onBeforeConfirm?.(hookCtx);
    }

    const warehouseIds = Array.from(new Set(lines.map((l) => l.warehouseId)));
    const locationIds = Array.from(new Set(lines.map((l) => l.locationId)));
    const variantIds = Array.from(new Set(lines.map((l) => l.variantId)));

    const warehouses = await manager.find(Warehouse, {
      where: { tenantId: tenant.id, id: In(warehouseIds) },
    });
    const warehouseMap = new Map(warehouses.map((w) => [w.id, w]));
    for (const whId of warehouseIds) {
      const wh = warehouseMap.get(whId);
      if (!wh || !wh.isActive) {
        throw new BadRequestException(
          'Uno de los almacenes del movimiento no existe o está inactivo.',
        );
      }
      if (
        !allowVirtualWarehouse &&
        (wh.type !== WarehouseType.PHYSICAL || wh.isTransit)
      ) {
        throw new BadRequestException(
          'Los movimientos físicos requieren un almacén físico activo (no virtual ni de tránsito).',
        );
      }
    }

    const locations = await manager.find(WarehouseLocation, {
      where: { tenantId: tenant.id, id: In(locationIds) },
    });
    const locationMap = new Map(locations.map((l) => [l.id, l]));
    for (const line of lines) {
      const loc = locationMap.get(line.locationId);
      if (!loc || !loc.isActive || loc.warehouseId !== line.warehouseId) {
        throw new BadRequestException(
          'Una de las ubicaciones del movimiento está inactiva o no corresponde al almacén.',
        );
      }
    }

    const variantRows = await manager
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
      .where('v."tenantId" = :tenantId AND v.id IN (:...variantIds)', {
        tenantId: tenant.id,
        variantIds,
      })
      .getRawMany<VariantUnitRow>();

    const variantMap = new Map(variantRows.map((r) => [r.variantId, r]));
    for (const vId of variantIds) {
      const meta = variantMap.get(vId);
      if (!meta) {
        throw new NotFoundException(
          'Una variante del movimiento no existe en la empresa activa.',
        );
      }
      if (!isInventoryControlled(meta.productType, meta.inventoryControl)) {
        throw new BadRequestException(
          'No se puede confirmar un movimiento con servicios o artículos sin control de inventario.',
        );
      }
    }

    // Claves únicas ordenadas lexicográficamente -> orden determinista de bloqueo (anti-deadlock)
    const identityMap = new Map<
      string,
      { warehouseId: string; locationId: string; variantId: string }
    >();
    for (const line of lines) {
      const k = `${line.warehouseId}|${line.locationId}|${line.variantId}`;
      if (!identityMap.has(k)) {
        identityMap.set(k, {
          warehouseId: line.warehouseId,
          locationId: line.locationId,
          variantId: line.variantId,
        });
      }
    }
    const orderedKeys = Array.from(identityMap.keys()).sort();

    const lockedBalances = new Map<string, InventoryBalance>();
    const workingState = new Map<
      string,
      { physical: bigint; reserved: bigint; transit: bigint }
    >();

    for (const k of orderedKeys) {
      const idTuple = identityMap.get(k)!;
      await manager.query(
        `INSERT INTO "inventory_balances"
          ("tenantId", "warehouseId", "locationId", "variantId", "ownership", "physicalQuantity", "reservedQuantity", "transitQuantity", "version")
         VALUES ($1, $2, $3, $4, $5, 0, 0, 0, 1)
         ON CONFLICT ("tenantId", "warehouseId", "locationId", "variantId") DO NOTHING`,
        [
          tenant.id,
          idTuple.warehouseId,
          idTuple.locationId,
          idTuple.variantId,
          InventoryOwnership.OWNED,
        ],
      );

      const locked = await manager
        .createQueryBuilder(InventoryBalance, 'b')
        .setLock('pessimistic_write')
        .where(
          'b."tenantId" = :tenantId AND b."warehouseId" = :warehouseId AND b."locationId" = :locationId AND b."variantId" = :variantId',
          {
            tenantId: tenant.id,
            warehouseId: idTuple.warehouseId,
            locationId: idTuple.locationId,
            variantId: idTuple.variantId,
          },
        )
        .getOneOrFail();

      lockedBalances.set(k, locked);
      workingState.set(k, {
        physical: parseScaledDecimal(locked.physicalQuantity),
        reserved: parseScaledDecimal(locked.reservedQuantity),
        transit: parseScaledDecimal(locked.transitQuantity),
      });
    }

    // Aplicar cada línea en orden y validar invariantes sin floats
    for (const line of lines) {
      const k = `${line.warehouseId}|${line.locationId}|${line.variantId}`;
      const state = workingState.get(k)!;
      const wh = warehouseMap.get(line.warehouseId)!;

      const baseScaled = parseScaledDecimal(line.baseQuantity, 'cantidad base');
      const physicalDelta =
        line.direction === InventoryMovementDirection.IN
          ? baseScaled
          : -baseScaled;
      const reservedDelta = parseScaledDecimal(
        line.reservedDelta,
        'variación reservada',
      );
      const transitDelta = parseScaledDecimal(
        line.transitDelta,
        'variación en tránsito',
      );

      if (
        reservedDelta > 0n &&
        (wh.type !== WarehouseType.PHYSICAL || wh.isTransit)
      ) {
        throw new BadRequestException(
          'No se puede reservar inventario en un almacén virtual o de tránsito.',
        );
      }

      const nextPhysical = state.physical + physicalDelta;
      const nextReserved = state.reserved + reservedDelta;
      const nextTransit = state.transit + transitDelta;

      if (nextPhysical < 0n) {
        throw new ConflictException(
          `Inventario insuficiente en línea ${line.lineNumber}: no se permite saldo físico negativo.`,
        );
      }
      if (nextReserved < 0n) {
        throw new ConflictException(
          `Reserva inválida en línea ${line.lineNumber}: la cantidad reservada no puede ser negativa.`,
        );
      }
      if (nextReserved > nextPhysical) {
        throw new ConflictException(
          `Existencia disponible insuficiente en línea ${line.lineNumber}: existen unidades reservadas que no pueden salir.`,
        );
      }
      if (nextTransit < 0n) {
        throw new ConflictException(
          `Tránsito inválido en línea ${line.lineNumber}: la cantidad en tránsito no puede ser negativa.`,
        );
      }

      const physicalBefore = state.physical;
      state.physical = nextPhysical;
      state.reserved = nextReserved;
      state.transit = nextTransit;
      line.physicalBefore = formatScaledDecimal(physicalBefore);
      line.physicalAfter = formatScaledDecimal(nextPhysical);
    }

    // Persistir saldos actualizados
    for (const k of orderedKeys) {
      const balance = lockedBalances.get(k)!;
      const state = workingState.get(k)!;
      balance.physicalQuantity = formatScaledDecimal(state.physical);
      balance.reservedQuantity = formatScaledDecimal(state.reserved);
      balance.transitQuantity = formatScaledDecimal(state.transit);
      balance.version += 1;
      await manager.save(InventoryBalance, balance);
    }

    // Persistir physicalBefore y physicalAfter en líneas mientras la cabecera aún está en DRAFT
    for (const line of lines) {
      await manager.update(
        InventoryMovementLine,
        { id: line.id, tenantId: tenant.id },
        {
          physicalBefore: line.physicalBefore,
          physicalAfter: line.physicalAfter,
        },
      );
    }

    // Confirmar cabecera (a partir de aquí el trigger PostgreSQL bloquea mutaciones)
    header.status = InventoryMovementStatus.CONFIRMED;
    header.confirmedById = userId;
    header.confirmedAt = new Date();
    header.idempotencyKey = idempotencyKey;
    await manager.save(InventoryMovement, header);

    for (const hook of this.hooks) {
      await hook.onAfterConfirm?.(hookCtx);
    }

    await this.audit.log(
      tenant.id,
      userId,
      'INVENTORY_MOVEMENT_CONFIRMED',
      'InventoryMovement',
      header.id,
      {
        number: header.number,
        type: header.type,
        sourceType: header.sourceType,
        warehouseId: header.warehouseId,
        lineCount: lines.length,
        reversalOfId: header.reversalOfId,
      },
      manager,
    );
  }

  private async resolveManualLines(
    manager: EntityManager,
    tenantId: string,
    headerWarehouseId: string,
    headerLocationId: string,
    direction: InventoryMovementDirection,
    inputs: InventoryMovementLineInputDto[],
    allowVirtualWarehouse: boolean,
  ): Promise<ResolvedLineDraft[]> {
    const resolved: ResolvedLineDraft[] = [];
    for (const input of inputs) {
      const locId = input.locationId ?? headerLocationId;
      if (locId !== headerLocationId) {
        await this.resolveHeaderDestination(
          manager,
          tenantId,
          headerWarehouseId,
          locId,
          allowVirtualWarehouse,
        );
      }
      resolved.push(
        await this.resolveSingleLine(
          manager,
          tenantId,
          headerWarehouseId,
          locId,
          direction,
          input,
          '0',
          '0',
        ),
      );
    }
    return resolved;
  }

  private async resolveSingleLine(
    manager: EntityManager,
    tenantId: string,
    warehouseId: string,
    locationId: string,
    direction: InventoryMovementDirection,
    input: InventoryMovementLineInputDto,
    reservedDelta: string,
    transitDelta: string,
  ): Promise<ResolvedLineDraft> {
    const qtyScaled = parseScaledDecimal(input.quantity, 'cantidad');
    if (qtyScaled <= 0n) {
      throw new BadRequestException('La cantidad debe ser mayor que cero.');
    }
    const normalizedQty = formatScaledDecimal(qtyScaled);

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
        tenantId,
        variantId: input.variantId,
      })
      .getRawOne<VariantUnitRow>();

    if (!variantMeta) {
      throw new BadRequestException(
        'La variante seleccionada no pertenece a la empresa activa.',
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

    const requestedUnitId = input.unitId ?? variantMeta.baseUnitId;
    let unitId = variantMeta.baseUnitId;
    let unitEquivalenceId: string | null = null;
    let factor = '1';
    let baseQuantity = normalizedQty;

    if (input.unitEquivalenceId || requestedUnitId !== variantMeta.baseUnitId) {
      const eq = await manager.findOne(ProductUnitEquivalence, {
        where: input.unitEquivalenceId
          ? {
              id: input.unitEquivalenceId,
              tenantId,
              productId: variantMeta.productId,
              isActive: true,
            }
          : {
              tenantId,
              productId: variantMeta.productId,
              baseUnitId: variantMeta.baseUnitId,
              unitId: requestedUnitId,
              isActive: true,
            },
      });
      if (!eq) {
        throw new BadRequestException(
          'La unidad seleccionada no tiene una equivalencia activa configurada para este producto.',
        );
      }
      if (!eq.allowsFractional && !isIntegerDecimal(normalizedQty)) {
        throw new BadRequestException(
          'La unidad alternativa seleccionada no permite cantidades fraccionarias.',
        );
      }
      const computedBase = multiplyDecimalsExact(normalizedQty, eq.factor);
      if (!computedBase || isZeroDecimal(computedBase)) {
        throw new BadRequestException(
          'La conversión de cantidad excede la precisión decimal exacta de 12 decimales.',
        );
      }
      unitId = eq.unitId;
      unitEquivalenceId = eq.id;
      factor = normalizeDecimalString(eq.factor);
      baseQuantity = computedBase;
    }

    return {
      warehouseId,
      locationId,
      productId: variantMeta.productId,
      variantId: variantMeta.variantId,
      direction,
      quantity: normalizedQty,
      unitId,
      unitEquivalenceId,
      factor,
      baseQuantity,
      reservedDelta: normalizeDecimalString(reservedDelta),
      transitDelta: normalizeDecimalString(transitDelta),
      notes: input.notes ?? null,
    };
  }

  private async resolveHeaderDestination(
    manager: EntityManager,
    tenantId: string,
    warehouseId: string,
    locationId: string | null | undefined,
    allowVirtualWarehouse: boolean,
  ): Promise<{ warehouse: Warehouse; location: WarehouseLocation }> {
    const warehouse = await manager.findOne(Warehouse, {
      where: { id: warehouseId, tenantId, isActive: true },
    });
    if (!warehouse) {
      throw new BadRequestException(
        'El almacén seleccionado no pertenece a la empresa activa o está inactivo.',
      );
    }
    if (
      !allowVirtualWarehouse &&
      (warehouse.type !== WarehouseType.PHYSICAL || warehouse.isTransit)
    ) {
      throw new BadRequestException(
        'Selecciona un almacén físico activo (los almacenes virtuales o de tránsito no admiten movimientos manuales).',
      );
    }

    const location = await this.locations.resolveLocationOrDefault(
      manager,
      tenantId,
      warehouse.id,
      locationId,
    );
    if (!location.isActive) {
      throw new BadRequestException('La ubicación seleccionada está inactiva.');
    }
    return { warehouse, location };
  }

  private async insertLines(
    manager: EntityManager,
    tenantId: string,
    movementId: string,
    drafts: ResolvedLineDraft[],
  ): Promise<InventoryMovementLine[]> {
    const entities = drafts.map((draft, idx) =>
      manager.create(InventoryMovementLine, {
        tenantId,
        movementId,
        lineNumber: idx + 1,
        warehouseId: draft.warehouseId,
        locationId: draft.locationId,
        productId: draft.productId,
        variantId: draft.variantId,
        direction: draft.direction,
        quantity: draft.quantity,
        unitId: draft.unitId,
        unitEquivalenceId: draft.unitEquivalenceId,
        factor: draft.factor,
        baseQuantity: draft.baseQuantity,
        reservedDelta: draft.reservedDelta,
        transitDelta: draft.transitDelta,
        physicalBefore: null,
        physicalAfter: null,
        notes: draft.notes,
      }),
    );
    return manager.save(InventoryMovementLine, entities);
  }

  private async nextDocumentNumber(
    manager: EntityManager,
    tenantId: string,
    type: InventoryMovementType,
  ): Promise<string> {
    const prefix = PREFIX_BY_TYPE[type];
    const rows = await manager.query<{ lastValue: string }[]>(
      `INSERT INTO "inventory_document_sequences" ("tenantId", "documentType", "lastValue")
       VALUES ($1, $2, 1)
       ON CONFLICT ("tenantId", "documentType")
       DO UPDATE SET "lastValue" = "inventory_document_sequences"."lastValue" + 1
       RETURNING "lastValue"`,
      [tenantId, prefix],
    );
    const seq = Number(rows[0].lastValue);
    return `${prefix}-${String(seq).padStart(6, '0')}`;
  }

  private async acquireIdempotencyLock(
    manager: EntityManager,
    tenantId: string,
    key: string,
  ): Promise<void> {
    await manager.query(
      'SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))',
      [`inv-idem:${tenantId}`, key],
    );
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

  private async loadDetail(
    manager: EntityManager,
    tenantId: string,
    id: string,
  ): Promise<InventoryMovementDetailDto> {
    const row = await manager
      .createQueryBuilder(InventoryMovement, 'm')
      .innerJoin(
        Warehouse,
        'w',
        'w.id = m."warehouseId" AND w."tenantId" = m."tenantId"',
      )
      .innerJoin(
        WarehouseLocation,
        'l',
        'l.id = m."locationId" AND l."tenantId" = m."tenantId" AND l."warehouseId" = m."warehouseId"',
      )
      .innerJoin(User, 'cu', 'cu.id = m."createdById"')
      .leftJoin(User, 'fu', 'fu.id = m."confirmedById"')
      .leftJoin(
        InventoryMovement,
        'orig',
        'orig.id = m."reversalOfId" AND orig."tenantId" = m."tenantId"',
      )
      .leftJoin(
        InventoryMovement,
        'rev',
        'rev."reversalOfId" = m.id AND rev."tenantId" = m."tenantId"',
      )
      .select([
        'm.id AS "id"',
        'm."tenantId" AS "tenantId"',
        'm.number AS "number"',
        'm.type AS "type"',
        'm.status AS "status"',
        'm."sourceType" AS "sourceType"',
        'm."sourceId" AS "sourceId"',
        'm."warehouseId" AS "warehouseId"',
        'w.code AS "warehouseCode"',
        'w.name AS "warehouseName"',
        'm."locationId" AS "locationId"',
        'l.code AS "locationCode"',
        'l.name AS "locationName"',
        'm.reference AS "reference"',
        'm.reason AS "reason"',
        'm.precision AS "precision"',
        'm."adjustmentMode" AS "adjustmentMode"',
        'm."consumptionOrigin" AS "consumptionOrigin"',
        'm."reversalOfId" AS "reversalOfId"',
        'orig.number AS "reversalOfNumber"',
        'rev.id AS "reversedById"',
        'rev.number AS "reversedByNumber"',
        'm."createdById" AS "createdById"',
        `btrim(cu."firstName" || ' ' || COALESCE(cu."lastName", '')) AS "createdByName"`,
        'm."confirmedById" AS "confirmedById"',
        `CASE WHEN fu.id IS NULL THEN NULL ELSE btrim(fu."firstName" || ' ' || COALESCE(fu."lastName", '')) END AS "confirmedByName"`,
        'm."confirmedAt" AS "confirmedAt"',
        'm."createdAt" AS "createdAt"',
        'm."updatedAt" AS "updatedAt"',
        '(SELECT COUNT(*)::int FROM inventory_movement_lines ml WHERE ml."movementId" = m.id AND ml."tenantId" = m."tenantId") AS "lineCount"',
        'COALESCE((SELECT SUM(ml."baseQuantity") FROM inventory_movement_lines ml WHERE ml."movementId" = m.id AND ml."tenantId" = m."tenantId"), 0) AS "totalBaseQuantity"',
        `(SELECT p.name FROM inventory_movement_lines ml JOIN products p ON p.id = ml."productId" AND p."tenantId" = ml."tenantId" WHERE ml."movementId" = m.id AND ml."tenantId" = m."tenantId" ORDER BY ml."lineNumber" ASC LIMIT 1) AS "firstProductName"`,
        `(SELECT p.code FROM inventory_movement_lines ml JOIN products p ON p.id = ml."productId" AND p."tenantId" = ml."tenantId" WHERE ml."movementId" = m.id AND ml."tenantId" = m."tenantId" ORDER BY ml."lineNumber" ASC LIMIT 1) AS "firstProductCode"`,
        `(SELECT sku.value FROM inventory_movement_lines ml LEFT JOIN product_variant_identifiers sku ON sku."tenantId" = ml."tenantId" AND sku."variantId" = ml."variantId" AND sku.kind = 'SKU' AND sku."retiredAt" IS NULL WHERE ml."movementId" = m.id AND ml."tenantId" = m."tenantId" ORDER BY ml."lineNumber" ASC LIMIT 1) AS "firstSku"`,
      ])
      .where('m."tenantId" = :tenantId AND m.id = :id', { tenantId, id })
      .getRawOne<MovementHeaderRow>();

    if (!row) {
      throw new NotFoundException('Movimiento no encontrado.');
    }

    const lineRows = await manager
      .createQueryBuilder(InventoryMovementLine, 'ml')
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
      .leftJoin(
        ProductVariantIdentifier,
        'sku',
        'sku."tenantId" = ml."tenantId" AND sku."productId" = ml."productId" AND sku."variantId" = ml."variantId" AND sku.kind = :skuKind AND sku."retiredAt" IS NULL',
        { skuKind: ProductIdentifierKind.SKU },
      )
      .select([
        'ml.id AS "id"',
        'ml."lineNumber" AS "lineNumber"',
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
        'ml."unitId" AS "unitId"',
        'u.code AS "unitCode"',
        'u.symbol AS "unitSymbol"',
        'ml."unitEquivalenceId" AS "unitEquivalenceId"',
        'ml.factor AS "factor"',
        'ml."baseQuantity" AS "baseQuantity"',
        'bu.id AS "baseUnitId"',
        'bu.code AS "baseUnitCode"',
        'bu.symbol AS "baseUnitSymbol"',
        'ml."reservedDelta" AS "reservedDelta"',
        'ml."transitDelta" AS "transitDelta"',
        'ml."physicalBefore" AS "physicalBefore"',
        'ml."physicalAfter" AS "physicalAfter"',
        'ml.notes AS "notes"',
      ])
      .where('ml."tenantId" = :tenantId AND ml."movementId" = :id', {
        tenantId,
        id,
      })
      .orderBy('ml."lineNumber"', 'ASC')
      .getRawMany<MovementLineRow>();

    const labels = await loadProductVariantLabels(
      manager,
      tenantId,
      Array.from(new Set(lineRows.map((l) => l.variantId))),
    );

    const lines: InventoryMovementLineResponseDto[] = lineRows.map((l) => ({
      id: l.id,
      lineNumber: Number(l.lineNumber),
      warehouseId: l.warehouseId,
      warehouseCode: l.warehouseCode,
      warehouseName: l.warehouseName,
      locationId: l.locationId,
      locationCode: l.locationCode,
      locationName: l.locationName,
      productId: l.productId,
      productCode: l.productCode,
      productName: l.productName,
      variantId: l.variantId,
      variantLabel: labels.get(l.variantId) ?? 'Variante predeterminada',
      sku: l.sku ?? null,
      direction: l.direction,
      quantity: normalizeDecimalString(l.quantity),
      unitId: l.unitId,
      unitCode: l.unitCode,
      unitSymbol: l.unitSymbol,
      unitEquivalenceId: l.unitEquivalenceId ?? null,
      factor: normalizeDecimalString(l.factor),
      baseQuantity: normalizeDecimalString(l.baseQuantity),
      baseUnitId: l.baseUnitId,
      baseUnitCode: l.baseUnitCode,
      baseUnitSymbol: l.baseUnitSymbol,
      reservedDelta: normalizeDecimalString(l.reservedDelta),
      transitDelta: normalizeDecimalString(l.transitDelta),
      physicalBefore:
        l.physicalBefore !== null
          ? normalizeDecimalString(l.physicalBefore)
          : l.physicalAfter !== null
            ? formatScaledDecimal(
                parseScaledDecimal(l.physicalAfter) -
                  (l.direction === InventoryMovementDirection.IN
                    ? parseScaledDecimal(l.baseQuantity)
                    : -parseScaledDecimal(l.baseQuantity)),
              )
            : null,
      physicalAfter:
        l.physicalAfter !== null
          ? normalizeDecimalString(l.physicalAfter)
          : null,
      notes: l.notes ?? null,
    }));

    return {
      ...this.mapSummary(row),
      lines,
    };
  }

  private mapSummary(row: MovementHeaderRow): InventoryMovementSummaryDto {
    const firstVariantSummary = row.firstProductName
      ? `${row.firstSku || row.firstProductCode || ''} · ${row.firstProductName}`.replace(
          /^ · /,
          '',
        )
      : null;

    return {
      id: row.id,
      tenantId: row.tenantId,
      number: row.number,
      type: row.type,
      status: row.status,
      sourceType: row.sourceType,
      sourceId: row.sourceId ?? null,
      warehouseId: row.warehouseId,
      warehouseCode: row.warehouseCode,
      warehouseName: row.warehouseName,
      locationId: row.locationId,
      locationCode: row.locationCode,
      locationName: row.locationName,
      reference: row.reference ?? null,
      reason: row.reason,
      precision: row.precision ?? InventoryMovementPrecision.REAL,
      adjustmentMode: row.adjustmentMode ?? null,
      consumptionOrigin: row.consumptionOrigin ?? null,
      reversalOfId: row.reversalOfId ?? null,
      reversalOfNumber: row.reversalOfNumber ?? null,
      reversedById: row.reversedById ?? null,
      reversedByNumber: row.reversedByNumber ?? null,
      lineCount: Number(row.lineCount ?? 0),
      totalBaseQuantity: normalizeDecimalString(row.totalBaseQuantity),
      firstVariantSummary,
      createdById: row.createdById,
      createdByName: row.createdByName,
      confirmedById: row.confirmedById ?? null,
      confirmedByName: row.confirmedByName ?? null,
      confirmedAt: row.confirmedAt ?? null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
