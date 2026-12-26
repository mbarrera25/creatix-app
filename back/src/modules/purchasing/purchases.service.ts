import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import { Currency } from '../catalogs/currency.entity';
import {
  CaptureMethod,
  Provider,
} from '../catalogs/exchange-rates/exchange-rate.types';
import { ExchangeRatesService } from '../catalogs/exchange-rates/exchange-rates.service';
import { TenantCurrency } from '../catalogs/tenant-currency.entity';
import { UnitOfMeasure } from '../catalogs/unit-of-measure.entity';
import {
  formatDocumentDisplay,
  normalizeMultilineOptionalText,
  normalizeOptionalText,
  normalizeTextKey,
} from '../commercial/commercial-normalization';
import { Client } from '../commercial/client.entity';
import { Order, OrderStatus } from '../commercial/order.entity';
import {
  computeLineSubtotal,
  computeOrderPricing,
  convertMoneyByRate,
  parsePositiveExchangeRate,
} from '../commercial/order-decimal';
import {
  ProductIdentifierKind,
  ProductVariantIdentifier,
} from '../products/product-identifier.entity';
import {
  InventoryControl,
  Product,
  ProductType,
  ProductVariant,
} from '../products/product.entity';
import { loadProductVariantLabels } from '../products/product-variant-queries';
import { AuditService } from '../tenants/audit.service';
import { Branch } from '../tenants/branch.entity';
import {
  TENANT_PERMISSION_MATRIX,
  TenantAuthorizationService,
  TenantPermission,
} from '../tenants/tenant-authorization.service';
import { Tenant, TenantStatus } from '../tenants/tenant.entity';
import { User } from '../tenants/user.entity';
import {
  CancelPurchaseDto,
  CreatePurchaseDto,
  PurchaseActorDto,
  PurchaseCatalogQueryDto,
  PurchaseCatalogVariantOptionDto,
  PurchaseDetailDto,
  PurchaseEventResponseDto,
  PurchaseFormOptionsResponseDto,
  PurchaseLineInputDto,
  PurchaseLineResponseDto,
  PurchaseListQueryDto,
  PurchasePageDto,
  PurchaseSummaryDto,
  ResolvedPurchaseRateDto,
  ResolvePurchaseRateQueryDto,
  UpdatePurchaseDto,
} from './purchase.dto';
import {
  Purchase,
  PurchaseDestination,
  PurchaseEvent,
  PurchaseEventType,
  PurchaseLine,
  PurchaseLineItemType,
  PurchaseLineKind,
  PurchasePaymentStatus,
  PurchaseReceptionStatus,
  PurchaseStatus,
} from './purchase.entity';
import { Supplier } from './supplier.entity';
import { PurchaseOperationsService } from './purchase-operations.service';
import { PurchasePaymentsService } from './purchase-payments.service';

type PreparedPurchaseLine = {
  id: string | null;
  itemType: PurchaseLineItemType;
  lineKind: PurchaseLineKind;
  productId: string | null;
  variantId: string | null;
  productCodeSnapshot: string | null;
  descriptionSnapshot: string;
  variantLabelSnapshot: string | null;
  skuSnapshot: string | null;
  inventoryControlSnapshot: string;
  unitOfMeasureId: string | null;
  unitSymbolSnapshot: string;
  unitNameSnapshot: string | null;
  quantityFormatted: string;
  unitPriceFormatted: string;
  grossScaled: bigint;
  discountScaled: bigint;
  discountFormatted: string;
  subtotalScaled: bigint;
  subtotalFormatted: string;
  destination: PurchaseDestination;
  notes: string | null;
};

@Injectable()
export class PurchasesService {
  constructor(
    private readonly database: DataSource,
    private readonly authorization: TenantAuthorizationService,
    private readonly audit: AuditService,
    private readonly exchangeRates: ExchangeRatesService,
    private readonly operations: PurchaseOperationsService,
    private readonly payments: PurchasePaymentsService,
  ) {}

