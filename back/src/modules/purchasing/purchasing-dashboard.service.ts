import {
  BadRequestException,
  ForbiddenException,
  Injectable,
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
  formatMoney,
  parseNonNegativeMoney,
  parsePositiveExchangeRate,
} from '../commercial/order-decimal';
import { Order } from '../commercial/order.entity';
import { Branch } from '../tenants/branch.entity';
import {
  TENANT_PERMISSION_MATRIX,
  TenantAuthorizationService,
  TenantPermission,
} from '../tenants/tenant-authorization.service';
import { Tenant, TenantStatus } from '../tenants/tenant.entity';
import {
  Expense,
  ExpenseScope,
  ExpenseStatus,
  PurchasePayment,
  PurchasePaymentRecordStatus,
} from './expense-payment.entity';
import { PurchaseOrderAllocation } from './purchase-operations.entity';
import {
  PurchasingCurrencyExpenseSummaryDto,
  PurchasingCurrencyPayableSummaryDto,
  PurchasingCurrencyPaymentSummaryDto,
  PurchasingCurrencyPurchaseSummaryDto,
  PurchasingDashboardQueryDto,
  PurchasingDashboardResponseDto,
  PurchasingWeeklySeriesPointDto,
} from './purchase.dto';
import {
  Purchase,
  PurchaseDestination,
  PurchaseLine,
  PurchasePaymentStatus,
  PurchaseReceptionStatus,
  PurchaseStatus,
} from './purchase.entity';

const RATE_FACTOR = 100000000n;

function divideMoneyByRate(amountScaled: bigint, rateString: string): bigint {
  const rate = parsePositiveExchangeRate(rateString);
  const numerator = amountScaled * RATE_FACTOR;
  const half = rate.scaled / 2n;
  return (numerator + half) / rate.scaled;
}

function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

@Injectable()
export class PurchasingDashboardService {
  constructor(
    private readonly database: DataSource,
    private readonly authorization: TenantAuthorizationService,
    private readonly exchangeRates: ExchangeRatesService,
  ) {}

