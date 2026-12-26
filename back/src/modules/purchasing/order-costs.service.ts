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
import {
  normalizeMultilineOptionalText,
  normalizeOptionalText,
} from '../commercial/commercial-normalization';
import {
  convertMoneyByRate,
  formatMoney,
  formatScaledBigInt,
  parseNonNegativeMoney,
  parsePositiveExchangeRate,
} from '../commercial/order-decimal';
import { Order, OrderLine, OrderStatus } from '../commercial/order.entity';
import {
  OrderPayment,
  OrderPaymentRecordStatus,
} from '../commercial/order-operations.entity';
import { AuditService } from '../tenants/audit.service';
import {
  TENANT_PERMISSION_MATRIX,
  TenantAuthorizationService,
  TenantPermission,
} from '../tenants/tenant-authorization.service';
import { Tenant, TenantStatus } from '../tenants/tenant.entity';
import { User } from '../tenants/user.entity';
import {
  Expense,
  ExpenseCategory,
  ExpenseScope,
  ExpenseStatus,
} from './expense-payment.entity';
import {
  CreateOrderCostDto,
  OrderCostCurrencyOptionDto,
  OrderCostCurrencyTotalsDto,
  OrderCostItemDto,
  OrderCostListQueryDto,
  OrderCostRealSourceOptionDto,
  OrderCostSummaryDto,
  OrderCostsWorkspaceDto,
  OrderProfitabilityBreakdownItemDto,
  OrderProfitabilityConversionTraceDto,
  OrderProfitabilityDto,
  OrderProfitabilityQueryDto,
  ProfitabilityCompletenessStatus,
  ProfitabilityMarginStatus,
  ReplaceOrderCostDto,
  ResolveOrderCostRateQueryDto,
  ResolvedOrderCostRateDto,
  UpdateOrderCostDto,
  VoidOrderCostDto,
} from './order-cost.dto';
import {
  OrderCost,
  OrderCostClass,
  OrderCostPrecision,
  OrderCostReplacementKind,
  OrderCostSourceKind,
  OrderCostStatus,
  OrderCostType,
} from './order-cost.entity';
import { PurchaseOrderAllocation } from './purchase-operations.entity';
import { PurchaseActorDto } from './purchase.dto';
import {
  Purchase,
  PurchaseLine,
  PurchaseLineKind,
  PurchaseStatus,
} from './purchase.entity';

const RATE_FACTOR = 100000000n; // 10^8

function divideMoneyByRate(amountScaled: bigint, rateString: string): string {
  const rate = parsePositiveExchangeRate(rateString);
  const numerator = amountScaled * RATE_FACTOR;
  const half = rate.scaled / 2n;
  const converted = (numerator + half) / rate.scaled;
  return formatMoney(converted);
}

function divideRates(numeratorRate: string, denominatorRate: string): string {
  const num = parsePositiveExchangeRate(numeratorRate);
  const den = parsePositiveExchangeRate(denominatorRate);
  const scaled = (num.scaled * RATE_FACTOR + den.scaled / 2n) / den.scaled;
  return formatScaledBigInt(scaled, 8);
}

function invertRate(rateString: string): string {
  const rate = parsePositiveExchangeRate(rateString);
  const scaled = (RATE_FACTOR * RATE_FACTOR + rate.scaled / 2n) / rate.scaled;
  return formatScaledBigInt(scaled, 8);
}

function mapExpenseCategoryToCostType(category: ExpenseCategory): {
  costClass: OrderCostClass;
  costType: OrderCostType;
} {
  switch (category) {
    case ExpenseCategory.PACKAGING:
      return {
        costClass: OrderCostClass.DIRECT,
        costType: OrderCostType.PACKAGING,
      };
    case ExpenseCategory.EXTERNAL_SERVICES:
      return {
        costClass: OrderCostClass.DIRECT,
        costType: OrderCostType.EXTERNAL_SERVICES,
      };
    case ExpenseCategory.TRANSPORT:
      return {
        costClass: OrderCostClass.DIRECT,
        costType: OrderCostType.TRANSPORT,
      };
    case ExpenseCategory.INK:
    case ExpenseCategory.CONSUMABLES:
      return {
        costClass: OrderCostClass.INDIRECT,
        costType: OrderCostType.CONSUMABLES,
      };
    case ExpenseCategory.ELECTRICITY:
    case ExpenseCategory.RENT:
    case ExpenseCategory.MAINTENANCE:
    case ExpenseCategory.ADVERTISING:
      return {
        costClass: OrderCostClass.INDIRECT,
        costType: OrderCostType.INDIRECT_OVERHEAD,
      };
    default:
      return {
        costClass: OrderCostClass.DIRECT,
        costType: OrderCostType.OTHER,
      };
  }
}

function computeMarginPercent(
  profitScaled: bigint,
  saleScaled: bigint,
): string {
  const negative = profitScaled < 0n;
  const absProfit = negative ? -profitScaled : profitScaled;
  const pctScaled = (absProfit * 10000n + saleScaled / 2n) / saleScaled;
  return formatScaledBigInt(negative ? -pctScaled : pctScaled, 2);
}

const COST_TYPE_LABELS: Record<OrderCostType, string> = {
  [OrderCostType.MATERIALS]: 'Materiales',
  [OrderCostType.EXTERNAL_SERVICES]: 'Servicios externos',
  [OrderCostType.LABOR]: 'Mano de obra',
  [OrderCostType.PACKAGING]: 'Empaques',
  [OrderCostType.CONSUMABLES]: 'Consumibles',
  [OrderCostType.STOCK_USAGE]: 'Consumo de stock',
  [OrderCostType.INDIRECT_OVERHEAD]: 'Costos indirectos',
  [OrderCostType.TRANSPORT]: 'Transporte / envíos',
  [OrderCostType.OTHER]: 'Otros',
};

const ORIGIN_LABELS: Record<string, string> = {
  PURCHASE_ALLOCATION: 'Compras asignadas',
  EXPENSE: 'Gastos directos',
  MANUAL: 'Costos manuales',
  STOCK_MANUAL: 'Consumo stock (manual)',
};

function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

@Injectable()
export class OrderCostsService {
  constructor(
    private readonly database: DataSource,
    private readonly authorization: TenantAuthorizationService,
    private readonly audit: AuditService,
    private readonly exchangeRates: ExchangeRatesService,
  ) {}