  async getFormOptions(
    userId: string,
    tenantId: string | undefined,
  ): Promise<PurchaseFormOptionsResponseDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_VIEW,
      );
      const role = await this.authorization.getRole(userId, tenant.id, manager);
      const canManage = TENANT_PERMISSION_MATRIX[role].includes(
        TenantPermission.OPERATIONS_MANAGE,
      );

      const [branches, suppliers, units, currencyRows, orders] =
        await Promise.all([
          manager.getRepository(Branch).find({
            where: { tenantId: tenant.id, isActive: true },
            order: { name: 'ASC' },
          }),
          manager.getRepository(Supplier).find({
            where: { tenantId: tenant.id, isActive: true },
            order: { normalizedName: 'ASC' },
            take: 250,
          }),
          manager
            .createQueryBuilder(UnitOfMeasure, 'u')
            .where('(u."tenantId" IS NULL OR u."tenantId" = :tenantId)', {
              tenantId: tenant.id,
            })
            .andWhere('u."isActive" = true')
            .orderBy('u.name', 'ASC')
            .getMany(),
          manager
            .createQueryBuilder(TenantCurrency, 'tc')
            .innerJoin(Currency, 'c', 'c.id = tc."currencyId"')
            .select('c.id', 'id')
            .addSelect('c.code', 'code')
            .addSelect('c.name', 'name')
            .addSelect('c.symbol', 'symbol')
            .where('tc."tenantId" = :tenantId AND tc.enabled = true', {
              tenantId: tenant.id,
            })
            .orderBy('c.code', 'ASC')
            .getRawMany<{
              id: string;
              code: string;
              name: string;
              symbol: string;
            }>(),
          manager
            .createQueryBuilder(Order, 'o')
            .innerJoin(
              Client,
              'cl',
              'cl.id = o."clientId" AND cl."tenantId" = o."tenantId"',
            )
            .select('o.id', 'id')
            .addSelect('o."orderNumber"', 'orderNumber')
            .addSelect('cl."fullName"', 'clientName')
            .where('o."tenantId" = :tenantId AND o.status <> :cancelled', {
              tenantId: tenant.id,
              cancelled: OrderStatus.CANCELLED,
            })
            .orderBy('o."orderDate"', 'DESC')
            .addOrderBy('o."createdAt"', 'DESC')
            .limit(200)
            .getRawMany<{
              id: string;
              orderNumber: string;
              clientName: string;
            }>(),
        ]);

      const baseCurrency =
        currencyRows.find((c) => c.id === tenant.baseCurrencyId) ?? null;
      const todayIso = new Date().toISOString().slice(0, 10);

      const currencies = await Promise.all(
        currencyRows.map(async (c) => {
          const snap = await this.resolveExchangeRateSnapshot(
            manager,
            tenant,
            c.id,
            todayIso,
          );
          return {
            id: c.id,
            code: c.code,
            name: c.name,
            symbol: c.symbol,
            isDefault: tenant.defaultCurrencyId === c.id,
            isBase: tenant.baseCurrencyId === c.id,
            latestRateToBase: snap.exchangeRateValue,
            latestRateDate: snap.exchangeRateDate
              ? snap.exchangeRateDate.toISOString()
              : null,
            latestRateSource: snap.exchangeRateSource,
            latestRateId: snap.exchangeRateId,
          };
        }),
      );

      return {
        canManage,
        branches: branches.map((b) => ({ id: b.id, name: b.name })),
        suppliers: suppliers.map((s) => ({
          id: s.id,
          name: s.name,
          documentDisplay: formatDocumentDisplay(
            s.documentType,
            s.documentNumber,
          ),
          personType: s.personType,
        })),
        unitsOfMeasure: units.map((u) => ({
          id: u.id,
          name: u.name,
          symbol: u.symbol,
          dimension: u.dimension,
        })),
        currencies,
        defaultCurrencyId:
          tenant.defaultCurrencyId ?? currencyRows[0]?.id ?? null,
        baseCurrencyId: baseCurrency?.id ?? null,
        baseCurrencyCode: baseCurrency?.code ?? null,
        orders,
      };
    });
  }

  async resolveRate(
    userId: string,
    tenantId: string | undefined,
    query: ResolvePurchaseRateQueryDto,
  ): Promise<ResolvedPurchaseRateDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_VIEW,
      );
      const currency = await manager.getRepository(Currency).findOne({
        where: { id: query.currencyId },
      });
      if (!currency) {
        throw new BadRequestException('Moneda no encontrada');
      }
      const purchaseDate =
        this.normalizeDateOnly(query.purchaseDate, 'La fecha de compra') ??
        new Date().toISOString().slice(0, 10);
      const snap = await this.resolveExchangeRateSnapshot(
        manager,
        tenant,
        currency.id,
        purchaseDate,
      );
      return {
        currencyId: currency.id,
        currencyCode: currency.code,
        baseCurrencyId: snap.baseCurrencyId,
        baseCurrencyCode: snap.baseCurrencyCode,
        exchangeRateId: snap.exchangeRateId,
        exchangeRateValue: snap.exchangeRateValue,
        exchangeRateDate: snap.exchangeRateDate,
        exchangeRateSource: snap.exchangeRateSource,
      };
    });
  }

  async searchCatalogVariants(
    userId: string,
    tenantId: string | undefined,
    query: PurchaseCatalogQueryDto,
  ): Promise<PurchaseCatalogVariantOptionDto[]> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_VIEW,
      );

      const limit = query.limit ?? 30;
      const rawSearch = query.search?.trim() ?? '';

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
          'sku."tenantId" = v."tenantId" AND sku."variantId" = v.id AND sku.kind = :skuKind AND sku."retiredAt" IS NULL',
          { skuKind: ProductIdentifierKind.SKU },
        )
        .select('p.id', 'productId')
        .addSelect('p.code', 'productCode')
        .addSelect('p.name', 'productName')
        .addSelect('p.type', 'productType')
        .addSelect('p."inventoryControl"', 'inventoryControl')
        .addSelect('p."baseUnitId"', 'baseUnitId')
        .addSelect('u.symbol', 'baseUnitSymbol')
        .addSelect('u.name', 'baseUnitName')
        .addSelect('v.id', 'variantId')
        .addSelect('MIN(sku.value)', 'sku')
        .where(
          'v."tenantId" = :tenantId AND v."isActive" = true AND p."isActive" = true',
          { tenantId: tenant.id },
        )
        .groupBy('p.id')
        .addGroupBy('u.id')
        .addGroupBy('v.id');

      const rows = await qb
        .orderBy('LOWER(p.name)', 'ASC')
        .addOrderBy('v."combinationKey"', 'ASC')
        .limit(rawSearch.length > 0 ? 200 : limit)
        .getRawMany<{
          productId: string;
          productCode: string;
          productName: string;
          productType: string;
          inventoryControl: string;
          baseUnitId: string;
          baseUnitSymbol: string;
          baseUnitName: string;
          variantId: string;
          sku: string | null;
        }>();

      const variantLabels = await loadProductVariantLabels(
        manager,
        tenant.id,
        rows.map((r) => r.variantId),
      );

      let mapped = rows.map((r) => ({
        productId: r.productId,
        productCode: r.productCode,
        productName: r.productName,
        productType: r.productType,
        inventoryControl: r.inventoryControl,
        baseUnitId: r.baseUnitId,
        baseUnitSymbol: r.baseUnitSymbol,
        baseUnitName: r.baseUnitName,
        variantId: r.variantId,
        variantLabel:
          variantLabels.get(r.variantId) ?? 'Variante predeterminada',
        sku: r.sku ?? null,
      }));

      if (rawSearch.length > 0) {
        const tokens = normalizeTextKey(rawSearch).split(/\s+/).filter(Boolean);
        mapped = mapped.filter((item) => {
          const haystack = normalizeTextKey(
            `${item.productCode} ${item.productName} ${item.variantLabel} ${item.sku ?? ''}`,
          );
          return tokens.every((tok) => {
            if (haystack.includes(tok)) return true;
            if (tok.length >= 4 && tok.endsWith('es')) {
              const stemEs = tok.slice(0, -2);
              if (stemEs.length >= 3 && haystack.includes(stemEs)) return true;
            }
            if (tok.length >= 4 && tok.endsWith('s')) {
              const stemS = tok.slice(0, -1);
              if (stemS.length >= 3 && haystack.includes(stemS)) return true;
            }
            return false;
          });
        });
      }

      return mapped.slice(0, limit);
    });
  }

  async list(
    userId: string,
    tenantId: string | undefined,
    query: PurchaseListQueryDto,
  ): Promise<PurchasePageDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_VIEW,
      );

      const page = Math.max(1, query.page ?? 1);
      const pageSize = query.pageSize ?? 10;
      const sort = query.sort ?? 'recent';

      const qb = manager
        .createQueryBuilder(Purchase, 'p')
        .where('p."tenantId" = :tenantId', { tenantId: tenant.id });

      if (query.supplierId) {
        qb.andWhere('p."supplierId" = :supplierId', {
          supplierId: query.supplierId,
        });
      }
      if (query.branchId) {
        qb.andWhere('p."branchId" = :branchId', { branchId: query.branchId });
      }
      if (query.currencyId) {
        qb.andWhere('p."currencyId" = :currencyId', {
          currencyId: query.currencyId,
        });
      }
      if (query.status && query.status !== 'all') {
        qb.andWhere('p.status = :status', { status: query.status });
      }
      if (query.receptionStatus && query.receptionStatus !== 'all') {
        qb.andWhere('p."receptionStatus" = :receptionStatus', {
          receptionStatus: query.receptionStatus,
        });
      }
      if (query.paymentStatus && query.paymentStatus !== 'all') {
        qb.andWhere('p."paymentStatus" = :paymentStatus', {
          paymentStatus: query.paymentStatus,
        });
      }
      if (query.destination && query.destination !== 'all') {
        qb.andWhere(
          `EXISTS (SELECT 1 FROM "purchase_lines" pl WHERE pl."tenantId" = p."tenantId" AND pl."purchaseId" = p.id AND pl.destination = :destination)`,
          { destination: query.destination },
        );
      }
      if (query.orderId) {
        qb.andWhere(
          `EXISTS (SELECT 1 FROM "purchase_order_allocations" poa WHERE poa."tenantId" = p."tenantId" AND poa."purchaseId" = p.id AND poa."orderId" = :orderId)`,
          { orderId: query.orderId },
        );
      }
      if (query.dateFrom) {
        const from = this.normalizeDateOnly(query.dateFrom, 'Fecha desde');
        if (from)
          qb.andWhere('p."purchaseDate" >= :dateFrom', { dateFrom: from });
      }
      if (query.dateTo) {
        const to = this.normalizeDateOnly(query.dateTo, 'Fecha hasta');
        if (to) qb.andWhere('p."purchaseDate" <= :dateTo', { dateTo: to });
      }

      const rawSearch = query.search?.trim() ?? '';
      if (rawSearch.length > 0) {
        const pattern = `%${rawSearch.toLowerCase()}%`;
        const normKey = `%${normalizeTextKey(rawSearch)}%`;
        qb.andWhere(
          `(LOWER(p."purchaseNumber") LIKE :pattern
            OR LOWER(COALESCE(p."supplierReference", '')) LIKE :pattern
            OR LOWER(p."supplierNameSnapshot") LIKE :pattern
            OR EXISTS (SELECT 1 FROM "suppliers" s WHERE s."tenantId" = p."tenantId" AND s.id = p."supplierId" AND s."normalizedName" LIKE :normKey)
            OR EXISTS (SELECT 1 FROM "purchase_lines" pl WHERE pl."tenantId" = p."tenantId" AND pl."purchaseId" = p.id AND LOWER(pl."descriptionSnapshot") LIKE :pattern))`,
          { pattern, normKey },
        );
      }

      const total = await qb.getCount();

      switch (sort) {
        case '-recent':
          qb.orderBy('p."purchaseDate"', 'ASC').addOrderBy(
            'p."createdAt"',
            'ASC',
          );
          break;
        case 'number':
          qb.orderBy('p."purchaseNumber"', 'ASC');
          break;
        case '-number':
          qb.orderBy('p."purchaseNumber"', 'DESC');
          break;
        case 'total':
          qb.orderBy('p."totalAmount"', 'ASC').addOrderBy(
            'p."createdAt"',
            'DESC',
          );
          break;
        case '-total':
          qb.orderBy('p."totalAmount"', 'DESC').addOrderBy(
            'p."createdAt"',
            'DESC',
          );
          break;
        default:
          qb.orderBy('p."purchaseDate"', 'DESC').addOrderBy(
            'p."createdAt"',
            'DESC',
          );
          break;
      }

      const rows = await qb
        .skip((page - 1) * pageSize)
        .take(pageSize)
        .getMany();

      const [items, statsRow] = await Promise.all([
        this.hydrateSummaries(manager, tenant.id, rows),
        manager
          .createQueryBuilder(Purchase, 'p')
          .select('COUNT(*)::int', 'total')
          .addSelect(`COUNT(*) FILTER (WHERE p.status = 'DRAFT')::int`, 'draft')
          .addSelect(
            `COUNT(*) FILTER (WHERE p.status = 'CONFIRMED')::int`,
            'confirmed',
          )
          .addSelect(
            `COUNT(*) FILTER (WHERE p.status = 'CANCELLED')::int`,
            'cancelled',
          )
          .addSelect(
            `COUNT(*) FILTER (WHERE p.status = 'CONFIRMED' AND p."receptionStatus" IN ('PENDING', 'PARTIAL'))::int`,
            'pendingReception',
          )
          .addSelect(
            `COUNT(*) FILTER (WHERE p.status = 'CONFIRMED' AND p."paymentStatus" IN ('UNPAID', 'PARTIAL'))::int`,
            'pendingPayment',
          )
          .where('p."tenantId" = :tenantId', { tenantId: tenant.id })
          .getRawOne<{
            total: number;
            draft: number;
            confirmed: number;
            cancelled: number;
            pendingReception: number;
            pendingPayment: number;
          }>(),
      ]);

      return {
        items,
        total,
        page,
        pageSize,
        totalPages: total > 0 ? Math.ceil(total / pageSize) : 1,
        stats: {
          total: Number(statsRow?.total ?? 0),
          draft: Number(statsRow?.draft ?? 0),
          confirmed: Number(statsRow?.confirmed ?? 0),
          cancelled: Number(statsRow?.cancelled ?? 0),
          pendingReception: Number(statsRow?.pendingReception ?? 0),
          pendingPayment: Number(statsRow?.pendingPayment ?? 0),
        },
      };
    });
  }

  async find(
    userId: string,
    tenantId: string | undefined,
    purchaseId: string,
  ): Promise<PurchaseDetailDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_VIEW,
      );
      const purchase = await this.requirePurchase(
        manager,
        tenant.id,
        purchaseId,
      );
      return this.hydrateDetail(manager, tenant.id, purchase);
    });
  }

  async create(
    userId: string,
    tenantId: string | undefined,
    dto: CreatePurchaseDto,
  ): Promise<PurchaseDetailDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_MANAGE,
      );

      const purchaseDate =
        this.normalizeDateOnly(dto.purchaseDate, 'La fecha de compra') ??
        new Date().toISOString().slice(0, 10);

      const refs = await this.validateHeaderReferences(manager, tenant.id, {
        supplierId: dto.supplierId,
        branchId: dto.branchId,
        currencyId: dto.currencyId,
      });

      const preparedLines = await this.prepareLines(
        manager,
        tenant.id,
        dto.lines ?? [],
        dto.defaultDestination ?? PurchaseDestination.INVENTORY,
      );

      const confirm = dto.confirm === true;
      if (confirm && preparedLines.length === 0) {
        throw new BadRequestException(
          'No se puede confirmar una compra sin al menos una línea válida',
        );
      }

      const rateSnap = await this.resolveExchangeRateSnapshot(
        manager,
        tenant,
        refs.currency.id,
        purchaseDate,
        dto.exchangeRateValue,
        dto.exchangeRateDate,
      );

      if (
        confirm &&
        rateSnap.baseCurrencyId &&
        rateSnap.baseCurrencyId !== refs.currency.id &&
        !rateSnap.exchangeRateValue
      ) {
        throw new BadRequestException(
          `Debes definir una tasa de cambio histórica a ${rateSnap.baseCurrencyCode ?? 'moneda base'} antes de confirmar la compra`,
        );
      }

      const pricing = computeOrderPricing(
        preparedLines,
        dto.purchaseDiscountAmount ?? '0.00',
        '0.00',
      );

      const baseTotalAmount = rateSnap.exchangeRateValue
        ? convertMoneyByRate(pricing.totalScaled, rateSnap.exchangeRateValue)
        : null;

      const receptionStatus = this.computeReceptionStatus(
        preparedLines,
        confirm,
      );
      const purchaseNumber = await this.nextPurchaseNumber(manager, tenant.id);
      const now = new Date();

      const purchase = manager.getRepository(Purchase).create({
        tenantId: tenant.id,
        purchaseNumber,
        supplierId: refs.supplier.id,
        branchId: refs.branch.id,
        purchaseDate,
        supplierReference: normalizeOptionalText(dto.supplierReference),
        currencyId: refs.currency.id,
        currencyCode: refs.currency.code,
        baseCurrencyId: rateSnap.baseCurrencyId,
        baseCurrencyCode: rateSnap.baseCurrencyCode,
        exchangeRateId: rateSnap.exchangeRateId,
        exchangeRateValue: rateSnap.exchangeRateValue,
        exchangeRateDate: rateSnap.exchangeRateDate,
        exchangeRateSource: rateSnap.exchangeRateSource,
        status: confirm ? PurchaseStatus.CONFIRMED : PurchaseStatus.DRAFT,
        receptionStatus,
        paymentStatus: PurchasePaymentStatus.UNPAID,
        defaultDestination:
          dto.defaultDestination ?? PurchaseDestination.INVENTORY,
        subtotalAmount: pricing.subtotalGrossFormatted,
        lineDiscountsTotal: pricing.lineDiscountsFormatted,
        purchaseDiscountAmount: pricing.orderDiscountFormatted,
        discountAmount: pricing.totalDiscountFormatted,
        totalAmount: pricing.totalFormatted,
        baseTotalAmount,
        paidAmount: '0.00',
        balanceAmount: pricing.totalFormatted,
        supplierNameSnapshot: refs.supplier.name,
        supplierDocumentSnapshot: formatDocumentDisplay(
          refs.supplier.documentType,
          refs.supplier.documentNumber,
        ),
        branchNameSnapshot: refs.branch.name,
        notes: normalizeMultilineOptionalText(dto.notes),
        confirmedAt: confirm ? now : null,
        confirmedByUserId: confirm ? userId : null,
        cancelledAt: null,
        cancelledByUserId: null,
        cancellationReason: null,
        createdByUserId: userId,
        updatedByUserId: userId,
      });

      const saved = await manager.getRepository(Purchase).save(purchase);
      await this.replaceLines(
        manager,
        tenant.id,
        saved.id,
        preparedLines,
        rateSnap.exchangeRateValue,
      );

      await this.recordEvent(
        manager,
        tenant.id,
        saved.id,
        PurchaseEventType.PURCHASE_CREATED,
        userId,
        `Compra ${saved.purchaseNumber} registrada en estado ${confirm ? 'Confirmada' : 'Borrador'} (${saved.totalAmount} ${saved.currencyCode}).`,
        {
          purchaseNumber: saved.purchaseNumber,
          supplierId: saved.supplierId,
          supplierName: saved.supplierNameSnapshot,
          status: saved.status,
          receptionStatus: saved.receptionStatus,
          paymentStatus: saved.paymentStatus,
          totalAmount: saved.totalAmount,
          currencyCode: saved.currencyCode,
          linesCount: preparedLines.length,
        },
      );

      if (confirm) {
        await this.recordEvent(
          manager,
          tenant.id,
          saved.id,
          PurchaseEventType.PURCHASE_CONFIRMED,
          userId,
          `Compra ${saved.purchaseNumber} confirmada sin recepción ni pago automático.`,
          {
            purchaseNumber: saved.purchaseNumber,
            receptionStatus: saved.receptionStatus,
            paymentStatus: saved.paymentStatus,
            totalAmount: saved.totalAmount,
            baseTotalAmount: saved.baseTotalAmount,
          },
        );
      }

      return this.hydrateDetail(manager, tenant.id, saved);
    });
  }

  async update(
    userId: string,
    tenantId: string | undefined,
    purchaseId: string,
    dto: UpdatePurchaseDto,
  ): Promise<PurchaseDetailDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_MANAGE,
      );

      const purchase = await this.requirePurchase(
        manager,
        tenant.id,
        purchaseId,
        true,
      );
      if (purchase.status !== PurchaseStatus.DRAFT) {
        throw new BadRequestException(
          'Solo las compras en estado Borrador pueden editarse',
        );
      }

      const nextSupplierId = dto.supplierId ?? purchase.supplierId;
      const nextBranchId = dto.branchId ?? purchase.branchId;
      const nextCurrencyId = dto.currencyId ?? purchase.currencyId;
      const nextDate =
        dto.purchaseDate !== undefined
          ? (this.normalizeDateOnly(dto.purchaseDate, 'La fecha de compra') ??
            purchase.purchaseDate)
          : purchase.purchaseDate;

      const refs = await this.validateHeaderReferences(
        manager,
        tenant.id,
        {
          supplierId: nextSupplierId,
          branchId: nextBranchId,
          currencyId: nextCurrencyId,
        },
        purchase,
      );

      const nextDefaultDestination =
        dto.defaultDestination ?? purchase.defaultDestination;

      let preparedLines: PreparedPurchaseLine[];
      if (dto.lines !== undefined) {
        preparedLines = await this.prepareLines(
          manager,
          tenant.id,
          dto.lines,
          nextDefaultDestination,
        );
      } else {
        const existingLines = await manager.getRepository(PurchaseLine).find({
          where: { tenantId: tenant.id, purchaseId: purchase.id },
          order: { lineNumber: 'ASC' },
        });
        preparedLines = existingLines.map((l) => {
          const math = computeLineSubtotal(
            l.quantity,
            l.unitPrice,
            l.lineDiscountAmount,
          );
          return {
            id: l.id,
            itemType: l.itemType,
            lineKind: l.lineKind,
            productId: l.productId,
            variantId: l.variantId,
            productCodeSnapshot: l.productCodeSnapshot,
            descriptionSnapshot: l.descriptionSnapshot,
            variantLabelSnapshot: l.variantLabelSnapshot,
            skuSnapshot: l.skuSnapshot,
            inventoryControlSnapshot: l.inventoryControlSnapshot,
            unitOfMeasureId: l.unitOfMeasureId,
            unitSymbolSnapshot: l.unitSymbolSnapshot,
            unitNameSnapshot: l.unitNameSnapshot,
            quantityFormatted: math.quantityFormatted,
            unitPriceFormatted: math.unitPriceFormatted,
            grossScaled: math.grossScaled,
            discountScaled: math.discountScaled,
            discountFormatted: math.discountFormatted,
            subtotalScaled: math.subtotalScaled,
            subtotalFormatted: math.subtotalFormatted,
            destination: l.destination,
            notes: l.notes,
          };
        });
      }

      const confirm = dto.confirm === true;
      if (confirm && preparedLines.length === 0) {
        throw new BadRequestException(
          'No se puede confirmar una compra sin al menos una línea válida',
        );
      }

      const shouldRefreshRate =
        dto.currencyId !== undefined ||
        dto.purchaseDate !== undefined ||
        dto.exchangeRateValue !== undefined ||
        dto.exchangeRateDate !== undefined;

      const rateSnap = shouldRefreshRate
        ? await this.resolveExchangeRateSnapshot(
            manager,
            tenant,
            refs.currency.id,
            nextDate,
            dto.exchangeRateValue !== undefined
              ? dto.exchangeRateValue
              : dto.currencyId !== undefined &&
                  dto.currencyId !== purchase.currencyId
                ? null
                : purchase.exchangeRateValue,
            dto.exchangeRateDate ?? null,
          )
        : {
            baseCurrencyId: purchase.baseCurrencyId,
            baseCurrencyCode: purchase.baseCurrencyCode,
            exchangeRateId: purchase.exchangeRateId,
            exchangeRateValue: purchase.exchangeRateValue,
            exchangeRateDate: purchase.exchangeRateDate,
            exchangeRateSource: purchase.exchangeRateSource,
          };

      if (
        confirm &&
        rateSnap.baseCurrencyId &&
        rateSnap.baseCurrencyId !== refs.currency.id &&
        !rateSnap.exchangeRateValue
      ) {
        throw new BadRequestException(
          `Debes definir una tasa de cambio histórica a ${rateSnap.baseCurrencyCode ?? 'moneda base'} antes de confirmar la compra`,
        );
      }

      const pricing = computeOrderPricing(
        preparedLines,
        dto.purchaseDiscountAmount ?? purchase.purchaseDiscountAmount,
        purchase.paidAmount,
      );

      const baseTotalAmount = rateSnap.exchangeRateValue
        ? convertMoneyByRate(pricing.totalScaled, rateSnap.exchangeRateValue)
        : null;

      purchase.supplierId = refs.supplier.id;
      purchase.supplierNameSnapshot = refs.supplier.name;
      purchase.supplierDocumentSnapshot = formatDocumentDisplay(
        refs.supplier.documentType,
        refs.supplier.documentNumber,
      );
      purchase.branchId = refs.branch.id;
      purchase.branchNameSnapshot = refs.branch.name;
      purchase.purchaseDate = nextDate;
      if (dto.supplierReference !== undefined) {
        purchase.supplierReference = normalizeOptionalText(
          dto.supplierReference,
        );
      }
      if (dto.notes !== undefined) {
        purchase.notes = normalizeMultilineOptionalText(dto.notes);
      }
      purchase.currencyId = refs.currency.id;
      purchase.currencyCode = refs.currency.code;
      purchase.baseCurrencyId = rateSnap.baseCurrencyId;
      purchase.baseCurrencyCode = rateSnap.baseCurrencyCode;
      purchase.exchangeRateId = rateSnap.exchangeRateId;
      purchase.exchangeRateValue = rateSnap.exchangeRateValue;
      purchase.exchangeRateDate = rateSnap.exchangeRateDate;
      purchase.exchangeRateSource = rateSnap.exchangeRateSource;
      purchase.defaultDestination = nextDefaultDestination;
      purchase.subtotalAmount = pricing.subtotalGrossFormatted;
      purchase.lineDiscountsTotal = pricing.lineDiscountsFormatted;
      purchase.purchaseDiscountAmount = pricing.orderDiscountFormatted;
      purchase.discountAmount = pricing.totalDiscountFormatted;
      purchase.totalAmount = pricing.totalFormatted;
      purchase.baseTotalAmount = baseTotalAmount;
      purchase.balanceAmount = pricing.balanceFormatted;
      purchase.receptionStatus = this.computeReceptionStatus(
        preparedLines,
        confirm,
      );
      purchase.updatedByUserId = userId;

      if (confirm) {
        purchase.status = PurchaseStatus.CONFIRMED;
        purchase.confirmedAt = new Date();
        purchase.confirmedByUserId = userId;
      }

      const saved = await manager.getRepository(Purchase).save(purchase);
      if (dto.lines !== undefined || shouldRefreshRate) {
        await this.replaceLines(
          manager,
          tenant.id,
          saved.id,
          preparedLines,
          rateSnap.exchangeRateValue,
        );
      }

      await this.recordEvent(
        manager,
        tenant.id,
        saved.id,
        PurchaseEventType.PURCHASE_UPDATED,
        userId,
        `Compra ${saved.purchaseNumber} actualizada (${saved.totalAmount} ${saved.currencyCode}).`,
        {
          totalAmount: saved.totalAmount,
          currencyCode: saved.currencyCode,
          linesCount: preparedLines.length,
        },
      );

      if (confirm) {
        await this.recordEvent(
          manager,
          tenant.id,
          saved.id,
          PurchaseEventType.PURCHASE_CONFIRMED,
          userId,
          `Compra ${saved.purchaseNumber} confirmada sin recepción ni pago automático.`,
          {
            receptionStatus: saved.receptionStatus,
            paymentStatus: saved.paymentStatus,
            totalAmount: saved.totalAmount,
            baseTotalAmount: saved.baseTotalAmount,
          },
        );
      }

      return this.hydrateDetail(manager, tenant.id, saved);
    });
  }

  async confirm(
    userId: string,
    tenantId: string | undefined,
    purchaseId: string,
  ): Promise<PurchaseDetailDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_MANAGE,
      );
      const purchase = await this.requirePurchase(
        manager,
        tenant.id,
        purchaseId,
        true,
      );
      if (purchase.status !== PurchaseStatus.DRAFT) {
        throw new BadRequestException(
          'Solo las compras en estado Borrador pueden confirmarse',
        );
      }

      await this.validateHeaderReferences(
        manager,
        tenant.id,
        {
          supplierId: purchase.supplierId,
          branchId: purchase.branchId,
          currencyId: purchase.currencyId,
        },
        purchase,
      );

      const lines = await manager.getRepository(PurchaseLine).find({
        where: { tenantId: tenant.id, purchaseId: purchase.id },
        order: { lineNumber: 'ASC' },
      });
      if (lines.length === 0) {
        throw new BadRequestException(
          'No se puede confirmar una compra sin al menos una línea válida',
        );
      }

      if (
        purchase.baseCurrencyId &&
        purchase.baseCurrencyId !== purchase.currencyId &&
        !purchase.exchangeRateValue
      ) {
        throw new BadRequestException(
          `Debes definir una tasa de cambio histórica a ${purchase.baseCurrencyCode ?? 'moneda base'} antes de confirmar la compra`,
        );
      }

      purchase.status = PurchaseStatus.CONFIRMED;
      purchase.receptionStatus = this.computeReceptionStatusFromEntities(
        lines,
        true,
      );
      purchase.paymentStatus = PurchasePaymentStatus.UNPAID;
      purchase.balanceAmount = purchase.totalAmount;
      purchase.confirmedAt = new Date();
      purchase.confirmedByUserId = userId;
      purchase.updatedByUserId = userId;

      const saved = await manager.getRepository(Purchase).save(purchase);

      await this.recordEvent(
        manager,
        tenant.id,
        saved.id,
        PurchaseEventType.PURCHASE_CONFIRMED,
        userId,
        `Compra ${saved.purchaseNumber} confirmada (${saved.totalAmount} ${saved.currencyCode}).`,
        {
          receptionStatus: saved.receptionStatus,
          paymentStatus: saved.paymentStatus,
          totalAmount: saved.totalAmount,
          baseTotalAmount: saved.baseTotalAmount,
        },
      );

      return this.hydrateDetail(manager, tenant.id, saved);
    });
  }

  async cancel(
    userId: string,
    tenantId: string | undefined,
    purchaseId: string,
    dto: CancelPurchaseDto,
  ): Promise<PurchaseDetailDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_MANAGE,
      );
      const purchase = await this.requirePurchase(
        manager,
        tenant.id,
        purchaseId,
        true,
      );
      if (purchase.status === PurchaseStatus.CANCELLED) {
        throw new BadRequestException('La compra ya se encuentra anulada');
      }

      const reason = normalizeMultilineOptionalText(dto.reason);
      if (!reason) {
        throw new BadRequestException('El motivo de anulación es obligatorio');
      }

      // Guardrails for future waves (Ola 3A/3B): prevent silent cancellation when receptions or payments exist
      if (
        purchase.receptionStatus === PurchaseReceptionStatus.PARTIAL ||
        purchase.receptionStatus === PurchaseReceptionStatus.RECEIVED
      ) {
        throw new BadRequestException(
          'No se puede anular una compra con recepciones registradas',
        );
      }
      if (Number(purchase.paidAmount) > 0) {
        throw new BadRequestException(
          'No se puede anular una compra que tiene pagos registrados',
        );
      }

      const previousStatus = purchase.status;
      purchase.status = PurchaseStatus.CANCELLED;
      purchase.receptionStatus = PurchaseReceptionStatus.NOT_APPLICABLE;
      purchase.balanceAmount = '0.00';
      purchase.cancelledAt = new Date();
      purchase.cancelledByUserId = userId;
      purchase.cancellationReason = reason;
      purchase.updatedByUserId = userId;

      const saved = await manager.getRepository(Purchase).save(purchase);

      await this.recordEvent(
        manager,
        tenant.id,
        saved.id,
        PurchaseEventType.PURCHASE_CANCELLED,
        userId,
        `Compra ${saved.purchaseNumber} anulada. Motivo: ${reason}`,
        {
          previousStatus,
          reason,
        },
      );

      return this.hydrateDetail(manager, tenant.id, saved);
    });
  }

  // ===== Helpers internos =====

  private async validateHeaderReferences(
    manager: EntityManager,
    tenantId: string,
    ids: { supplierId: string; branchId: string; currencyId: string },
    existing?: Purchase,
  ) {
    const supplier = await manager.getRepository(Supplier).findOne({
      where: { id: ids.supplierId, tenantId },
    });
    if (!supplier) {
      throw new BadRequestException(
        'El proveedor seleccionado no pertenece a la empresa activa',
      );
    }
    if (
      !supplier.isActive &&
      (!existing || existing.supplierId !== supplier.id)
    ) {
      throw new BadRequestException(
        'El proveedor seleccionado se encuentra inactivo',
      );
    }

    const branch = await manager.getRepository(Branch).findOne({
      where: { id: ids.branchId, tenantId },
    });
    if (!branch) {
      throw new BadRequestException(
        'La sucursal seleccionada no pertenece a la empresa activa',
      );
    }
    if (!branch.isActive && (!existing || existing.branchId !== branch.id)) {
      throw new BadRequestException(
        'La sucursal seleccionada se encuentra inactiva',
      );
    }

    const enabledCurrency = await manager
      .getRepository(TenantCurrency)
      .findOne({
        where: { tenantId, currencyId: ids.currencyId, enabled: true },
      });
    const currency = await manager.getRepository(Currency).findOne({
      where: { id: ids.currencyId },
    });
    if (
      !currency ||
      (!enabledCurrency && (!existing || existing.currencyId !== currency.id))
    ) {
      throw new BadRequestException(
        'La moneda seleccionada no está habilitada para la empresa activa',
      );
    }

    return { supplier, branch, currency };
  }

  private async prepareLines(
    manager: EntityManager,
    tenantId: string,
    inputs: PurchaseLineInputDto[],
    defaultDestination: PurchaseDestination,
  ): Promise<PreparedPurchaseLine[]> {
    if (!inputs.length) return [];

    const catalogInputs = inputs.filter(
      (i) => i.itemType === PurchaseLineItemType.CATALOG,
    );
    const productIds = Array.from(
      new Set(
        catalogInputs.map((i) => i.productId).filter((v): v is string => !!v),
      ),
    );
    const variantIds = Array.from(
      new Set(
        catalogInputs.map((i) => i.variantId).filter((v): v is string => !!v),
      ),
    );
    const requestedUnitIds = Array.from(
      new Set(
        inputs.map((i) => i.unitOfMeasureId).filter((v): v is string => !!v),
      ),
    );

    const [products, variants, skus, variantLabels] = await Promise.all([
      productIds.length
        ? manager
            .getRepository(Product)
            .find({ where: { tenantId, id: In(productIds) } })
        : Promise.resolve([]),
      variantIds.length
        ? manager
            .getRepository(ProductVariant)
            .find({ where: { tenantId, id: In(variantIds) } })
        : Promise.resolve([]),
      variantIds.length
        ? manager.getRepository(ProductVariantIdentifier).find({
            where: {
              tenantId,
              variantId: In(variantIds),
              kind: ProductIdentifierKind.SKU,
            },
          })
        : Promise.resolve([]),
      variantIds.length
        ? loadProductVariantLabels(manager, tenantId, variantIds)
        : Promise.resolve(new Map<string, string>()),
    ]);

    const allUnitIds = Array.from(
      new Set([
        ...requestedUnitIds,
        ...products.map((p) => p.baseUnitId).filter(Boolean),
      ]),
    );
    const units = allUnitIds.length
      ? await manager
          .createQueryBuilder(UnitOfMeasure, 'u')
          .where('u.id IN (:...ids)', { ids: allUnitIds })
          .andWhere('(u."tenantId" IS NULL OR u."tenantId" = :tenantId)', {
            tenantId,
          })
          .getMany()
      : [];

    const productMap = new Map(products.map((p) => [p.id, p]));
    const variantMap = new Map(variants.map((v) => [v.id, v]));
    const unitMap = new Map(units.map((u) => [u.id, u]));
    const skuMap = new Map<string, string>();
    for (const identifier of skus) {
      if (!identifier.retiredAt && !skuMap.has(identifier.variantId)) {
        skuMap.set(identifier.variantId, identifier.value);
      }
    }

    return inputs.map((input, idx) => {
      const lineNum = idx + 1;
      const destination = input.destination ?? defaultDestination;
      const math = computeLineSubtotal(
        input.quantity,
        input.unitPrice,
        input.lineDiscountAmount ?? '0.00',
      );

      if (input.itemType === PurchaseLineItemType.CATALOG) {
        if (!input.productId || !input.variantId) {
          throw new BadRequestException(
            `Línea ${lineNum}: debes seleccionar un producto y una variante del catálogo`,
          );
        }
        const product = productMap.get(input.productId);
        if (!product || !product.isActive) {
          throw new BadRequestException(
            `Línea ${lineNum}: el producto seleccionado no existe o está inactivo`,
          );
        }
        const variant = variantMap.get(input.variantId);
        if (!variant || !variant.isActive || variant.productId !== product.id) {
          throw new BadRequestException(
            `Línea ${lineNum}: la variante seleccionada no pertenece al producto o está inactiva`,
          );
        }

        const unitId = input.unitOfMeasureId ?? product.baseUnitId;
        const unit = unitMap.get(unitId);
        if (!unit) {
          throw new BadRequestException(
            `Línea ${lineNum}: la unidad de medida no es válida para la empresa activa`,
          );
        }

        const inferredKind =
          input.lineKind ??
          (product.type === ProductType.SERVICE
            ? PurchaseLineKind.SERVICE
            : PurchaseLineKind.GOOD);

        return {
          id: input.id ?? null,
          itemType: PurchaseLineItemType.CATALOG,
          lineKind: inferredKind,
          productId: product.id,
          variantId: variant.id,
          productCodeSnapshot: product.code,
          descriptionSnapshot: product.name,
          variantLabelSnapshot:
            variantLabels.get(variant.id) ?? 'Variante predeterminada',
          skuSnapshot: skuMap.get(variant.id) ?? null,
          inventoryControlSnapshot: product.inventoryControl,
          unitOfMeasureId: unit.id,
          unitSymbolSnapshot: unit.symbol,
          unitNameSnapshot: unit.name,
          quantityFormatted: math.quantityFormatted,
          unitPriceFormatted: math.unitPriceFormatted,
          grossScaled: math.grossScaled,
          discountScaled: math.discountScaled,
          discountFormatted: math.discountFormatted,
          subtotalScaled: math.subtotalScaled,
          subtotalFormatted: math.subtotalFormatted,
          destination,
          notes: normalizeMultilineOptionalText(input.notes),
        };
      }

      // FREE item (artículo libre o servicio sin crear catálogo)
      const description = normalizeOptionalText(input.description);
      if (!description) {
        throw new BadRequestException(
          `Línea ${lineNum}: la descripción del artículo libre es obligatoria`,
        );
      }

      const unit = input.unitOfMeasureId
        ? (unitMap.get(input.unitOfMeasureId) ?? null)
        : null;
      if (input.unitOfMeasureId && !unit) {
        throw new BadRequestException(
          `Línea ${lineNum}: la unidad de medida seleccionada no es válida`,
        );
      }

      const unitSymbol =
        unit?.symbol ?? normalizeOptionalText(input.unitSymbol) ?? 'ud';

      return {
        id: input.id ?? null,
        itemType: PurchaseLineItemType.FREE,
        lineKind: input.lineKind ?? PurchaseLineKind.GOOD,
        productId: null,
        variantId: null,
        productCodeSnapshot: null,
        descriptionSnapshot: description,
        variantLabelSnapshot: normalizeOptionalText(input.variantLabel),
        skuSnapshot: null,
        inventoryControlSnapshot: String(InventoryControl.NONE),
        unitOfMeasureId: unit?.id ?? null,
        unitSymbolSnapshot: unitSymbol,
        unitNameSnapshot: unit?.name ?? null,
        quantityFormatted: math.quantityFormatted,
        unitPriceFormatted: math.unitPriceFormatted,
        grossScaled: math.grossScaled,
        discountScaled: math.discountScaled,
        discountFormatted: math.discountFormatted,
        subtotalScaled: math.subtotalScaled,
        subtotalFormatted: math.subtotalFormatted,
        destination,
        notes: normalizeMultilineOptionalText(input.notes),
      };
    });
  }

  private async replaceLines(
    manager: EntityManager,
    tenantId: string,
    purchaseId: string,
    preparedLines: PreparedPurchaseLine[],
    exchangeRateValue: string | null,
  ) {
    const repo = manager.getRepository(PurchaseLine);
    await repo.delete({ tenantId, purchaseId });
    if (!preparedLines.length) return;

    const entities = preparedLines.map((line, index) =>
      repo.create({
        tenantId,
        purchaseId,
        lineNumber: index + 1,
        itemType: line.itemType,
        lineKind: line.lineKind,
        productId: line.productId,
        variantId: line.variantId,
        productCodeSnapshot: line.productCodeSnapshot,
        descriptionSnapshot: line.descriptionSnapshot,
        variantLabelSnapshot: line.variantLabelSnapshot,
        skuSnapshot: line.skuSnapshot,
        inventoryControlSnapshot: line.inventoryControlSnapshot,
        unitOfMeasureId: line.unitOfMeasureId,
        unitSymbolSnapshot: line.unitSymbolSnapshot,
        unitNameSnapshot: line.unitNameSnapshot,
        quantity: line.quantityFormatted,
        receivedQuantity: '0.0000',
        assignedQuantity: '0.0000',
        unitPrice: line.unitPriceFormatted,
        lineDiscountAmount: line.discountFormatted,
        lineSubtotal: line.subtotalFormatted,
        baseLineSubtotal: exchangeRateValue
          ? convertMoneyByRate(line.subtotalScaled, exchangeRateValue)
          : null,
        destination: line.destination,
        notes: line.notes,
      }),
    );

    await repo.save(entities);
  }

  private computeReceptionStatus(
    lines: Pick<
      PreparedPurchaseLine,
      'itemType' | 'lineKind' | 'inventoryControlSnapshot' | 'destination'
    >[],
    confirmed: boolean,
  ): PurchaseReceptionStatus {
    if (!confirmed) return PurchaseReceptionStatus.NOT_APPLICABLE;
    const hasReceivableLine = lines.some((l) =>
      this.operations.isStockReceivableLine(l),
    );
    return hasReceivableLine
      ? PurchaseReceptionStatus.PENDING
      : PurchaseReceptionStatus.NOT_APPLICABLE;
  }

  private computeReceptionStatusFromEntities(
    lines: PurchaseLine[],
    confirmed: boolean,
  ): PurchaseReceptionStatus {
    return this.computeReceptionStatus(lines, confirmed);
  }

  private async nextPurchaseNumber(
    manager: EntityManager,
    tenantId: string,
  ): Promise<string> {
    const rows = await manager.query<{ prefix: string; lastNumber: number }[]>(
      `INSERT INTO "purchase_document_sequences" ("tenantId", "prefix", "lastNumber", "updatedAt")
       VALUES ($1, 'CMP', 1, now())
       ON CONFLICT ("tenantId")
       DO UPDATE SET
         "lastNumber" = "purchase_document_sequences"."lastNumber" + 1,
         "updatedAt" = now()
       RETURNING "prefix", "lastNumber"`,
      [tenantId],
    );
    const seq = rows[0];
    return `${seq.prefix}-${String(seq.lastNumber).padStart(4, '0')}`;
  }

  private async recordEvent(
    manager: EntityManager,
    tenantId: string,
    purchaseId: string,
    eventType: PurchaseEventType,
    actorUserId: string,
    summary: string,
    metadata: Record<string, unknown>,
  ) {
    const repo = manager.getRepository(PurchaseEvent);
    await repo.save(
      repo.create({
        tenantId,
        purchaseId,
        eventType,
        actorUserId,
        summary,
        metadata,
      }),
    );

    await this.audit.log(
      tenantId,
      actorUserId,
      `PURCHASING_${eventType}`,
      'purchase',
      purchaseId,
      metadata,
      manager,
    );
  }

  private async hydrateSummaries(
    manager: EntityManager,
    tenantId: string,
    purchases: Purchase[],
  ): Promise<PurchaseSummaryDto[]> {
    if (!purchases.length) return [];

    const purchaseIds = purchases.map((p) => p.id);
    const actorIds = Array.from(
      new Set(purchases.map((p) => p.createdByUserId)),
    );

    const [actorsMap, lineAggs, destRows, orderNumbersMap] = await Promise.all([
      this.loadActorsMap(manager, actorIds),
      manager
        .createQueryBuilder(PurchaseLine, 'l')
        .select('l."purchaseId"', 'purchaseId')
        .addSelect('COUNT(*)::int', 'linesCount')
        .addSelect('COALESCE(SUM(l.quantity), 0)::text', 'totalUnits')
        .addSelect(
          'COALESCE(SUM(l."receivedQuantity"), 0)::text',
          'receivedUnits',
        )
        .where(
          'l."tenantId" = :tenantId AND l."purchaseId" IN (:...purchaseIds)',
          { tenantId, purchaseIds },
        )
        .groupBy('l."purchaseId"')
        .getRawMany<{
          purchaseId: string;
          linesCount: number;
          totalUnits: string;
          receivedUnits: string;
        }>(),
      manager
        .createQueryBuilder(PurchaseLine, 'l')
        .distinct(true)
        .select('l."purchaseId"', 'purchaseId')
        .addSelect('l.destination', 'destination')
        .where(
          'l."tenantId" = :tenantId AND l."purchaseId" IN (:...purchaseIds)',
          { tenantId, purchaseIds },
        )
        .getRawMany<{
          purchaseId: string;
          destination: PurchaseDestination;
        }>(),
      this.operations.loadAssociatedOrderNumbersMap(
        manager,
        tenantId,
        purchaseIds,
      ),
    ]);

    const aggMap = new Map(lineAggs.map((a) => [a.purchaseId, a]));
    const destMap = new Map<string, PurchaseDestination[]>();
    for (const row of destRows) {
      const list = destMap.get(row.purchaseId) ?? [];
      list.push(row.destination);
      destMap.set(row.purchaseId, list);
    }

    return purchases.map((p) => {
      const agg = aggMap.get(p.id);
      return {
        id: p.id,
        tenantId: p.tenantId,
        purchaseNumber: p.purchaseNumber,
        supplierId: p.supplierId,
        supplierName: p.supplierNameSnapshot,
        supplierDocument: p.supplierDocumentSnapshot,
        branchId: p.branchId,
        branchName: p.branchNameSnapshot,
        purchaseDate: p.purchaseDate,
        supplierReference: p.supplierReference,
        currencyId: p.currencyId,
        currencyCode: p.currencyCode,
        baseCurrencyId: p.baseCurrencyId,
        baseCurrencyCode: p.baseCurrencyCode,
        exchangeRateId: p.exchangeRateId,
        exchangeRateValue: p.exchangeRateValue,
        exchangeRateDate: p.exchangeRateDate,
        exchangeRateSource: p.exchangeRateSource,
        status: p.status,
        receptionStatus: p.receptionStatus,
        paymentStatus: p.paymentStatus,
        defaultDestination: p.defaultDestination,
        destinations: destMap.get(p.id) ?? [p.defaultDestination],
        associatedOrderNumbers: orderNumbersMap.get(p.id) ?? [],
        subtotalAmount: p.subtotalAmount,
        lineDiscountsTotal: p.lineDiscountsTotal,
        purchaseDiscountAmount: p.purchaseDiscountAmount,
        discountAmount: p.discountAmount,
        totalAmount: p.totalAmount,
        baseTotalAmount: p.baseTotalAmount,
        paidAmount: p.paidAmount,
        balanceAmount: p.balanceAmount,
        linesCount: Number(agg?.linesCount ?? 0),
        totalUnits: this.trimQuantity(agg?.totalUnits ?? '0'),
        receivedUnits: this.trimQuantity(agg?.receivedUnits ?? '0'),
        confirmedAt: p.confirmedAt,
        cancelledAt: p.cancelledAt,
        createdBy: this.actorOrFallback(actorsMap, p.createdByUserId),
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
      };
    });
  }

  private async hydrateDetail(
    manager: EntityManager,
    tenantId: string,
    purchase: Purchase,
  ): Promise<PurchaseDetailDto> {
    const [summaries, lines, events] = await Promise.all([
      this.hydrateSummaries(manager, tenantId, [purchase]),
      manager.getRepository(PurchaseLine).find({
        where: { tenantId, purchaseId: purchase.id },
        order: { lineNumber: 'ASC' },
      }),
      manager.getRepository(PurchaseEvent).find({
        where: { tenantId, purchaseId: purchase.id },
        order: { createdAt: 'DESC' },
      }),
    ]);

    const eventActorIds = Array.from(new Set(events.map((e) => e.actorUserId)));
    const actorsMap = await this.loadActorsMap(manager, eventActorIds);
    const allocations = await this.operations.loadAllocationsForPurchase(
      manager,
      tenantId,
      purchase.id,
      lines,
    );
    const receptions = await this.operations.loadReceptionsForPurchase(
      manager,
      tenantId,
      purchase.id,
    );
    const payments = await this.payments.loadPaymentsForPurchase(
      manager,
      tenantId,
      purchase.id,
    );
    const unitConvs = await this.operations.loadLineBaseConversionsMap(
      manager,
      tenantId,
      lines,
    );

    const lineDtos: PurchaseLineResponseDto[] = lines.map((l) => {
      const conv = unitConvs.get(l.id) ?? null;
      return {
        id: l.id,
        lineNumber: l.lineNumber,
        itemType: l.itemType,
        lineKind: l.lineKind,
        productId: l.productId,
        variantId: l.variantId,
        productCodeSnapshot: l.productCodeSnapshot,
        descriptionSnapshot: l.descriptionSnapshot,
        variantLabelSnapshot: l.variantLabelSnapshot,
        skuSnapshot: l.skuSnapshot,
        inventoryControlSnapshot: l.inventoryControlSnapshot,
        unitOfMeasureId: l.unitOfMeasureId,
        unitSymbolSnapshot: l.unitSymbolSnapshot,
        unitNameSnapshot: l.unitNameSnapshot,
        baseUnitSymbol: conv?.baseUnitSymbol ?? null,
        baseUnitFactor: conv?.factorFormatted ?? null,
        baseQuantity: conv?.baseQuantityFormatted ?? null,
        quantity: this.trimQuantity(l.quantity),
        receivedQuantity: this.trimQuantity(l.receivedQuantity),
        assignedQuantity: this.trimQuantity(l.assignedQuantity),
        unitPrice: l.unitPrice,
        lineDiscountAmount: l.lineDiscountAmount,
        lineSubtotal: l.lineSubtotal,
        baseLineSubtotal: l.baseLineSubtotal,
        destination: l.destination,
        notes: l.notes,
      };
    });

    const eventDtos: PurchaseEventResponseDto[] = events.map((e) => ({
      id: e.id,
      eventType: e.eventType,
      actor: this.actorOrFallback(actorsMap, e.actorUserId),
      summary: e.summary,
      metadata: e.metadata,
      createdAt: e.createdAt,
    }));

    return {
      ...summaries[0],
      notes: purchase.notes,
      cancellationReason: purchase.cancellationReason,
      lines: lineDtos,
      allocations,
      receptions,
      payments,
      events: eventDtos,
    };
  }

  private async resolveExchangeRateSnapshot(
    manager: EntityManager,
    tenant: Tenant,
    currencyId: string,
    purchaseDate: string,
    manualRateRaw?: string | null,
    manualDateRaw?: string | null,
  ): Promise<{
    baseCurrencyId: string | null;
    baseCurrencyCode: string | null;
    exchangeRateId: string | null;
    exchangeRateValue: string | null;
    exchangeRateDate: Date | null;
    exchangeRateSource: string | null;
  }> {
    const baseCurrencyId = tenant.baseCurrencyId ?? null;
    const baseCurrency = baseCurrencyId
      ? await manager
          .getRepository(Currency)
          .findOne({ where: { id: baseCurrencyId } })
      : null;

    if (baseCurrency && baseCurrency.id === currencyId) {
      return {
        baseCurrencyId: baseCurrency.id,
        baseCurrencyCode: baseCurrency.code,
        exchangeRateId: null,
        exchangeRateValue: '1.00000000',
        exchangeRateDate: new Date(`${purchaseDate}T12:00:00.000Z`),
        exchangeRateSource: 'BASE',
      };
    }

    if (
      manualRateRaw !== undefined &&
      manualRateRaw !== null &&
      manualRateRaw.trim() !== ''
    ) {
      const parsed = parsePositiveExchangeRate(manualRateRaw);
      const effectiveDate = manualDateRaw
        ? new Date(manualDateRaw)
        : new Date(`${purchaseDate}T12:00:00.000Z`);
      if (!Number.isFinite(+effectiveDate)) {
        throw new BadRequestException(
          'La fecha de tasa de cambio no es válida',
        );
      }
      return {
        baseCurrencyId: baseCurrency?.id ?? null,
        baseCurrencyCode: baseCurrency?.code ?? null,
        exchangeRateId: null,
        exchangeRateValue: parsed.formatted,
        exchangeRateDate: effectiveDate,
        exchangeRateSource: 'MANUAL_OVERRIDE',
      };
    }

    if (!baseCurrency) {
      return {
        baseCurrencyId: null,
        baseCurrencyCode: null,
        exchangeRateId: null,
        exchangeRateValue: null,
        exchangeRateDate: null,
        exchangeRateSource: null,
      };
    }

    const asOfIso = `${purchaseDate}T23:59:59.999Z`;
    const candidates = await manager.query<
      Array<{
        sourceCurrencyId: string;
        targetCurrencyId: string;
        provider: Provider;
        captureMethod: CaptureMethod;
      }>
    >(
      'SELECT "sourceCurrencyId", "targetCurrencyId", provider, "captureMethod" ' +
        'FROM tenant_exchange_rates ' +
        'WHERE "tenantId" = $1 AND "effectiveAt" <= $2 ' +
        'AND (("sourceCurrencyId" = $3 AND "targetCurrencyId" = $4) ' +
        '  OR ("sourceCurrencyId" = $4 AND "targetCurrencyId" = $3)) ' +
        'ORDER BY "effectiveAt" DESC, revision DESC LIMIT 1',
      [tenant.id, asOfIso, currencyId, baseCurrency.id],
    );

    if (!candidates.length) {
      return {
        baseCurrencyId: baseCurrency.id,
        baseCurrencyCode: baseCurrency.code,
        exchangeRateId: null,
        exchangeRateValue: null,
        exchangeRateDate: null,
        exchangeRateSource: null,
      };
    }

    const latest = candidates[0];
    const strategy =
      latest.sourceCurrencyId.toLowerCase() === currencyId.toLowerCase()
        ? 'direct'
        : 'inverse';

    const resolved = await this.exchangeRates.resolve(
      tenant.id,
      {
        sourceCurrencyId: currencyId,
        targetCurrencyId: baseCurrency.id,
        provider: latest.provider,
        captureMethod: latest.captureMethod,
        strategy,
        at: asOfIso,
      },
      manager,
    );

    if (resolved.status !== 'available') {
      return {
        baseCurrencyId: baseCurrency.id,
        baseCurrencyCode: baseCurrency.code,
        exchangeRateId: null,
        exchangeRateValue: null,
        exchangeRateDate: null,
        exchangeRateSource: null,
      };
    }

    const trimmedRate = this.roundDecimalString(resolved.rate, 8);
    const ref = resolved.references[0];
    return {
      baseCurrencyId: baseCurrency.id,
      baseCurrencyCode: baseCurrency.code,
      exchangeRateId: ref?.id ?? null,
      exchangeRateValue: trimmedRate,
      exchangeRateDate: ref?.effectiveAt
        ? new Date(ref.effectiveAt)
        : new Date(asOfIso),
      exchangeRateSource: `${latest.provider}_${latest.captureMethod}`,
    };
  }

  private async loadActorsMap(
    manager: EntityManager,
    userIds: string[],
  ): Promise<Map<string, PurchaseActorDto>> {
    const map = new Map<string, PurchaseActorDto>();
    if (!userIds.length) return map;
    const users = await manager.getRepository(User).find({
      where: { id: In(userIds) },
    });
    for (const u of users) {
      const fullName =
        `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim() || u.email;
      const parts = fullName.split(/\s+/).filter(Boolean);
      const initials =
        parts.length >= 2
          ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
          : fullName.slice(0, 2).toUpperCase();
      map.set(u.id, {
        id: u.id,
        fullName,
        initials,
        email: u.email,
      });
    }
    return map;
  }

  private actorOrFallback(
    map: Map<string, PurchaseActorDto>,
    userId: string,
  ): PurchaseActorDto {
    return (
      map.get(userId) ?? {
        id: userId,
        fullName: 'Usuario histórico',
        initials: 'UH',
        email: '',
      }
    );
  }

  private normalizeDateOnly(
    raw: string | null | undefined,
    label: string,
  ): string | null {
    if (!raw) return null;
    const trimmed = raw.trim();
    const match = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
    if (!match) {
      throw new BadRequestException(`${label} no tiene un formato válido`);
    }
    return match[1];
  }

  private trimQuantity(raw: string): string {
    const num = String(raw).trim();
    if (!num.includes('.')) return num;
    return num.replace(/\.?0+$/, '') || '0';
  }

  private roundDecimalString(raw: string, decimals: number): string {
    const clean = raw.trim().replace(',', '.');
    const [intPart, fracPart = ''] = clean.split('.');
    return `${intPart}.${fracPart.slice(0, decimals).padEnd(decimals, '0')}`;
  }

  private async requirePurchase(
    manager: EntityManager,
    tenantId: string,
    purchaseId: string,
    forUpdate = false,
  ): Promise<Purchase> {
    const qb = manager
      .createQueryBuilder(Purchase, 'p')
      .where('p.id = :purchaseId AND p."tenantId" = :tenantId', {
        purchaseId,
        tenantId,
      });
    if (forUpdate) {
      qb.setLock('pessimistic_write');
    }
    const found = await qb.getOne();
    if (!found) {
      throw new NotFoundException('Compra no encontrada en la empresa activa');
    }
    return found;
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
    const tenant = await manager
      .getRepository(Tenant)
      .findOne({ where: { id: tenantId } });
    if (!tenant || tenant.status !== TenantStatus.ACTIVE) {
      throw new ForbiddenException('La empresa seleccionada no está activa');
    }
    return tenant;
  }
}