  async getDashboard(
    userId: string,
    tenantId: string | undefined,
    query: PurchasingDashboardQueryDto,
  ): Promise<PurchasingDashboardResponseDto> {
    return this.database.transaction(async (manager) => {
      await this.authorization.requirePermission(
        userId,
        tenantId,
        TenantPermission.OPERATIONS_VIEW,
        manager,
      );
      const tenant = await manager
        .getRepository(Tenant)
        .findOne({ where: { id: tenantId } });
      if (!tenant || tenant.status !== TenantStatus.ACTIVE) {
        throw new ForbiddenException('La empresa seleccionada no está activa');
      }

      const role = await this.authorization.getRole(userId, tenant.id, manager);
      const canManage = TENANT_PERMISSION_MATRIX[role].includes(
        TenantPermission.OPERATIONS_MANAGE,
      );

      const dateFrom = this.normalizeDateOnly(query.dateFrom, 'Fecha desde');
      const dateTo = this.normalizeDateOnly(query.dateTo, 'Fecha hasta');
      if (dateFrom && dateTo && dateFrom > dateTo) {
        throw new BadRequestException(
          'La fecha desde no puede ser posterior a la fecha hasta',
        );
      }

      const [branches, currencyRows] = await Promise.all([
        manager.getRepository(Branch).find({
          where: { tenantId: tenant.id, isActive: true },
          order: { name: 'ASC' },
        }),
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
      ]);

      const baseCurrency =
        currencyRows.find((c) => c.id === tenant.baseCurrencyId) ?? null;
      const defaultCurrency =
        currencyRows.find((c) => c.id === tenant.defaultCurrencyId) ??
        currencyRows.find((c) => c.code === 'USD') ??
        baseCurrency ??
        currencyRows[0] ??
        null;

      const requestedAnalysis = query.analysisCurrencyId
        ? currencyRows.find((c) => c.id === query.analysisCurrencyId)
        : null;
      if (query.analysisCurrencyId && !requestedAnalysis) {
        throw new BadRequestException(
          'La moneda de análisis no está habilitada en la empresa activa',
        );
      }
      const analysisCurrency = requestedAnalysis ?? defaultCurrency;

      // 1. Compras del período (excluye anuladas de KPIs monetarios, conserva conteos)
      const purchasesQb = manager
        .createQueryBuilder(Purchase, 'p')
        .where('p."tenantId" = :tenantId', { tenantId: tenant.id });
      if (query.branchId) {
        purchasesQb.andWhere('p."branchId" = :branchId', {
          branchId: query.branchId,
        });
      }
      if (query.currencyId) {
        purchasesQb.andWhere('p."currencyId" = :currencyId', {
          currencyId: query.currencyId,
        });
      }
      if (dateFrom) {
        purchasesQb.andWhere('p."purchaseDate" >= :dateFrom', { dateFrom });
      }
      if (dateTo) {
        purchasesQb.andWhere('p."purchaseDate" <= :dateTo', { dateTo });
      }
      const periodPurchases = await purchasesQb
        .orderBy('p."purchaseDate"', 'DESC')
        .addOrderBy('p."createdAt"', 'DESC')
        .getMany();

      // 2. Cuentas por pagar abiertas (independiente de rango de fecha salvo sucursal/moneda)
      const openPayablesQb = manager
        .createQueryBuilder(Purchase, 'p')
        .where(
          'p."tenantId" = :tenantId AND p.status = :confirmed AND p."balanceAmount" > 0',
          { tenantId: tenant.id, confirmed: PurchaseStatus.CONFIRMED },
        );
      if (query.branchId) {
        openPayablesQb.andWhere('p."branchId" = :branchId', {
          branchId: query.branchId,
        });
      }
      if (query.currencyId) {
        openPayablesQb.andWhere('p."currencyId" = :currencyId', {
          currencyId: query.currencyId,
        });
      }
      const openPayables = await openPayablesQb
        .orderBy('p."purchaseDate"', 'ASC')
        .addOrderBy('p."createdAt"', 'ASC')
        .getMany();

      // 3. Gastos vigentes del período
      const expensesQb = manager
        .createQueryBuilder(Expense, 'e')
        .where('e."tenantId" = :tenantId AND e.status = :posted', {
          tenantId: tenant.id,
          posted: ExpenseStatus.POSTED,
        });
      if (query.branchId) {
        expensesQb.andWhere('e."branchId" = :branchId', {
          branchId: query.branchId,
        });
      }
      if (query.currencyId) {
        expensesQb.andWhere('e."currencyId" = :currencyId', {
          currencyId: query.currencyId,
        });
      }
      if (dateFrom) {
        expensesQb.andWhere('e."expenseDate" >= :dateFrom', { dateFrom });
      }
      if (dateTo) {
        expensesQb.andWhere('e."expenseDate" <= :dateTo', { dateTo });
      }
      const periodExpenses = await expensesQb
        .orderBy('e."expenseDate"', 'DESC')
        .getMany();

      // 4. Pagos vigentes a proveedores en el período
      const paymentsQb = manager
        .createQueryBuilder(PurchasePayment, 'pp')
        .innerJoin(
          Purchase,
          'p',
          'p.id = pp."purchaseId" AND p."tenantId" = pp."tenantId"',
        )
        .select('pp."currencyCode"', 'currencyCode')
        .addSelect('pp.amount', 'amount')
        .where('pp."tenantId" = :tenantId AND pp.status = :posted', {
          tenantId: tenant.id,
          posted: PurchasePaymentRecordStatus.POSTED,
        });
      if (query.branchId) {
        paymentsQb.andWhere('p."branchId" = :branchId', {
          branchId: query.branchId,
        });
      }
      if (query.currencyId) {
        paymentsQb.andWhere('pp."currencyId" = :currencyId', {
          currencyId: query.currencyId,
        });
      }
      if (dateFrom) {
        paymentsQb.andWhere('pp."paymentDate" >= :dateFrom', { dateFrom });
      }
      if (dateTo) {
        paymentsQb.andWhere('pp."paymentDate" <= :dateTo', { dateTo });
      }
      const periodPayments = await paymentsQb.getRawMany<{
        currencyCode: string;
        amount: string;
      }>();

      // Agrupaciones exactas en BigInt por moneda sin mezclar monedas
      const purchasesByCurMap = new Map<
        string,
        {
          count: number;
          total: bigint;
          paid: bigint;
          balance: bigint;
        }
      >();
      let confirmedPurchasesCount = 0;
      let draftPurchasesCount = 0;
      let pendingReceptionCount = 0;
      let pendingPaymentCount = 0;

      for (const p of periodPurchases) {
        if (p.status === PurchaseStatus.DRAFT) {
          draftPurchasesCount += 1;
          continue;
        }
        if (p.status !== PurchaseStatus.CONFIRMED) continue;
        confirmedPurchasesCount += 1;
        if (
          p.receptionStatus === PurchaseReceptionStatus.PENDING ||
          p.receptionStatus === PurchaseReceptionStatus.PARTIAL
        ) {
          pendingReceptionCount += 1;
        }
        if (
          p.paymentStatus === PurchasePaymentStatus.UNPAID ||
          p.paymentStatus === PurchasePaymentStatus.PARTIAL
        ) {
          pendingPaymentCount += 1;
        }
        const entry = purchasesByCurMap.get(p.currencyCode) ?? {
          count: 0,
          total: 0n,
          paid: 0n,
          balance: 0n,
        };
        entry.count += 1;
        entry.total += parseNonNegativeMoney(p.totalAmount).scaled;
        entry.paid += parseNonNegativeMoney(p.paidAmount).scaled;
        entry.balance += parseNonNegativeMoney(p.balanceAmount).scaled;
        purchasesByCurMap.set(p.currencyCode, entry);
      }

      const purchasesByCurrency: PurchasingCurrencyPurchaseSummaryDto[] =
        Array.from(purchasesByCurMap.entries())
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([currencyCode, v]) => ({
            currencyCode,
            count: v.count,
            totalAmount: formatMoney(v.total),
            paidAmount: formatMoney(v.paid),
            balanceAmount: formatMoney(v.balance),
          }));

      const expensesByCurMap = new Map<
        string,
        {
          count: number;
          total: bigint;
          generalCount: number;
          generalAmount: bigint;
          orderCount: number;
          orderAmount: bigint;
        }
      >();
      for (const e of periodExpenses) {
        const entry = expensesByCurMap.get(e.currencyCode) ?? {
          count: 0,
          total: 0n,
          generalCount: 0,
          generalAmount: 0n,
          orderCount: 0,
          orderAmount: 0n,
        };
        const amt = parseNonNegativeMoney(e.amount).scaled;
        entry.count += 1;
        entry.total += amt;
        if (e.scope === ExpenseScope.GENERAL) {
          entry.generalCount += 1;
          entry.generalAmount += amt;
        } else {
          entry.orderCount += 1;
          entry.orderAmount += amt;
        }
        expensesByCurMap.set(e.currencyCode, entry);
      }

      const expensesByCurrency: PurchasingCurrencyExpenseSummaryDto[] =
        Array.from(expensesByCurMap.entries())
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([currencyCode, v]) => ({
            currencyCode,
            count: v.count,
            totalAmount: formatMoney(v.total),
            generalCount: v.generalCount,
            generalAmount: formatMoney(v.generalAmount),
            orderCount: v.orderCount,
            orderAmount: formatMoney(v.orderAmount),
          }));

      const paymentsByCurMap = new Map<
        string,
        { count: number; total: bigint }
      >();
      for (const pp of periodPayments) {
        const entry = paymentsByCurMap.get(pp.currencyCode) ?? {
          count: 0,
          total: 0n,
        };
        entry.count += 1;
        entry.total += parseNonNegativeMoney(pp.amount).scaled;
        paymentsByCurMap.set(pp.currencyCode, entry);
      }

      const paymentsByCurrency: PurchasingCurrencyPaymentSummaryDto[] =
        Array.from(paymentsByCurMap.entries())
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([currencyCode, v]) => ({
            currencyCode,
            count: v.count,
            totalAmount: formatMoney(v.total),
          }));