  async getWorkspace(
    userId: string,
    tenantId: string | undefined,
    orderId: string,
    query: OrderCostListQueryDto,
  ): Promise<OrderCostsWorkspaceDto> {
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

      const order = await this.requireOrder(manager, tenant.id, orderId);
      const orderLines = await manager.getRepository(OrderLine).find({
        where: { tenantId: tenant.id, orderId: order.id },
        order: { lineNumber: 'ASC' },
      });
      const currencies = await this.loadEnabledCurrencies(
        manager,
        tenant,
        order,
      );
      const unified = await this.loadUnifiedOrderCosts(manager, tenant, order);

      const summary = this.buildSummary(
        unified.allItems,
        order.currencyCode,
        order.baseCurrencyCode,
      );

      const replaceableEstimates = unified.allItems
        .filter(
          (i) =>
            (i.origin === 'MANUAL' || i.origin === 'STOCK_MANUAL') &&
            i.status === OrderCostStatus.ACTIVE &&
            i.precision === OrderCostPrecision.ESTIMATED,
        )
        .map((i) => ({
          id: i.id,
          concept: i.concept,
          currencyCode: i.currencyCode,
          amount: i.amount,
          orderCurrencyAmount: i.orderCurrencyAmount,
        }));

      const realSourceOptions: OrderCostRealSourceOptionDto[] = unified.allItems
        .filter(
          (i) =>
            (i.origin === 'PURCHASE_ALLOCATION' || i.origin === 'EXPENSE') &&
            i.status === OrderCostStatus.ACTIVE,
        )
        .map((i) => ({
          kind:
            i.origin === 'PURCHASE_ALLOCATION'
              ? 'PURCHASE_ALLOCATION'
              : 'EXPENSE',
          id: i.id,
          label: `${i.originLabel} · ${i.concept}`,
          currencyCode: i.currencyCode,
          amount: i.amount,
        }));

      // Aplicar filtros para el listado paginado (sin alterar los totales del summary)
      const searchQ = query.search ? normalizeSearch(query.search) : '';
      const filtered = unified.allItems.filter((item) => {
        if (!query.includeInactive && item.status !== OrderCostStatus.ACTIVE) {
          return false;
        }
        if (
          query.origin &&
          query.origin !== 'ALL' &&
          item.origin !== query.origin
        ) {
          return false;
        }
        if (
          query.costClass &&
          query.costClass !== 'ALL' &&
          String(item.costClass) !== query.costClass
        ) {
          return false;
        }
        if (
          query.precision &&
          query.precision !== 'ALL' &&
          String(item.precision) !== query.precision
        ) {
          return false;
        }
        if (searchQ) {
          const hay = normalizeSearch(
            `${item.concept} ${item.originLabel} ${item.referenceNumber ?? ''} ${item.notes ?? ''} ${item.currencyCode}`,
          );
          if (!hay.includes(searchQ)) return false;
        }
        return true;
      });

      const page = query.page ?? 1;
      const pageSize = query.pageSize ?? 20;
      const total = filtered.length;
      const totalPages = Math.max(1, Math.ceil(total / pageSize));
      const safePage = Math.min(page, totalPages);
      const start = (safePage - 1) * pageSize;
      const pagedItems = filtered.slice(start, start + pageSize);

      return {
        order: {
          id: order.id,
          orderNumber: order.orderNumber,
          status: order.status,
          orderDate: order.orderDate,
          currencyId: order.currencyId,
          currencyCode: order.currencyCode,
          totalAmount: order.totalAmount,
          baseCurrencyCode: order.baseCurrencyCode,
          baseTotalAmount: order.baseTotalAmount,
          exchangeRateValue: order.exchangeRateValue,
          lines: orderLines.map((l) => ({
            id: l.id,
            lineNumber: l.lineNumber,
            label: `${l.productNameSnapshot}${l.variantLabelSnapshot ? ' · ' + l.variantLabelSnapshot : ''}`,
            quantity: l.quantity,
          })),
        },
        canManage,
        summary,
        items: pagedItems,
        total,
        page: safePage,
        pageSize,
        totalPages,
        replaceableEstimates,
        realSourceOptions,
        currencies,
      };
    });
  }

  async getProfitability(
    userId: string,
    tenantId: string | undefined,
    orderId: string,
    query: OrderProfitabilityQueryDto,
  ): Promise<OrderProfitabilityDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_VIEW,
      );
      const order = await this.requireOrder(manager, tenant.id, orderId);
      const orderLines = await manager.getRepository(OrderLine).find({
        where: { tenantId: tenant.id, orderId: order.id },
      });
      const postedPaymentsCount = await manager
        .getRepository(OrderPayment)
        .count({
          where: {
            tenantId: tenant.id,
            orderId: order.id,
            status: OrderPaymentRecordStatus.POSTED,
          },
        });
      const unified = await this.loadUnifiedOrderCosts(manager, tenant, order);
      const summary = this.buildSummary(
        unified.allItems,
        order.currencyCode,
        order.baseCurrencyCode,
      );

      const canAnalyzeInBaseCurrency = Boolean(
        order.baseCurrencyCode &&
        order.baseCurrencyCode !== order.currencyCode &&
        order.exchangeRateValue &&
        order.baseTotalAmount !== null,
      );

      const analysisCurrencyMode: 'ORDER' | 'BASE' =
        query.analysisCurrency === 'BASE' && canAnalyzeInBaseCurrency
          ? 'BASE'
          : 'ORDER';
      const analysisCurrencyCode =
        analysisCurrencyMode === 'BASE'
          ? order.baseCurrencyCode!
          : order.currencyCode;

      const toAnalysisOrderAmount = (raw: string): bigint => {
        const parsed = parseNonNegativeMoney(raw);
        if (analysisCurrencyMode === 'ORDER') return parsed.scaled;
        const converted = convertMoneyByRate(
          parsed.scaled,
          order.exchangeRateValue!,
        );
        return parseNonNegativeMoney(converted).scaled;
      };

      const grossSubtotalScaled = toAnalysisOrderAmount(order.subtotalAmount);
      const discountScaled = toAnalysisOrderAmount(order.discountAmount);
      const netSaleScaled =
        analysisCurrencyMode === 'BASE' && order.baseTotalAmount !== null
          ? parseNonNegativeMoney(order.baseTotalAmount).scaled
          : parseNonNegativeMoney(order.totalAmount).scaled;
      const collectedScaled = toAnalysisOrderAmount(order.paidAmount);
      const clientBalanceScaled = toAnalysisOrderAmount(order.balanceAmount);

      const selectedCostTotals =
        analysisCurrencyMode === 'BASE' && summary.baseCurrencyTotals
          ? summary.baseCurrencyTotals
          : summary.orderCurrencyTotals;

      const realCostScaled = parseNonNegativeMoney(
        selectedCostTotals.realAmount,
      ).scaled;
      const estimatedCostScaled = parseNonNegativeMoney(
        selectedCostTotals.estimatedAmount,
      ).scaled;
      const totalCostScaled = parseNonNegativeMoney(
        selectedCostTotals.totalAmount,
      ).scaled;
      const unconvertedCostsCount = selectedCostTotals.unconvertedCount;

      let completenessStatus: ProfitabilityCompletenessStatus;
      let isProvisional: boolean;
      let statusNotice: string | null = null;

      if (summary.activeCount === 0) {
        completenessStatus = 'NO_COSTS';
        isProvisional = true;
        statusNotice =
          'Este pedido aún no tiene costos registrados. No se asume costo cero: registra compras asignadas, gastos directos o costos manuales para conocer su utilidad real.';
      } else if (unconvertedCostsCount > 0) {
        completenessStatus = 'INCOMPLETE_CONVERSION';
        isProvisional = true;
        statusNotice = `Existen ${unconvertedCostsCount} costo(s) sin tasa histórica hacia ${analysisCurrencyCode}. No se suman monedas heterogéneas sin conversión explícita.`;
      } else if (summary.hasEstimatedCosts) {
        completenessStatus = 'PROVISIONAL';
        isProvisional = true;
        statusNotice = `Rentabilidad provisional: existen ${summary.estimatedCount} costo(s) estimado(s) por ${selectedCostTotals.estimatedAmount} ${analysisCurrencyCode} pendientes de confirmación o sustitución por costo real.`;
      } else {
        completenessStatus = 'CONFIRMED';
        isProvisional = false;
        statusNotice =
          order.status === OrderStatus.CANCELLED
            ? 'Pedido cancelado: cifras conservadas solo para referencia histórica.'
            : null;
      }

      const canComputeProfit =
        completenessStatus === 'CONFIRMED' ||
        completenessStatus === 'PROVISIONAL';

      const totalCostAmount = canComputeProfit
        ? formatMoney(totalCostScaled)
        : null;
      const profitScaled = canComputeProfit
        ? netSaleScaled - totalCostScaled
        : null;
      const profitAmount =
        profitScaled !== null ? formatMoney(profitScaled) : null;

      let marginPercent: string | null = null;
      let marginApplicable = false;
      let marginLabel = 'Incompleto (sin costos)';
      let marginStatus: ProfitabilityMarginStatus = 'INCOMPLETE';

      if (!canComputeProfit) {
        marginLabel =
          completenessStatus === 'NO_COSTS'
            ? 'Pendiente (sin costos registrados)'
            : 'Incompleto (faltan tasas)';
        marginStatus = 'INCOMPLETE';
      } else if (netSaleScaled <= 0n) {
        marginApplicable = false;
        marginPercent = null;
        marginLabel = 'No aplicable (venta en 0,00)';
        marginStatus =
          profitScaled !== null && profitScaled < 0n
            ? 'NEGATIVE'
            : 'NOT_APPLICABLE';
      } else {
        marginApplicable = true;
        marginPercent = computeMarginPercent(profitScaled!, netSaleScaled);
        marginLabel = `${marginPercent.replace('.', ',')} %`;
        if (profitScaled! > 0n) marginStatus = 'POSITIVE';
        else if (profitScaled! < 0n) marginStatus = 'NEGATIVE';
        else marginStatus = 'BREAK_EVEN';
      }

      let realCostSharePercent: string | null = null;
      let estimatedCostSharePercent: string | null = null;
      let profitSharePercent: string | null = null;

      if (canComputeProfit && netSaleScaled > 0n) {
        realCostSharePercent = computeMarginPercent(
          realCostScaled,
          netSaleScaled,
        );
        estimatedCostSharePercent = computeMarginPercent(
          estimatedCostScaled,
          netSaleScaled,
        );
        profitSharePercent = computeMarginPercent(profitScaled!, netSaleScaled);
      }

      // Desglose por tipo y por origen (solo activos convertibles a moneda de análisis)
      const activeItems = unified.allItems.filter(
        (i) => i.status === OrderCostStatus.ACTIVE,
      );
      const getItemAnalysisAmount = (item: OrderCostItemDto): bigint | null => {
        if (analysisCurrencyMode === 'BASE') {
          const val =
            item.currencyCode === analysisCurrencyCode
              ? item.amount
              : item.baseAmount;
          return val !== null ? parseNonNegativeMoney(val).scaled : null;
        }
        return item.orderCurrencyAmount !== null
          ? parseNonNegativeMoney(item.orderCurrencyAmount).scaled
          : null;
      };

      const typeMap = new Map<
        string,
        {
          label: string;
          count: number;
          total: bigint;
          real: bigint;
          est: bigint;
        }
      >();
      const originMap = new Map<
        string,
        {
          label: string;
          count: number;
          total: bigint;
          real: bigint;
          est: bigint;
        }
      >();

      for (const item of activeItems) {
        const amt = getItemAnalysisAmount(item);
        if (amt === null) continue;

        const tBucket = typeMap.get(item.costType) ?? {
          label: COST_TYPE_LABELS[item.costType] ?? item.costType,
          count: 0,
          total: 0n,
          real: 0n,
          est: 0n,
        };
        tBucket.count += 1;
        tBucket.total += amt;
        if (item.precision === OrderCostPrecision.REAL) tBucket.real += amt;
        else tBucket.est += amt;
        typeMap.set(item.costType, tBucket);

        const oBucket = originMap.get(item.origin) ?? {
          label: ORIGIN_LABELS[item.origin] ?? item.origin,
          count: 0,
          total: 0n,
          real: 0n,
          est: 0n,
        };
        oBucket.count += 1;
        oBucket.total += amt;
        if (item.precision === OrderCostPrecision.REAL) oBucket.real += amt;
        else oBucket.est += amt;
        originMap.set(item.origin, oBucket);
      }

      const toBreakdown = (
        map: Map<
          string,
          {
            label: string;
            count: number;
            total: bigint;
            real: bigint;
            est: bigint;
          }
        >,
      ): OrderProfitabilityBreakdownItemDto[] =>
        Array.from(map.entries())
          .sort(([, a], [, b]) =>
            b.total > a.total ? 1 : b.total < a.total ? -1 : 0,
          )
          .map(([key, b]) => ({
            key,
            label: b.label,
            count: b.count,
            amount: formatMoney(b.total),
            realAmount: formatMoney(b.real),
            estimatedAmount: formatMoney(b.est),
            shareOfSalePercent:
              netSaleScaled > 0n
                ? computeMarginPercent(b.total, netSaleScaled)
                : null,
          }));

      // Trazabilidad explícita de tasas históricas utilizadas
      const conversionTrace: OrderProfitabilityConversionTraceDto[] = [];
      if (order.baseCurrencyCode && order.exchangeRateValue) {
        conversionTrace.push({
          label: `Snapshot del pedido ${order.orderNumber}`,
          sourceCurrencyCode: order.currencyCode,
          targetCurrencyCode: order.baseCurrencyCode,
          rateValue: order.exchangeRateValue,
          rateDate: order.exchangeRateDate
            ? order.exchangeRateDate.toISOString()
            : null,
          rateSource: order.exchangeRateSource,
        });
      }
      for (const item of activeItems) {
        if (item.currencyCode !== analysisCurrencyCode) {
          conversionTrace.push({
            label: `${item.originLabel} · ${item.concept}`,
            sourceCurrencyCode: item.currencyCode,
            targetCurrencyCode: analysisCurrencyCode,
            rateValue:
              analysisCurrencyMode === 'BASE'
                ? item.exchangeRateValue
                : item.orderExchangeRateValue,
            rateDate: item.exchangeRateDate,
            rateSource: item.exchangeRateSource,
          });
        }
      }

      const totalUnitsNum = orderLines.reduce(
        (acc, l) => acc + (Number(l.quantity) || 0),
        0,
      );

      return {
        orderId: order.id,
        orderNumber: order.orderNumber,
        orderStatus: order.status,
        orderDate: this.toDateOnlyString(order.orderDate),
        linesCount: orderLines.length,
        totalUnits: String(totalUnitsNum),
        analysisCurrencyMode,
        analysisCurrencyCode,
        orderCurrencyCode: order.currencyCode,
        baseCurrencyCode: order.baseCurrencyCode,
        canAnalyzeInBaseCurrency,
        completenessStatus,
        isProvisional,
        statusNotice,
        grossSubtotalAmount: formatMoney(grossSubtotalScaled),
        discountAmount: formatMoney(discountScaled),
        netSaleAmount: formatMoney(netSaleScaled),
        collectedAmount: formatMoney(collectedScaled),
        clientBalanceAmount: formatMoney(clientBalanceScaled),
        postedPaymentsCount,
        activeCostsCount: summary.activeCount,
        realCostsCount: summary.realCount,
        estimatedCostsCount: summary.estimatedCount,
        replacedCostsCount: summary.replacedCount,
        unconvertedCostsCount,
        realCostAmount: selectedCostTotals.realAmount,
        estimatedCostAmount: selectedCostTotals.estimatedAmount,
        directCostAmount: selectedCostTotals.directAmount,
        indirectCostAmount: selectedCostTotals.indirectAmount,
        totalCostAmount,
        profitAmount,
        marginPercent,
        marginApplicable,
        marginLabel,
        marginStatus,
        realCostSharePercent,
        estimatedCostSharePercent,
        profitSharePercent,
        breakdownByType: toBreakdown(typeMap),
        breakdownByOrigin: toBreakdown(originMap),
        totalsByOriginalCurrency: summary.totalsByCurrency,
        conversionTrace,
      };
    });
  }

  async resolveRate(
    userId: string,
    tenantId: string | undefined,
    orderId: string,
    query: ResolveOrderCostRateQueryDto,
  ): Promise<ResolvedOrderCostRateDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_VIEW,
      );
      const order = await this.requireOrder(manager, tenant.id, orderId);
      const currency = await this.requireEnabledCurrency(
        manager,
        tenant.id,
        query.currencyId,
      );
      const costDate =
        this.normalizeDateOnly(query.costDate, 'La fecha del costo') ??
        new Date().toISOString().slice(0, 10);

      const rateInfo = await this.resolveCurrencyConversion(
        manager,
        tenant,
        order,
        currency,
        costDate,
        null,
        null,
      );

      return {
        baseCurrencyCode: rateInfo.baseCurrencyCode,
        exchangeRateValue: rateInfo.exchangeRateValue,
        exchangeRateDate: rateInfo.exchangeRateDate
          ? rateInfo.exchangeRateDate.toISOString()
          : null,
        exchangeRateSource: rateInfo.exchangeRateSource,
        orderCurrencyCode: order.currencyCode,
        orderExchangeRateValue: rateInfo.orderExchangeRateValue,
      };
    });
  }

  async create(
    userId: string,
    tenantId: string | undefined,
    orderId: string,
    dto: CreateOrderCostDto,
  ): Promise<OrderCostItemDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_MANAGE,
      );
      const order = await this.requireOrder(manager, tenant.id, orderId);

      const concept = normalizeOptionalText(dto.concept);
      if (!concept) {
        throw new BadRequestException('El concepto del costo es obligatorio');
      }
      const notes = normalizeMultilineOptionalText(dto.notes);

      await this.assertNotDuplicatingLinkedDocument(
        manager,
        tenant.id,
        order.id,
        `${concept} ${notes ?? ''}`,
      );

      let orderLineId: string | null = null;
      if (dto.orderLineId) {
        const line = await manager.getRepository(OrderLine).findOne({
          where: {
            id: dto.orderLineId,
            tenantId: tenant.id,
            orderId: order.id,
          },
        });
        if (!line) {
          throw new BadRequestException(
            'La línea del pedido indicada no pertenece a este pedido',
          );
        }
        orderLineId = line.id;
      }

      const amountParsed = parseNonNegativeMoney(dto.amount, 'El importe');
      if (amountParsed.scaled <= 0n) {
        throw new BadRequestException('El importe debe ser mayor que cero');
      }

      const currency = await this.requireEnabledCurrency(
        manager,
        tenant.id,
        dto.currencyId,
      );
      const costDate =
        this.normalizeDateOnly(dto.costDate, 'La fecha del costo') ??
        new Date().toISOString().slice(0, 10);

      const conversion = await this.resolveCurrencyConversion(
        manager,
        tenant,
        order,
        currency,
        costDate,
        dto.exchangeRateValue ?? null,
        dto.orderExchangeRateValue ?? null,
      );

      const baseAmount = conversion.exchangeRateValue
        ? convertMoneyByRate(amountParsed.scaled, conversion.exchangeRateValue)
        : null;

      const orderCurrencyAmount = this.computeOrderCurrencyAmount(
        amountParsed.scaled,
        currency.code,
        order.currencyCode,
        conversion.orderExchangeRateValue,
        baseAmount,
        order.baseCurrencyCode,
        order.exchangeRateValue,
      );

      const sourceKind =
        dto.sourceKind ??
        (dto.costType === OrderCostType.STOCK_USAGE
          ? OrderCostSourceKind.STOCK_MANUAL
          : OrderCostSourceKind.MANUAL);

      let replacedEstimate: OrderCost | null = null;
      if (dto.replaceEstimatedCostId) {
        if (dto.precision !== OrderCostPrecision.REAL) {
          throw new BadRequestException(
            'Solo un costo real puede sustituir un costo estimado',
          );
        }
        replacedEstimate = await manager.getRepository(OrderCost).findOne({
          where: {
            id: dto.replaceEstimatedCostId,
            tenantId: tenant.id,
            orderId: order.id,
          },
        });
        if (!replacedEstimate) {
          throw new NotFoundException(
            'El costo estimado a sustituir no existe en este pedido',
          );
        }
        if (
          replacedEstimate.precision !== OrderCostPrecision.ESTIMATED ||
          replacedEstimate.status !== OrderCostStatus.ACTIVE
        ) {
          throw new BadRequestException(
            'Solo se puede sustituir un costo estimado activo',
          );
        }
      }

      const repo = manager.getRepository(OrderCost);
      const saved = await repo.save(
        repo.create({
          tenantId: tenant.id,
          orderId: order.id,
          orderLineId,
          concept,
          costClass: dto.costClass,
          costType: dto.costType,
          precision: dto.precision,
          sourceKind,
          status: OrderCostStatus.ACTIVE,
          costDate,
          currencyId: currency.id,
          currencyCode: currency.code,
          amount: amountParsed.formatted,
          baseCurrencyId: conversion.baseCurrencyId,
          baseCurrencyCode: conversion.baseCurrencyCode,
          exchangeRateId: conversion.exchangeRateId,
          exchangeRateValue: conversion.exchangeRateValue,
          exchangeRateDate: conversion.exchangeRateDate,
          exchangeRateSource: conversion.exchangeRateSource,
          baseAmount,
          orderCurrencyCode: order.currencyCode,
          orderExchangeRateValue: conversion.orderExchangeRateValue,
          orderCurrencyAmount,
          notes,
          createdByUserId: userId,
          updatedByUserId: userId,
        }),
      );

      if (replacedEstimate) {
        replacedEstimate.status = OrderCostStatus.REPLACED;
        replacedEstimate.replacedByKind = OrderCostReplacementKind.MANUAL_COST;
        replacedEstimate.replacedById = saved.id;
        replacedEstimate.replacedAt = new Date();
        replacedEstimate.replacedByUserId = userId;
        replacedEstimate.replacementNotes = `Sustituido por costo real manual: ${saved.concept}`;
        replacedEstimate.updatedByUserId = userId;
        await repo.save(replacedEstimate);

        await this.audit.log(
          tenant.id,
          userId,
          'order_cost.replaced',
          'OrderCost',
          replacedEstimate.id,
          {
            orderId: order.id,
            orderNumber: order.orderNumber,
            replacedByKind: OrderCostReplacementKind.MANUAL_COST,
            replacedById: saved.id,
          },
          manager,
        );
      }

      await this.audit.log(
        tenant.id,
        userId,
        'order_cost.created',
        'OrderCost',
        saved.id,
        {
          orderId: order.id,
          orderNumber: order.orderNumber,
          concept: saved.concept,
          costClass: saved.costClass,
          costType: saved.costType,
          precision: saved.precision,
          sourceKind: saved.sourceKind,
          currencyCode: saved.currencyCode,
          amount: saved.amount,
          orderCurrencyAmount: saved.orderCurrencyAmount,
          replacedEstimatedCostId: replacedEstimate?.id ?? null,
        },
        manager,
      );

      const unified = await this.loadUnifiedOrderCosts(manager, tenant, order);
      const found = unified.allItems.find((i) => i.id === saved.id);
      if (!found) {
        throw new NotFoundException('No se pudo cargar el costo recién creado');
      }
      return found;
    });
  }

  async update(
    userId: string,
    tenantId: string | undefined,
    orderId: string,
    costId: string,
    dto: UpdateOrderCostDto,
  ): Promise<OrderCostItemDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_MANAGE,
      );
      const order = await this.requireOrder(manager, tenant.id, orderId);
      const repo = manager.getRepository(OrderCost);
      const existing = await repo.findOne({
        where: { id: costId, tenantId: tenant.id, orderId: order.id },
      });
      if (!existing) {
        throw new NotFoundException('Costo manual no encontrado en el pedido');
      }
      if (existing.status !== OrderCostStatus.ACTIVE) {
        throw new BadRequestException(
          'Solo se pueden editar costos manuales activos',
        );
      }

      const nextConcept =
        dto.concept !== undefined
          ? normalizeOptionalText(dto.concept)
          : existing.concept;
      if (!nextConcept) {
        throw new BadRequestException('El concepto del costo es obligatorio');
      }
      const nextNotes =
        dto.notes !== undefined
          ? normalizeMultilineOptionalText(dto.notes)
          : existing.notes;

      await this.assertNotDuplicatingLinkedDocument(
        manager,
        tenant.id,
        order.id,
        `${nextConcept} ${nextNotes ?? ''}`,
      );

      let nextOrderLineId = existing.orderLineId;
      if (dto.orderLineId !== undefined) {
        if (!dto.orderLineId) {
          nextOrderLineId = null;
        } else {
          const line = await manager.getRepository(OrderLine).findOne({
            where: {
              id: dto.orderLineId,
              tenantId: tenant.id,
              orderId: order.id,
            },
          });
          if (!line) {
            throw new BadRequestException(
              'La línea del pedido indicada no pertenece a este pedido',
            );
          }
          nextOrderLineId = line.id;
        }
      }

      const nextAmount =
        dto.amount !== undefined
          ? parseNonNegativeMoney(dto.amount, 'El importe')
          : parseNonNegativeMoney(existing.amount, 'El importe');
      if (nextAmount.scaled <= 0n) {
        throw new BadRequestException('El importe debe ser mayor que cero');
      }

      const nextCostDate =
        dto.costDate !== undefined
          ? (this.normalizeDateOnly(dto.costDate, 'La fecha del costo') ??
            existing.costDate)
          : existing.costDate;

      const currencyChanged =
        dto.currencyId !== undefined && dto.currencyId !== existing.currencyId;
      const rateChanged =
        dto.exchangeRateValue !== undefined ||
        dto.orderExchangeRateValue !== undefined ||
        dto.costDate !== undefined;

      const currency = currencyChanged
        ? await this.requireEnabledCurrency(manager, tenant.id, dto.currencyId!)
        : await manager.getRepository(Currency).findOneByOrFail({
            id: existing.currencyId,
          });

      if (currencyChanged || rateChanged) {
        const conversion = await this.resolveCurrencyConversion(
          manager,
          tenant,
          order,
          currency,
          nextCostDate,
          dto.exchangeRateValue ?? null,
          dto.orderExchangeRateValue ?? null,
        );
        existing.currencyId = currency.id;
        existing.currencyCode = currency.code;
        existing.baseCurrencyId = conversion.baseCurrencyId;
        existing.baseCurrencyCode = conversion.baseCurrencyCode;
        existing.exchangeRateId = conversion.exchangeRateId;
        existing.exchangeRateValue = conversion.exchangeRateValue;
        existing.exchangeRateDate = conversion.exchangeRateDate;
        existing.exchangeRateSource = conversion.exchangeRateSource;
        existing.orderExchangeRateValue = conversion.orderExchangeRateValue;
      }

      existing.concept = nextConcept;
      existing.orderLineId = nextOrderLineId;
      existing.costClass = dto.costClass ?? existing.costClass;
      existing.costType = dto.costType ?? existing.costType;
      existing.precision = dto.precision ?? existing.precision;
      existing.sourceKind =
        dto.sourceKind ??
        (existing.costType === OrderCostType.STOCK_USAGE
          ? OrderCostSourceKind.STOCK_MANUAL
          : existing.sourceKind);
      existing.costDate = nextCostDate;
      existing.amount = nextAmount.formatted;
      existing.baseAmount = existing.exchangeRateValue
        ? convertMoneyByRate(nextAmount.scaled, existing.exchangeRateValue)
        : null;
      existing.orderCurrencyAmount = this.computeOrderCurrencyAmount(
        nextAmount.scaled,
        existing.currencyCode,
        order.currencyCode,
        existing.orderExchangeRateValue,
        existing.baseAmount,
        order.baseCurrencyCode,
        order.exchangeRateValue,
      );
      existing.notes = nextNotes;
      existing.updatedByUserId = userId;

      const saved = await repo.save(existing);

      await this.audit.log(
        tenant.id,
        userId,
        'order_cost.updated',
        'OrderCost',
        saved.id,
        {
          orderId: order.id,
          orderNumber: order.orderNumber,
          concept: saved.concept,
          precision: saved.precision,
          amount: saved.amount,
          currencyCode: saved.currencyCode,
        },
        manager,
      );

      const unified = await this.loadUnifiedOrderCosts(manager, tenant, order);
      const found = unified.allItems.find((i) => i.id === saved.id);
      if (!found) {
        throw new NotFoundException('No se pudo cargar el costo actualizado');
      }
      return found;
    });
  }

  async replaceEstimate(
    userId: string,
    tenantId: string | undefined,
    orderId: string,
    costId: string,
    dto: ReplaceOrderCostDto,
  ): Promise<OrderCostItemDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_MANAGE,
      );
      const order = await this.requireOrder(manager, tenant.id, orderId);
      const repo = manager.getRepository(OrderCost);

      const estimate = await repo.findOne({
        where: { id: costId, tenantId: tenant.id, orderId: order.id },
      });
      if (!estimate) {
        throw new NotFoundException(
          'Costo estimado no encontrado en el pedido',
        );
      }
      if (
        estimate.precision !== OrderCostPrecision.ESTIMATED ||
        estimate.status !== OrderCostStatus.ACTIVE
      ) {
        throw new BadRequestException(
          'Solo se pueden sustituir costos estimados que estén activos',
        );
      }

      let targetId: string;
      let autoNote: string;

      if (
        dto.replacementKind === OrderCostReplacementKind.PURCHASE_ALLOCATION
      ) {
        if (!dto.replacementId) {
          throw new BadRequestException(
            'Debes seleccionar la asignación de compra real que sustituye este estimado',
          );
        }
        const alloc = await manager
          .createQueryBuilder(PurchaseOrderAllocation, 'a')
          .innerJoin(
            Purchase,
            'p',
            'p.id = a."purchaseId" AND p."tenantId" = a."tenantId"',
          )
          .select('a.id', 'id')
          .addSelect('p."purchaseNumber"', 'purchaseNumber')
          .addSelect('p.status', 'purchaseStatus')
          .where(
            'a.id = :id AND a."tenantId" = :tenantId AND a."orderId" = :orderId',
            { id: dto.replacementId, tenantId: tenant.id, orderId: order.id },
          )
          .getRawOne<{
            id: string;
            purchaseNumber: string;
            purchaseStatus: PurchaseStatus;
          }>();
        if (!alloc || alloc.purchaseStatus === PurchaseStatus.CANCELLED) {
          throw new BadRequestException(
            'La compra asignada seleccionada no está activa en este pedido',
          );
        }
        targetId = alloc.id;
        autoNote = `Sustituido por compra asignada ${alloc.purchaseNumber}`;
      } else if (dto.replacementKind === OrderCostReplacementKind.EXPENSE) {
        if (!dto.replacementId) {
          throw new BadRequestException(
            'Debes seleccionar el gasto directo real que sustituye este estimado',
          );
        }
        const expense = await manager.getRepository(Expense).findOne({
          where: {
            id: dto.replacementId,
            tenantId: tenant.id,
            orderId: order.id,
            scope: ExpenseScope.ORDER,
            status: ExpenseStatus.POSTED,
          },
        });
        if (!expense) {
          throw new BadRequestException(
            'El gasto directo seleccionado no está vigente en este pedido',
          );
        }
        targetId = expense.id;
        autoNote = `Sustituido por gasto directo ${expense.expenseNumber}`;
      } else {
        // MANUAL_COST: o bien apunta a un costo real manual existente, o bien crea uno nuevo en la misma transacción
        if (dto.replacementId) {
          if (dto.replacementId === estimate.id) {
            throw new BadRequestException(
              'Un costo estimado no puede sustituirse por sí mismo',
            );
          }
          const realManual = await repo.findOne({
            where: {
              id: dto.replacementId,
              tenantId: tenant.id,
              orderId: order.id,
              precision: OrderCostPrecision.REAL,
              status: OrderCostStatus.ACTIVE,
            },
          });
          if (!realManual) {
            throw new BadRequestException(
              'El costo real manual seleccionado no está activo en este pedido',
            );
          }
          targetId = realManual.id;
          autoNote = `Sustituido por costo real manual: ${realManual.concept}`;
        } else {
          if (!dto.amount) {
            throw new BadRequestException(
              'Indica el importe real para registrar el costo sustituto',
            );
          }
          const amountParsed = parseNonNegativeMoney(dto.amount, 'El importe');
          if (amountParsed.scaled <= 0n) {
            throw new BadRequestException(
              'El importe real debe ser mayor que cero',
            );
          }
          const nextCurrencyId = dto.currencyId ?? estimate.currencyId;
          const currency = await this.requireEnabledCurrency(
            manager,
            tenant.id,
            nextCurrencyId,
          );
          const costDate =
            this.normalizeDateOnly(dto.costDate, 'La fecha del costo') ??
            new Date().toISOString().slice(0, 10);
          const concept =
            normalizeOptionalText(dto.concept) ?? estimate.concept;
          const conversion = await this.resolveCurrencyConversion(
            manager,
            tenant,
            order,
            currency,
            costDate,
            dto.exchangeRateValue ?? null,
            dto.orderExchangeRateValue ?? null,
          );
          const baseAmount = conversion.exchangeRateValue
            ? convertMoneyByRate(
                amountParsed.scaled,
                conversion.exchangeRateValue,
              )
            : null;
          const orderCurrencyAmount = this.computeOrderCurrencyAmount(
            amountParsed.scaled,
            currency.code,
            order.currencyCode,
            conversion.orderExchangeRateValue,
            baseAmount,
            order.baseCurrencyCode,
            order.exchangeRateValue,
          );
          const newReal = await repo.save(
            repo.create({
              tenantId: tenant.id,
              orderId: order.id,
              orderLineId: estimate.orderLineId,
              concept,
              costClass: dto.costClass ?? estimate.costClass,
              costType: dto.costType ?? estimate.costType,
              precision: OrderCostPrecision.REAL,
              sourceKind: estimate.sourceKind,
              status: OrderCostStatus.ACTIVE,
              costDate,
              currencyId: currency.id,
              currencyCode: currency.code,
              amount: amountParsed.formatted,
              baseCurrencyId: conversion.baseCurrencyId,
              baseCurrencyCode: conversion.baseCurrencyCode,
              exchangeRateId: conversion.exchangeRateId,
              exchangeRateValue: conversion.exchangeRateValue,
              exchangeRateDate: conversion.exchangeRateDate,
              exchangeRateSource: conversion.exchangeRateSource,
              baseAmount,
              orderCurrencyCode: order.currencyCode,
              orderExchangeRateValue: conversion.orderExchangeRateValue,
              orderCurrencyAmount,
              notes:
                normalizeMultilineOptionalText(dto.notes) ?? estimate.notes,
              createdByUserId: userId,
              updatedByUserId: userId,
            }),
          );
          targetId = newReal.id;
          autoNote = `Sustituido por costo real manual: ${newReal.concept}`;
        }
      }

      estimate.status = OrderCostStatus.REPLACED;
      estimate.replacedByKind = dto.replacementKind;
      estimate.replacedById = targetId;
      estimate.replacedAt = new Date();
      estimate.replacedByUserId = userId;
      estimate.replacementNotes =
        normalizeMultilineOptionalText(dto.notes) ?? autoNote;
      estimate.updatedByUserId = userId;
      await repo.save(estimate);

      await this.audit.log(
        tenant.id,
        userId,
        'order_cost.replaced',
        'OrderCost',
        estimate.id,
        {
          orderId: order.id,
          orderNumber: order.orderNumber,
          replacedByKind: dto.replacementKind,
          replacedById: targetId,
        },
        manager,
      );

      const unified = await this.loadUnifiedOrderCosts(manager, tenant, order);
      const found = unified.allItems.find((i) => i.id === estimate.id);
      if (!found) {
        throw new NotFoundException('No se pudo cargar el costo sustituido');
      }
      return found;
    });
  }

  async voidCost(
    userId: string,
    tenantId: string | undefined,
    orderId: string,
    costId: string,
    dto: VoidOrderCostDto,
  ): Promise<OrderCostItemDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_MANAGE,
      );
      const order = await this.requireOrder(manager, tenant.id, orderId);
      const reason = normalizeOptionalText(dto.reason);
      if (!reason) {
        throw new BadRequestException(
          'Debes indicar el motivo para anular el costo manual',
        );
      }

      const repo = manager.getRepository(OrderCost);
      const existing = await repo.findOne({
        where: { id: costId, tenantId: tenant.id, orderId: order.id },
      });
      if (!existing) {
        throw new NotFoundException('Costo manual no encontrado en el pedido');
      }
      if (existing.status !== OrderCostStatus.ACTIVE) {
        throw new BadRequestException(
          'Solo se pueden anular costos manuales activos',
        );
      }

      existing.status = OrderCostStatus.VOIDED;
      existing.voidedAt = new Date();
      existing.voidedByUserId = userId;
      existing.voidReason = reason;
      existing.updatedByUserId = userId;
      await repo.save(existing);

      await this.audit.log(
        tenant.id,
        userId,
        'order_cost.voided',
        'OrderCost',
        existing.id,
        {
          orderId: order.id,
          orderNumber: order.orderNumber,
          reason,
        },
        manager,
      );

      const unified = await this.loadUnifiedOrderCosts(manager, tenant, order);
      const found = unified.allItems.find((i) => i.id === existing.id);
      if (!found) {
        throw new NotFoundException('No se pudo cargar el costo anulado');
      }
      return found;
    });
  }

  // ===== Agregación interna reutilizable (también consumida por Ola 5 Rentabilidad) =====

  async loadUnifiedOrderCosts(
    manager: EntityManager,
    tenant: Tenant,
    order: Order,
  ): Promise<{ allItems: OrderCostItemDto[] }> {
    const allocRows = await manager
      .createQueryBuilder(PurchaseOrderAllocation, 'a')
      .innerJoin(
        Purchase,
        'p',
        'p.id = a."purchaseId" AND p."tenantId" = a."tenantId"',
      )
      .innerJoin(
        PurchaseLine,
        'pl',
        'pl.id = a."purchaseLineId" AND pl."tenantId" = a."tenantId"',
      )
      .select('a.id', 'id')
      .addSelect('a."purchaseId"', 'purchaseId')
      .addSelect('a."orderLineId"', 'orderLineId')
      .addSelect('a.quantity', 'quantity')
      .addSelect('a."baseQuantity"', 'baseQuantity')
      .addSelect('a."allocatedAmount"', 'allocatedAmount')
      .addSelect('a."baseAllocatedAmount"', 'baseAllocatedAmount')
      .addSelect('a."currencyCode"', 'currencyCode')
      .addSelect('a."baseCurrencyCode"', 'baseCurrencyCode')
      .addSelect('a.notes', 'notes')
      .addSelect('a."createdByUserId"', 'createdByUserId')
      .addSelect('a."createdAt"', 'createdAt')
      .addSelect('p."purchaseNumber"', 'purchaseNumber')
      .addSelect('p."purchaseDate"', 'purchaseDate')
      .addSelect('p."currencyId"', 'currencyId')
      .addSelect('p."exchangeRateValue"', 'exchangeRateValue')
      .addSelect('p."exchangeRateDate"', 'exchangeRateDate')
      .addSelect('p."exchangeRateSource"', 'exchangeRateSource')
      .addSelect('pl."descriptionSnapshot"', 'descriptionSnapshot')
      .addSelect('pl."variantLabelSnapshot"', 'variantLabelSnapshot')
      .addSelect('pl."unitSymbolSnapshot"', 'unitSymbolSnapshot')
      .addSelect('pl."lineKind"', 'lineKind')
      .where(
        'a."tenantId" = :tenantId AND a."orderId" = :orderId AND p.status <> :cancelled',
        {
          tenantId: tenant.id,
          orderId: order.id,
          cancelled: PurchaseStatus.CANCELLED,
        },
      )
      .orderBy('a."createdAt"', 'DESC')
      .getRawMany<{
        id: string;
        purchaseId: string;
        orderLineId: string | null;
        quantity: string;
        baseQuantity: string | null;
        allocatedAmount: string;
        baseAllocatedAmount: string | null;
        currencyCode: string;
        baseCurrencyCode: string | null;
        notes: string | null;
        createdByUserId: string;
        createdAt: Date;
        purchaseNumber: string;
        purchaseDate: string | Date;
        currencyId: string;
        exchangeRateValue: string | null;
        exchangeRateDate: Date | null;
        exchangeRateSource: string | null;
        descriptionSnapshot: string;
        variantLabelSnapshot: string | null;
        unitSymbolSnapshot: string;
        lineKind: PurchaseLineKind;
      }>();

    const expenseRows = await manager.getRepository(Expense).find({
      where: {
        tenantId: tenant.id,
        orderId: order.id,
        scope: ExpenseScope.ORDER,
        status: ExpenseStatus.POSTED,
      },
      order: { expenseDate: 'DESC', createdAt: 'DESC' },
    });

    const manualRows = await manager.getRepository(OrderCost).find({
      where: { tenantId: tenant.id, orderId: order.id },
      order: { costDate: 'DESC', createdAt: 'DESC' },
    });

    const orderLines = await manager.getRepository(OrderLine).find({
      where: { tenantId: tenant.id, orderId: order.id },
    });

    const userIds = new Set<string>();
    for (const a of allocRows) userIds.add(a.createdByUserId);
    for (const e of expenseRows) userIds.add(e.createdByUserId);
    for (const m of manualRows) userIds.add(m.createdByUserId);
    const actorsMap = await this.loadActorsMap(manager, Array.from(userIds));

    const orderLineLabelMap = new Map<string, string>(
      orderLines.map((l) => [
        l.id,
        `L${l.lineNumber} · ${l.productNameSnapshot}${l.variantLabelSnapshot ? ' (' + l.variantLabelSnapshot + ')' : ''}`,
      ]),
    );

    const purchaseLabelByAllocId = new Map<string, string>(
      allocRows.map((a) => [a.id, `Compra ${a.purchaseNumber}`]),
    );
    const expenseLabelById = new Map<string, string>(
      expenseRows.map((e) => [e.id, `Gasto ${e.expenseNumber}`]),
    );
    const manualLabelById = new Map<string, string>(
      manualRows.map((m) => [m.id, `Costo real: ${m.concept}`]),
    );

    const items: OrderCostItemDto[] = [];

    for (const a of allocRows) {
      const amountParsed = parseNonNegativeMoney(a.allocatedAmount);
      const orderCurrencyAmount = this.computeOrderCurrencyAmount(
        amountParsed.scaled,
        a.currencyCode,
        order.currencyCode,
        null,
        a.baseAllocatedAmount,
        order.baseCurrencyCode,
        order.exchangeRateValue,
      );
      const orderCrossRate = this.computeEffectiveCrossRate(
        a.currencyCode,
        order.currencyCode,
        a.exchangeRateValue,
        order.baseCurrencyCode,
        order.exchangeRateValue,
      );
      const qtyLabel = a.baseQuantity
        ? `${this.trimQuantity(a.baseQuantity)} ud`
        : `${this.trimQuantity(a.quantity)} ${a.unitSymbolSnapshot}`;
      const concept = `${qtyLabel} · ${a.descriptionSnapshot}${a.variantLabelSnapshot ? ' (' + a.variantLabelSnapshot + ')' : ''}`;

      items.push({
        id: a.id,
        origin: 'PURCHASE_ALLOCATION',
        originLabel: `Compra ${a.purchaseNumber}`,
        referenceNumber: a.purchaseNumber,
        referenceId: a.purchaseId,
        referenceRoute: `/compras/${a.purchaseId}`,
        concept,
        orderLineId: a.orderLineId,
        orderLineLabel: a.orderLineId
          ? (orderLineLabelMap.get(a.orderLineId) ?? null)
          : null,
        costClass: OrderCostClass.DIRECT,
        costType:
          a.lineKind === PurchaseLineKind.SERVICE
            ? OrderCostType.EXTERNAL_SERVICES
            : OrderCostType.MATERIALS,
        precision: OrderCostPrecision.REAL,
        status: OrderCostStatus.ACTIVE,
        costDate: this.toDateOnlyString(a.purchaseDate),
        currencyId: a.currencyId,
        currencyCode: a.currencyCode,
        amount: amountParsed.formatted,
        exchangeRateValue: a.exchangeRateValue,
        exchangeRateDate: a.exchangeRateDate
          ? new Date(a.exchangeRateDate).toISOString()
          : null,
        exchangeRateSource: a.exchangeRateSource,
        baseCurrencyCode: a.baseCurrencyCode,
        baseAmount: a.baseAllocatedAmount,
        orderCurrencyCode: order.currencyCode,
        orderExchangeRateValue: orderCrossRate,
        orderCurrencyAmount,
        editable: false,
        replacedByKind: null,
        replacedById: null,
        replacedByLabel: null,
        replacedAt: null,
        replacementNotes: null,
        voidedAt: null,
        voidReason: null,
        notes: a.notes,
        createdBy: actorsMap.get(a.createdByUserId) ?? null,
        createdAt: new Date(a.createdAt).toISOString(),
      });
    }

    for (const e of expenseRows) {
      const amountParsed = parseNonNegativeMoney(e.amount);
      const orderCurrencyAmount = this.computeOrderCurrencyAmount(
        amountParsed.scaled,
        e.currencyCode,
        order.currencyCode,
        null,
        e.baseAmount,
        order.baseCurrencyCode,
        order.exchangeRateValue,
      );
      const orderCrossRate = this.computeEffectiveCrossRate(
        e.currencyCode,
        order.currencyCode,
        e.exchangeRateValue,
        order.baseCurrencyCode,
        order.exchangeRateValue,
      );
      const mapped = mapExpenseCategoryToCostType(e.category);

      items.push({
        id: e.id,
        origin: 'EXPENSE',
        originLabel: `Gasto ${e.expenseNumber}`,
        referenceNumber: e.expenseNumber,
        referenceId: e.id,
        referenceRoute: `/compras/gastos`,
        concept: e.concept,
        orderLineId: null,
        orderLineLabel: null,
        costClass: mapped.costClass,
        costType: mapped.costType,
        precision: OrderCostPrecision.REAL,
        status: OrderCostStatus.ACTIVE,
        costDate: e.expenseDate,
        currencyId: e.currencyId,
        currencyCode: e.currencyCode,
        amount: amountParsed.formatted,
        exchangeRateValue: e.exchangeRateValue,
        exchangeRateDate: e.exchangeRateDate
          ? e.exchangeRateDate.toISOString()
          : null,
        exchangeRateSource: e.exchangeRateSource,
        baseCurrencyCode: e.baseCurrencyCode,
        baseAmount: e.baseAmount,
        orderCurrencyCode: order.currencyCode,
        orderExchangeRateValue: orderCrossRate,
        orderCurrencyAmount,
        editable: false,
        replacedByKind: null,
        replacedById: null,
        replacedByLabel: null,
        replacedAt: null,
        replacementNotes: null,
        voidedAt: null,
        voidReason: null,
        notes: e.notes,
        createdBy: actorsMap.get(e.createdByUserId) ?? null,
        createdAt: e.createdAt.toISOString(),
      });
    }

    for (const m of manualRows) {
      let replacedByLabel: string | null = null;
      if (m.replacedByKind && m.replacedById) {
        if (m.replacedByKind === OrderCostReplacementKind.PURCHASE_ALLOCATION) {
          replacedByLabel =
            purchaseLabelByAllocId.get(m.replacedById) ?? 'Compra asignada';
        } else if (m.replacedByKind === OrderCostReplacementKind.EXPENSE) {
          replacedByLabel =
            expenseLabelById.get(m.replacedById) ?? 'Gasto directo';
        } else {
          replacedByLabel =
            manualLabelById.get(m.replacedById) ?? 'Costo real manual';
        }
      }

      items.push({
        id: m.id,
        origin:
          m.sourceKind === OrderCostSourceKind.STOCK_MANUAL
            ? 'STOCK_MANUAL'
            : 'MANUAL',
        originLabel:
          m.sourceKind === OrderCostSourceKind.STOCK_MANUAL
            ? 'Consumo stock (manual)'
            : 'Registro manual',
        referenceNumber: null,
        referenceId: null,
        referenceRoute: null,
        concept: m.concept,
        orderLineId: m.orderLineId,
        orderLineLabel: m.orderLineId
          ? (orderLineLabelMap.get(m.orderLineId) ?? null)
          : null,
        costClass: m.costClass,
        costType: m.costType,
        precision: m.precision,
        status: m.status,
        costDate: m.costDate,
        currencyId: m.currencyId,
        currencyCode: m.currencyCode,
        amount: m.amount,
        exchangeRateValue: m.exchangeRateValue,
        exchangeRateDate: m.exchangeRateDate
          ? m.exchangeRateDate.toISOString()
          : null,
        exchangeRateSource: m.exchangeRateSource,
        baseCurrencyCode: m.baseCurrencyCode,
        baseAmount: m.baseAmount,
        orderCurrencyCode: m.orderCurrencyCode,
        orderExchangeRateValue: m.orderExchangeRateValue,
        orderCurrencyAmount: m.orderCurrencyAmount,
        editable: m.status === OrderCostStatus.ACTIVE,
        replacedByKind: m.replacedByKind,
        replacedById: m.replacedById,
        replacedByLabel,
        replacedAt: m.replacedAt ? m.replacedAt.toISOString() : null,
        replacementNotes: m.replacementNotes,
        voidedAt: m.voidedAt ? m.voidedAt.toISOString() : null,
        voidReason: m.voidReason,
        notes: m.notes,
        createdBy: actorsMap.get(m.createdByUserId) ?? null,
        createdAt: m.createdAt.toISOString(),
      });
    }

    // Orden estable: activos primero (más recientes arriba), luego sustituidos/anulados
    const statusRank: Record<OrderCostStatus, number> = {
      [OrderCostStatus.ACTIVE]: 0,
      [OrderCostStatus.REPLACED]: 1,
      [OrderCostStatus.VOIDED]: 2,
    };
    items.sort((a, b) => {
      const sr = statusRank[a.status] - statusRank[b.status];
      if (sr !== 0) return sr;
      if (a.costDate !== b.costDate)
        return b.costDate.localeCompare(a.costDate);
      return b.createdAt.localeCompare(a.createdAt);
    });

    return { allItems: items };
  }

  buildSummary(
    allItems: OrderCostItemDto[],
    orderCurrencyCode: string,
    baseCurrencyCode: string | null,
  ): OrderCostSummaryDto {
    const active = allItems.filter((i) => i.status === OrderCostStatus.ACTIVE);
    const replacedCount = allItems.filter(
      (i) => i.status === OrderCostStatus.REPLACED,
    ).length;
    const voidedCount = allItems.filter(
      (i) => i.status === OrderCostStatus.VOIDED,
    ).length;

    const realCount = active.filter(
      (i) => i.precision === OrderCostPrecision.REAL,
    ).length;
    const estimatedCount = active.filter(
      (i) => i.precision === OrderCostPrecision.ESTIMATED,
    ).length;
    const directCount = active.filter(
      (i) => i.costClass === OrderCostClass.DIRECT,
    ).length;
    const indirectCount = active.filter(
      (i) => i.costClass === OrderCostClass.INDIRECT,
    ).length;

    const byCurrencyMap = new Map<
      string,
      {
        total: bigint;
        real: bigint;
        estimated: bigint;
        direct: bigint;
        indirect: bigint;
      }
    >();

    const orderAcc = {
      total: 0n,
      real: 0n,
      estimated: 0n,
      direct: 0n,
      indirect: 0n,
      unconvertedCount: 0,
    };
    const baseAcc = {
      total: 0n,
      real: 0n,
      estimated: 0n,
      direct: 0n,
      indirect: 0n,
      unconvertedCount: 0,
    };

    for (const item of active) {
      const origScaled = parseNonNegativeMoney(item.amount).scaled;
      const curBucket = byCurrencyMap.get(item.currencyCode) ?? {
        total: 0n,
        real: 0n,
        estimated: 0n,
        direct: 0n,
        indirect: 0n,
      };
      curBucket.total += origScaled;
      if (item.precision === OrderCostPrecision.REAL)
        curBucket.real += origScaled;
      else curBucket.estimated += origScaled;
      if (item.costClass === OrderCostClass.DIRECT)
        curBucket.direct += origScaled;
      else curBucket.indirect += origScaled;
      byCurrencyMap.set(item.currencyCode, curBucket);

      if (item.orderCurrencyAmount !== null) {
        const ocScaled = parseNonNegativeMoney(item.orderCurrencyAmount).scaled;
        orderAcc.total += ocScaled;
        if (item.precision === OrderCostPrecision.REAL)
          orderAcc.real += ocScaled;
        else orderAcc.estimated += ocScaled;
        if (item.costClass === OrderCostClass.DIRECT)
          orderAcc.direct += ocScaled;
        else orderAcc.indirect += ocScaled;
      } else {
        orderAcc.unconvertedCount += 1;
      }

      if (baseCurrencyCode) {
        const baseVal =
          item.currencyCode === baseCurrencyCode
            ? item.amount
            : item.baseAmount;
        if (baseVal !== null) {
          const bScaled = parseNonNegativeMoney(baseVal).scaled;
          baseAcc.total += bScaled;
          if (item.precision === OrderCostPrecision.REAL)
            baseAcc.real += bScaled;
          else baseAcc.estimated += bScaled;
          if (item.costClass === OrderCostClass.DIRECT)
            baseAcc.direct += bScaled;
          else baseAcc.indirect += bScaled;
        } else {
          baseAcc.unconvertedCount += 1;
        }
      }
    }

    const totalsByCurrency: OrderCostCurrencyTotalsDto[] = Array.from(
      byCurrencyMap.entries(),
    )
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([code, acc]) => ({
        currencyCode: code,
        totalAmount: formatMoney(acc.total),
        realAmount: formatMoney(acc.real),
        estimatedAmount: formatMoney(acc.estimated),
        directAmount: formatMoney(acc.direct),
        indirectAmount: formatMoney(acc.indirect),
        unconvertedCount: 0,
      }));

    const orderCurrencyTotals: OrderCostCurrencyTotalsDto = {
      currencyCode: orderCurrencyCode,
      totalAmount: formatMoney(orderAcc.total),
      realAmount: formatMoney(orderAcc.real),
      estimatedAmount: formatMoney(orderAcc.estimated),
      directAmount: formatMoney(orderAcc.direct),
      indirectAmount: formatMoney(orderAcc.indirect),
      unconvertedCount: orderAcc.unconvertedCount,
    };

    const baseCurrencyTotals: OrderCostCurrencyTotalsDto | null =
      baseCurrencyCode
        ? {
            currencyCode: baseCurrencyCode,
            totalAmount: formatMoney(baseAcc.total),
            realAmount: formatMoney(baseAcc.real),
            estimatedAmount: formatMoney(baseAcc.estimated),
            directAmount: formatMoney(baseAcc.direct),
            indirectAmount: formatMoney(baseAcc.indirect),
            unconvertedCount: baseAcc.unconvertedCount,
          }
        : null;

    return {
      activeCount: active.length,
      realCount,
      estimatedCount,
      directCount,
      indirectCount,
      replacedCount,
      voidedCount,
      hasEstimatedCosts: estimatedCount > 0,
      totalsByCurrency,
      orderCurrencyTotals,
      baseCurrencyTotals,
    };
  }

  // ===== Helpers internos =====

  private async assertNotDuplicatingLinkedDocument(
    manager: EntityManager,
    tenantId: string,
    orderId: string,
    text: string,
  ): Promise<void> {
    const cmpMatches = Array.from(text.matchAll(/\bCMP-\d+\b/gi)).map((m) =>
      m[0].toUpperCase(),
    );
    if (cmpMatches.length > 0) {
      const existingAlloc = await manager
        .createQueryBuilder(PurchaseOrderAllocation, 'a')
        .innerJoin(
          Purchase,
          'p',
          'p.id = a."purchaseId" AND p."tenantId" = a."tenantId"',
        )
        .select('p."purchaseNumber"', 'purchaseNumber')
        .where(
          'a."tenantId" = :tenantId AND a."orderId" = :orderId AND p.status <> :cancelled AND UPPER(p."purchaseNumber") IN (:...nums)',
          {
            tenantId,
            orderId,
            cancelled: PurchaseStatus.CANCELLED,
            nums: cmpMatches,
          },
        )
        .getRawOne<{ purchaseNumber: string }>();
      if (existingAlloc) {
        throw new BadRequestException(
          `La compra ${existingAlloc.purchaseNumber} ya está vinculada automáticamente a los costos de este pedido. No la registres manualmente para evitar doble cómputo.`,
        );
      }
    }

    const gstMatches = Array.from(text.matchAll(/\bGST-\d+\b/gi)).map((m) =>
      m[0].toUpperCase(),
    );
    if (gstMatches.length > 0) {
      const existingExp = await manager
        .createQueryBuilder(Expense, 'e')
        .select('e."expenseNumber"', 'expenseNumber')
        .where(
          'e."tenantId" = :tenantId AND e."orderId" = :orderId AND e.scope = :scope AND e.status = :status AND UPPER(e."expenseNumber") IN (:...nums)',
          {
            tenantId,
            orderId,
            scope: ExpenseScope.ORDER,
            status: ExpenseStatus.POSTED,
            nums: gstMatches,
          },
        )
        .getRawOne<{ expenseNumber: string }>();
      if (existingExp) {
        throw new BadRequestException(
          `El gasto ${existingExp.expenseNumber} ya está asociado automáticamente a los costos de este pedido. No lo dupliques como costo manual.`,
        );
      }
    }
  }

  private async resolveCurrencyConversion(
    manager: EntityManager,
    tenant: Tenant,
    order: Order,
    currency: Currency,
    costDate: string,
    manualBaseRateRaw: string | null,
    manualOrderRateRaw: string | null,
  ): Promise<{
    baseCurrencyId: string | null;
    baseCurrencyCode: string | null;
    exchangeRateId: string | null;
    exchangeRateValue: string | null;
    exchangeRateDate: Date | null;
    exchangeRateSource: string | null;
    orderExchangeRateValue: string | null;
  }> {
    const baseCurrency = tenant.baseCurrencyId
      ? await manager
          .getRepository(Currency)
          .findOne({ where: { id: tenant.baseCurrencyId } })
      : null;

    let exchangeRateId: string | null = null;
    let exchangeRateValue: string | null = null;
    let exchangeRateDate: Date | null = null;
    let exchangeRateSource: string | null = null;

    if (baseCurrency) {
      if (currency.id === baseCurrency.id) {
        exchangeRateValue = '1.00000000';
        exchangeRateDate = new Date(`${costDate}T12:00:00.000Z`);
        exchangeRateSource = 'BASE_CURRENCY';
      } else if (manualBaseRateRaw && manualBaseRateRaw.trim()) {
        exchangeRateValue = parsePositiveExchangeRate(
          manualBaseRateRaw,
          'La tasa de cambio',
        ).formatted;
        exchangeRateDate = new Date(`${costDate}T12:00:00.000Z`);
        exchangeRateSource = 'MANUAL_OVERRIDE';
      } else {
        const refDate = new Date(`${costDate}T23:59:59.999Z`);
        const resolved = await this.tryResolveRateToBase(
          manager,
          tenant.id,
          currency.id,
          baseCurrency.id,
          refDate,
        );
        if (resolved) {
          exchangeRateId = resolved.id;
          exchangeRateValue = resolved.rate;
          exchangeRateDate = resolved.effectiveAt;
          exchangeRateSource = resolved.source;
        }
      }
    }

    let orderExchangeRateValue: string | null = null;
    if (currency.code === order.currencyCode) {
      orderExchangeRateValue = '1.00000000';
    } else if (manualOrderRateRaw && manualOrderRateRaw.trim()) {
      orderExchangeRateValue = parsePositiveExchangeRate(
        manualOrderRateRaw,
        'La tasa hacia la moneda del pedido',
      ).formatted;
    } else {
      orderExchangeRateValue = this.computeEffectiveCrossRate(
        currency.code,
        order.currencyCode,
        exchangeRateValue,
        order.baseCurrencyCode,
        order.exchangeRateValue,
      );
    }

    return {
      baseCurrencyId: baseCurrency?.id ?? null,
      baseCurrencyCode: baseCurrency?.code ?? null,
      exchangeRateId,
      exchangeRateValue,
      exchangeRateDate,
      exchangeRateSource,
      orderExchangeRateValue,
    };
  }

  private computeEffectiveCrossRate(
    costCurrencyCode: string,
    orderCurrencyCode: string,
    costRateToBase: string | null,
    orderBaseCurrencyCode: string | null,
    orderRateToBase: string | null,
  ): string | null {
    if (costCurrencyCode === orderCurrencyCode) return '1.00000000';
    if (!orderRateToBase) return null;
    if (orderBaseCurrencyCode && costCurrencyCode === orderBaseCurrencyCode) {
      return invertRate(orderRateToBase);
    }
    if (costRateToBase) {
      return divideRates(costRateToBase, orderRateToBase);
    }
    return null;
  }

  private computeOrderCurrencyAmount(
    amountScaled: bigint,
    costCurrencyCode: string,
    orderCurrencyCode: string,
    explicitOrderRate: string | null,
    baseAmount: string | null,
    orderBaseCurrencyCode: string | null,
    orderRateToBase: string | null,
  ): string | null {
    if (costCurrencyCode === orderCurrencyCode) {
      return formatMoney(amountScaled);
    }
    if (explicitOrderRate) {
      return convertMoneyByRate(amountScaled, explicitOrderRate);
    }
    if (
      orderBaseCurrencyCode &&
      costCurrencyCode === orderBaseCurrencyCode &&
      orderRateToBase
    ) {
      return divideMoneyByRate(amountScaled, orderRateToBase);
    }
    if (baseAmount && orderRateToBase) {
      const baseScaled = parseNonNegativeMoney(baseAmount).scaled;
      return divideMoneyByRate(baseScaled, orderRateToBase);
    }
    return null;
  }

  private async tryResolveRateToBase(
    manager: EntityManager,
    tenantId: string,
    sourceCurrencyId: string,
    targetCurrencyId: string,
    at: Date,
  ): Promise<{
    id: string | null;
    rate: string;
    effectiveAt: Date | null;
    source: string;
  } | null> {
    const asOfIso = at.toISOString();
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
      [tenantId, asOfIso, sourceCurrencyId, targetCurrencyId],
    );
    if (!candidates.length) return null;

    const latest = candidates[0];
    const strategy =
      latest.sourceCurrencyId.toLowerCase() === sourceCurrencyId.toLowerCase()
        ? 'direct'
        : 'inverse';

    try {
      const resolved = await this.exchangeRates.resolve(
        tenantId,
        {
          sourceCurrencyId,
          targetCurrencyId,
          provider: latest.provider,
          captureMethod: latest.captureMethod,
          strategy,
          at: asOfIso,
        },
        manager,
      );
      if (resolved.status !== 'available' || !resolved.rate) return null;
      const ref = resolved.references[0];
      return {
        id: ref?.id ?? null,
        rate: this.roundDecimalString(resolved.rate, 8),
        effectiveAt: ref?.effectiveAt ? new Date(ref.effectiveAt) : at,
        source: `${latest.provider}_${latest.captureMethod}`.toUpperCase(),
      };
    } catch {
      return null;
    }
  }

  private roundDecimalString(value: string, maxDecimals: number): string {
    const clean = String(value).trim();
    const [intPart, fracPart = ''] = clean.split('.');
    if (fracPart.length <= maxDecimals) {
      return `${intPart}.${fracPart.padEnd(maxDecimals, '0')}`;
    }
    const kept = fracPart.slice(0, maxDecimals);
    const nextDigit = Number(fracPart[maxDecimals] ?? '0');
    let units = BigInt(intPart + kept);
    if (nextDigit >= 5) units += 1n;
    const factor = 10n ** BigInt(maxDecimals);
    return `${(units / factor).toString()}.${(units % factor)
      .toString()
      .padStart(maxDecimals, '0')}`;
  }

  private async loadEnabledCurrencies(
    manager: EntityManager,
    tenant: Tenant,
    order: Order,
  ): Promise<OrderCostCurrencyOptionDto[]> {
    const rows = await manager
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
      .getRawMany<{ id: string; code: string; name: string; symbol: string }>();

    const today = new Date();
    const out: OrderCostCurrencyOptionDto[] = [];
    for (const r of rows) {
      let rate: string | null = null;
      let rateDate: string | null = null;
      let rateSource: string | null = null;
      if (tenant.baseCurrencyId) {
        if (r.id === tenant.baseCurrencyId) {
          rate = '1.00000000';
          rateDate = today.toISOString();
          rateSource = 'BASE_CURRENCY';
        } else {
          const resolved = await this.tryResolveRateToBase(
            manager,
            tenant.id,
            r.id,
            tenant.baseCurrencyId,
            today,
          );
          if (resolved) {
            rate = resolved.rate;
            rateDate = resolved.effectiveAt
              ? resolved.effectiveAt.toISOString()
              : null;
            rateSource = resolved.source;
          }
        }
      }
      out.push({
        id: r.id,
        code: r.code,
        name: r.name,
        symbol: r.symbol,
        isBase: tenant.baseCurrencyId === r.id,
        isOrderCurrency: order.currencyId === r.id,
        latestRateToBase: rate,
        latestRateDate: rateDate,
        latestRateSource: rateSource,
      });
    }
    return out;
  }

  private async requireEnabledCurrency(
    manager: EntityManager,
    tenantId: string,
    currencyId: string,
  ): Promise<Currency> {
    const enabled = await manager.getRepository(TenantCurrency).findOne({
      where: { tenantId, currencyId, enabled: true },
    });
    if (!enabled) {
      throw new BadRequestException(
        'La moneda seleccionada no está habilitada para la empresa activa',
      );
    }
    const currency = await manager
      .getRepository(Currency)
      .findOne({ where: { id: currencyId } });
    if (!currency) {
      throw new BadRequestException('Moneda no encontrada');
    }
    return currency;
  }

  private async loadActorsMap(
    manager: EntityManager,
    ids: string[],
  ): Promise<Map<string, PurchaseActorDto>> {
    if (!ids.length) return new Map();
    const users = await manager.getRepository(User).find({
      where: { id: In(ids) },
    });
    const map = new Map<string, PurchaseActorDto>();
    for (const u of users) {
      const fullName =
        `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim() || u.email;
      const parts = fullName.split(/\s+/).filter(Boolean);
      const initials =
        parts.length >= 2
          ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
          : fullName.slice(0, 2).toUpperCase();
      map.set(u.id, { id: u.id, fullName, initials, email: u.email });
    }
    return map;
  }

  private toDateOnlyString(raw: string | Date): string {
    if (raw instanceof Date) return raw.toISOString().slice(0, 10);
    return String(raw).slice(0, 10);
  }

  private trimQuantity(raw: string): string {
    if (!raw.includes('.')) return raw;
    return raw.replace(/\.?0+$/, '') || '0';
  }

  private normalizeDateOnly(
    value: string | null | undefined,
    label: string,
  ): string | null {
    if (!value) return null;
    const trimmed = value.trim();
    if (!trimmed) return null;
    const match = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
    if (!match) {
      throw new BadRequestException(`${label} debe tener formato YYYY-MM-DD`);
    }
    return match[1];
  }

  private async requireOrder(
    manager: EntityManager,
    tenantId: string,
    orderId: string,
  ): Promise<Order> {
    const order = await manager.getRepository(Order).findOne({
      where: { id: orderId, tenantId },
    });
    if (!order) {
      throw new NotFoundException('Pedido no encontrado en la empresa activa');
    }
    return order;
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
}