      const payablesByCurMap = new Map<
        string,
        { count: number; balance: bigint }
      >();
      for (const op of openPayables) {
        const entry = payablesByCurMap.get(op.currencyCode) ?? {
          count: 0,
          balance: 0n,
        };
        entry.count += 1;
        entry.balance += parseNonNegativeMoney(op.balanceAmount).scaled;
        payablesByCurMap.set(op.currencyCode, entry);
      }

      const pendingPayablesByCurrency: PurchasingCurrencyPayableSummaryDto[] =
        Array.from(payablesByCurMap.entries())
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([currencyCode, v]) => ({
            currencyCode,
            count: v.count,
            balanceAmount: formatMoney(v.balance),
          }));

      // Serie semanal en moneda de análisis con snapshots históricos (sin mezclar monedas)
      const weeklySeries = await this.buildWeeklySeries(
        manager,
        tenant,
        baseCurrency?.id ?? null,
        analysisCurrency,
        dateFrom,
        dateTo,
        periodPurchases.filter((p) => p.status === PurchaseStatus.CONFIRMED),
        periodExpenses,
      );

      // Compras recientes (top 8) con destinos y pedidos asociados
      const recentSlice = periodPurchases.slice(0, 8);
      const recentIds = recentSlice.map((r) => r.id);
      const destinationsMap = new Map<string, PurchaseDestination[]>();
      const ordersMap = new Map<string, string[]>();

      if (recentIds.length > 0) {
        const [lineRows, allocRows] = await Promise.all([
          manager.getRepository(PurchaseLine).find({
            where: { tenantId: tenant.id, purchaseId: In(recentIds) },
            order: { lineNumber: 'ASC' },
          }),
          manager
            .createQueryBuilder(PurchaseOrderAllocation, 'poa')
            .innerJoin(
              Order,
              'o',
              'o.id = poa."orderId" AND o."tenantId" = poa."tenantId"',
            )
            .select('poa."purchaseId"', 'purchaseId')
            .addSelect('o."orderNumber"', 'orderNumber')
            .where(
              'poa."tenantId" = :tenantId AND poa."purchaseId" IN (:...ids)',
              { tenantId: tenant.id, ids: recentIds },
            )
            .orderBy('o."orderNumber"', 'ASC')
            .getRawMany<{ purchaseId: string; orderNumber: string }>(),
        ]);

        for (const lr of lineRows) {
          const list = destinationsMap.get(lr.purchaseId) ?? [];
          if (!list.includes(lr.destination)) list.push(lr.destination);
          destinationsMap.set(lr.purchaseId, list);
        }
        for (const ar of allocRows) {
          const list = ordersMap.get(ar.purchaseId) ?? [];
          if (!list.includes(ar.orderNumber)) list.push(ar.orderNumber);
          ordersMap.set(ar.purchaseId, list);
        }
      }

      return {
        tenantName: tenant.name,
        canManage,
        baseCurrencyCode: baseCurrency?.code ?? null,
        analysisCurrency: analysisCurrency
          ? {
              id: analysisCurrency.id,
              code: analysisCurrency.code,
              name: analysisCurrency.name,
              symbol: analysisCurrency.symbol,
            }
          : null,
        kpis: {
          totalPurchasesCount: periodPurchases.filter(
            (p) => p.status !== PurchaseStatus.CANCELLED,
          ).length,
          confirmedPurchasesCount,
          draftPurchasesCount,
          pendingReceptionCount,
          pendingPaymentCount,
          expensesCount: periodExpenses.length,
          paymentsCount: periodPayments.length,
        },
        purchasesByCurrency,
        expensesByCurrency,
        paymentsByCurrency,
        pendingPayablesByCurrency,
        weeklySeries,
        upcomingPayables: openPayables.slice(0, 6).map((op) => ({
          purchaseId: op.id,
          purchaseNumber: op.purchaseNumber,
          supplierId: op.supplierId,
          supplierName: op.supplierNameSnapshot,
          purchaseDate: op.purchaseDate,
          currencyCode: op.currencyCode,
          totalAmount: op.totalAmount,
          paidAmount: op.paidAmount,
          balanceAmount: op.balanceAmount,
          paymentStatus: op.paymentStatus,
        })),
        recentPurchases: recentSlice.map((p) => ({
          id: p.id,
          purchaseNumber: p.purchaseNumber,
          purchaseDate: p.purchaseDate,
          supplierId: p.supplierId,
          supplierName: p.supplierNameSnapshot,
          currencyCode: p.currencyCode,
          totalAmount: p.totalAmount,
          paidAmount: p.paidAmount,
          balanceAmount: p.balanceAmount,
          status: p.status,
          receptionStatus: p.receptionStatus,
          paymentStatus: p.paymentStatus,
          destinations: destinationsMap.get(p.id) ?? [p.defaultDestination],
          associatedOrderNumbers: ordersMap.get(p.id) ?? [],
        })),
        filterOptions: {
          branches: branches.map((b) => ({ id: b.id, name: b.name })),
          currencies: currencyRows.map((c) => ({
            ...c,
            isBase: c.id === tenant.baseCurrencyId,
            isDefault: c.id === tenant.defaultCurrencyId,
          })),
        },
      };
    });
  }

  private async buildWeeklySeries(
    manager: EntityManager,
    tenant: Tenant,
    baseCurrencyId: string | null,
    analysisCurrency: { id: string; code: string } | null,
    dateFrom: string | null,
    dateTo: string | null,
    confirmedPurchases: Purchase[],
    postedExpenses: Expense[],
  ): Promise<PurchasingDashboardResponseDto['weeklySeries']> {
    const endDate =
      dateTo ??
      [
        ...confirmedPurchases.map((p) => p.purchaseDate),
        ...postedExpenses.map((e) => e.expenseDate),
        new Date().toISOString().slice(0, 10),
      ].sort()[confirmedPurchases.length + postedExpenses.length];

    const startDate = dateFrom ?? addDaysIso(endDate, -27);
    const totalDays = Math.max(
      1,
      Math.round(
        (Date.parse(`${endDate}T00:00:00Z`) -
          Date.parse(`${startDate}T00:00:00Z`)) /
          86400000,
      ) + 1,
    );
    const bucketSize = Math.max(1, Math.ceil(totalDays / 4));

    const buckets: {
      label: string;
      dateFrom: string;
      dateTo: string;
      purchases: bigint;
      expenses: bigint;
      incompleteCount: number;
    }[] = [];

    for (let i = 0; i < 4; i++) {
      const bStart = addDaysIso(startDate, i * bucketSize);
      const bEnd =
        i === 3
          ? endDate
          : addDaysIso(
              startDate,
              Math.min(totalDays - 1, (i + 1) * bucketSize - 1),
            );
      buckets.push({
        label: `Sem ${i + 1}`,
        dateFrom: bStart > endDate ? endDate : bStart,
        dateTo: bEnd < bStart ? bStart : bEnd,
        purchases: 0n,
        expenses: 0n,
        incompleteCount: 0,
      });
    }

    const rateCache = new Map<string, string | null>();
    const convertRecord = async (
      recordDate: string,
      recordCurrencyId: string,
      amount: string,
      baseAmount: string | null,
    ): Promise<bigint | null> => {
      if (!analysisCurrency) return null;
      if (recordCurrencyId === analysisCurrency.id) {
        return parseNonNegativeMoney(amount).scaled;
      }
      if (baseCurrencyId && analysisCurrency.id === baseCurrencyId) {
        return baseAmount ? parseNonNegativeMoney(baseAmount).scaled : null;
      }
      if (!baseCurrencyId || !baseAmount) {
        return null;
      }
      let rate = rateCache.get(recordDate);
      if (rate === undefined) {
        rate = await this.resolveHistoricalRateOnDate(
          manager,
          tenant.id,
          analysisCurrency.id,
          baseCurrencyId,
          recordDate,
        );
        rateCache.set(recordDate, rate);
      }
      if (!rate) return null;
      return divideMoneyByRate(parseNonNegativeMoney(baseAmount).scaled, rate);
    };

    const findBucket = (isoDate: string) => {
      for (const b of buckets) {
        if (isoDate >= b.dateFrom && isoDate <= b.dateTo) return b;
      }
      return null;
    };

    let incompleteConversionCount = 0;

    for (const p of confirmedPurchases) {
      const bucket = findBucket(p.purchaseDate);
      if (!bucket) continue;
      const converted = await convertRecord(
        p.purchaseDate,
        p.currencyId,
        p.totalAmount,
        p.baseTotalAmount,
      );
      if (converted === null) {
        bucket.incompleteCount += 1;
        incompleteConversionCount += 1;
      } else {
        bucket.purchases += converted;
      }
    }

    for (const e of postedExpenses) {
      const bucket = findBucket(e.expenseDate);
      if (!bucket) continue;
      const converted = await convertRecord(
        e.expenseDate,
        e.currencyId,
        e.amount,
        e.baseAmount,
      );
      if (converted === null) {
        bucket.incompleteCount += 1;
        incompleteConversionCount += 1;
      } else {
        bucket.expenses += converted;
      }
    }

    const points: PurchasingWeeklySeriesPointDto[] = buckets.map((b) => ({
      label: b.label,
      dateFrom: b.dateFrom,
      dateTo: b.dateTo,
      purchasesAmount: formatMoney(b.purchases),
      expensesAmount: formatMoney(b.expenses),
      incompleteCount: b.incompleteCount,
    }));

    return {
      analysisCurrencyCode: analysisCurrency?.code ?? null,
      hasIncompleteConversions: incompleteConversionCount > 0,
      incompleteConversionCount,
      points,
    };
  }

  private async resolveHistoricalRateOnDate(
    manager: EntityManager,
    tenantId: string,
    currencyId: string,
    baseCurrencyId: string,
    dateOnly: string,
  ): Promise<string | null> {
    const asOfIso = `${dateOnly}T23:59:59.999Z`;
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
      [tenantId, asOfIso, currencyId, baseCurrencyId],
    );

    if (!candidates.length) return null;
    const latest = candidates[0];
    const strategy =
      latest.sourceCurrencyId.toLowerCase() === currencyId.toLowerCase()
        ? 'direct'
        : 'inverse';

    const resolved = await this.exchangeRates.resolve(
      tenantId,
      {
        sourceCurrencyId: currencyId,
        targetCurrencyId: baseCurrencyId,
        provider: latest.provider,
        captureMethod: latest.captureMethod,
        strategy,
        at: asOfIso,
      },
      manager,
    );
    if (resolved.status !== 'available') return null;
    return resolved.rate;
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
}
