import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from './auth.service';
import { PurchaseActor } from './purchases.service';
import { environment } from '../../../environments/environment';

export type OrderCostOriginType =
  | 'PURCHASE_ALLOCATION'
  | 'EXPENSE'
  | 'MANUAL'
  | 'STOCK_MANUAL';

export type OrderCostClass = 'DIRECT' | 'INDIRECT';

export type OrderCostType =
  | 'MATERIALS'
  | 'EXTERNAL_SERVICES'
  | 'LABOR'
  | 'PACKAGING'
  | 'CONSUMABLES'
  | 'STOCK_USAGE'
  | 'INDIRECT_OVERHEAD'
  | 'TRANSPORT'
  | 'OTHER';

export type OrderCostPrecision = 'REAL' | 'ESTIMATED';
export type OrderCostSourceKind = 'MANUAL' | 'STOCK_MANUAL';
export type OrderCostStatus = 'ACTIVE' | 'REPLACED' | 'VOIDED';
export type OrderCostReplacementKind =
  | 'MANUAL_COST'
  | 'PURCHASE_ALLOCATION'
  | 'EXPENSE';

export interface OrderCostItem {
  id: string;
  origin: OrderCostOriginType;
  originLabel: string;
  referenceNumber: string | null;
  referenceId: string | null;
  referenceRoute: string | null;
  concept: string;
  orderLineId: string | null;
  orderLineLabel: string | null;
  costClass: OrderCostClass;
  costType: OrderCostType;
  precision: OrderCostPrecision;
  status: OrderCostStatus;
  costDate: string;
  currencyId: string;
  currencyCode: string;
  amount: string;
  exchangeRateValue: string | null;
  exchangeRateDate: string | null;
  exchangeRateSource: string | null;
  baseCurrencyCode: string | null;
  baseAmount: string | null;
  orderCurrencyCode: string;
  orderExchangeRateValue: string | null;
  orderCurrencyAmount: string | null;
  editable: boolean;
  replacedByKind: OrderCostReplacementKind | null;
  replacedById: string | null;
  replacedByLabel: string | null;
  replacedAt: string | null;
  replacementNotes: string | null;
  voidedAt: string | null;
  voidReason: string | null;
  notes: string | null;
  createdBy: PurchaseActor | null;
  createdAt: string;
}

export interface OrderCostCurrencyTotals {
  currencyCode: string;
  totalAmount: string;
  realAmount: string;
  estimatedAmount: string;
  directAmount: string;
  indirectAmount: string;
  unconvertedCount: number;
}

export interface OrderCostSummary {
  activeCount: number;
  realCount: number;
  estimatedCount: number;
  directCount: number;
  indirectCount: number;
  replacedCount: number;
  voidedCount: number;
  hasEstimatedCosts: boolean;
  totalsByCurrency: OrderCostCurrencyTotals[];
  orderCurrencyTotals: OrderCostCurrencyTotals;
  baseCurrencyTotals: OrderCostCurrencyTotals | null;
}

export interface OrderCostReplaceableEstimate {
  id: string;
  concept: string;
  currencyCode: string;
  amount: string;
  orderCurrencyAmount: string | null;
}

export interface OrderCostRealSourceOption {
  kind: 'PURCHASE_ALLOCATION' | 'EXPENSE';
  id: string;
  label: string;
  currencyCode: string;
  amount: string;
}

export interface OrderCostCurrencyOption {
  id: string;
  code: string;
  name: string;
  symbol: string;
  isBase: boolean;
  isOrderCurrency: boolean;
  latestRateToBase: string | null;
  latestRateDate: string | null;
  latestRateSource: string | null;
}

export interface OrderCostsWorkspace {
  order: {
    id: string;
    orderNumber: string;
    status: string;
    orderDate: string;
    currencyId: string;
    currencyCode: string;
    totalAmount: string;
    baseCurrencyCode: string | null;
    baseTotalAmount: string | null;
    exchangeRateValue: string | null;
    lines: {
      id: string;
      lineNumber: number;
      label: string;
      quantity: string;
    }[];
  };
  canManage: boolean;
  summary: OrderCostSummary;
  items: OrderCostItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  replaceableEstimates: OrderCostReplaceableEstimate[];
  realSourceOptions: OrderCostRealSourceOption[];
  currencies: OrderCostCurrencyOption[];
}

export interface OrderCostQuery {
  search?: string;
  origin?: 'ALL' | OrderCostOriginType;
  costClass?: 'ALL' | OrderCostClass;
  precision?: 'ALL' | OrderCostPrecision;
  includeInactive?: boolean;
  page?: number;
  pageSize?: number;
}

export interface CreateOrderCostPayload {
  concept: string;
  costClass: OrderCostClass;
  costType: OrderCostType;
  precision: OrderCostPrecision;
  sourceKind?: OrderCostSourceKind;
  costDate?: string;
  orderLineId?: string | null;
  currencyId: string;
  amount: string;
  exchangeRateValue?: string | null;
  orderExchangeRateValue?: string | null;
  replaceEstimatedCostId?: string | null;
  notes?: string | null;
}

export interface UpdateOrderCostPayload {
  concept?: string;
  costClass?: OrderCostClass;
  costType?: OrderCostType;
  precision?: OrderCostPrecision;
  sourceKind?: OrderCostSourceKind;
  costDate?: string;
  orderLineId?: string | null;
  currencyId?: string;
  amount?: string;
  exchangeRateValue?: string | null;
  orderExchangeRateValue?: string | null;
  notes?: string | null;
}

export interface ReplaceOrderCostPayload {
  replacementKind: OrderCostReplacementKind;
  replacementId?: string | null;
  concept?: string;
  costClass?: OrderCostClass;
  costType?: OrderCostType;
  currencyId?: string;
  amount?: string;
  costDate?: string;
  exchangeRateValue?: string | null;
  orderExchangeRateValue?: string | null;
  notes?: string | null;
}

export interface ResolvedOrderCostRate {
  baseCurrencyCode: string | null;
  exchangeRateValue: string | null;
  exchangeRateDate: string | null;
  exchangeRateSource: string | null;
  orderCurrencyCode: string;
  orderExchangeRateValue: string | null;
}

export type ProfitabilityCompletenessStatus =
  | 'CONFIRMED'
  | 'PROVISIONAL'
  | 'NO_COSTS'
  | 'INCOMPLETE_CONVERSION';

export type ProfitabilityMarginStatus =
  | 'POSITIVE'
  | 'BREAK_EVEN'
  | 'NEGATIVE'
  | 'INCOMPLETE'
  | 'NOT_APPLICABLE';

export interface OrderProfitabilityBreakdownItem {
  key: string;
  label: string;
  count: number;
  amount: string;
  realAmount: string;
  estimatedAmount: string;
  shareOfSalePercent: string | null;
}

export interface OrderProfitabilityConversionTrace {
  label: string;
  sourceCurrencyCode: string;
  targetCurrencyCode: string;
  rateValue: string | null;
  rateDate: string | null;
  rateSource: string | null;
}

export interface OrderProfitability {
  orderId: string;
  orderNumber: string;
  orderStatus: string;
  orderDate: string;
  linesCount: number;
  totalUnits: string;
  analysisCurrencyMode: 'ORDER' | 'BASE';
  analysisCurrencyCode: string;
  orderCurrencyCode: string;
  baseCurrencyCode: string | null;
  canAnalyzeInBaseCurrency: boolean;
  completenessStatus: ProfitabilityCompletenessStatus;
  isProvisional: boolean;
  statusNotice: string | null;
  grossSubtotalAmount: string;
  discountAmount: string;
  netSaleAmount: string;
  collectedAmount: string;
  clientBalanceAmount: string;
  postedPaymentsCount: number;
  activeCostsCount: number;
  realCostsCount: number;
  estimatedCostsCount: number;
  replacedCostsCount: number;
  unconvertedCostsCount: number;
  realCostAmount: string;
  estimatedCostAmount: string;
  directCostAmount: string;
  indirectCostAmount: string;
  totalCostAmount: string | null;
  profitAmount: string | null;
  marginPercent: string | null;
  marginApplicable: boolean;
  marginLabel: string;
  marginStatus: ProfitabilityMarginStatus;
  realCostSharePercent: string | null;
  estimatedCostSharePercent: string | null;
  profitSharePercent: string | null;
  breakdownByType: OrderProfitabilityBreakdownItem[];
  breakdownByOrigin: OrderProfitabilityBreakdownItem[];
  totalsByOriginalCurrency: OrderCostCurrencyTotals[];
  conversionTrace: OrderProfitabilityConversionTrace[];
}

@Injectable({ providedIn: 'root' })
export class OrderCostsService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  private headers(): Record<string, string> {
    const token = this.auth.getAccessToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  }

  private base(orderId: string): string {
    return `${environment.apiUrl}/tenants/active/orders/${orderId}/costs`;
  }

  getWorkspace(
    orderId: string,
    query: OrderCostQuery = {},
  ): Promise<OrderCostsWorkspace> {
    let params = new HttpParams();
    if (query.search?.trim()) params = params.set('search', query.search.trim());
    if (query.origin && query.origin !== 'ALL') {
      params = params.set('origin', query.origin);
    }
    if (query.costClass && query.costClass !== 'ALL') {
      params = params.set('costClass', query.costClass);
    }
    if (query.precision && query.precision !== 'ALL') {
      params = params.set('precision', query.precision);
    }
    if (query.includeInactive) params = params.set('includeInactive', 'true');
    if (query.page) params = params.set('page', String(query.page));
    if (query.pageSize) params = params.set('pageSize', String(query.pageSize));
    return firstValueFrom(
      this.http.get<OrderCostsWorkspace>(this.base(orderId), {
        headers: this.headers(),
        params,
      }),
    );
  }

  getProfitability(
    orderId: string,
    analysisCurrency: 'ORDER' | 'BASE' = 'ORDER',
  ): Promise<OrderProfitability> {
    const params = new HttpParams().set('analysisCurrency', analysisCurrency);
    return firstValueFrom(
      this.http.get<OrderProfitability>(`${this.base(orderId)}/profitability`, {
        headers: this.headers(),
        params,
      }),
    );
  }

  resolveRate(
    orderId: string,
    currencyId: string,
    costDate?: string,
  ): Promise<ResolvedOrderCostRate> {
    let params = new HttpParams().set('currencyId', currencyId);
    if (costDate) params = params.set('costDate', costDate);
    return firstValueFrom(
      this.http.get<ResolvedOrderCostRate>(`${this.base(orderId)}/resolve-rate`, {
        headers: this.headers(),
        params,
      }),
    );
  }

  create(
    orderId: string,
    payload: CreateOrderCostPayload,
  ): Promise<OrderCostItem> {
    return firstValueFrom(
      this.http.post<OrderCostItem>(this.base(orderId), payload, {
        headers: this.headers(),
      }),
    );
  }

  update(
    orderId: string,
    costId: string,
    payload: UpdateOrderCostPayload,
  ): Promise<OrderCostItem> {
    return firstValueFrom(
      this.http.patch<OrderCostItem>(`${this.base(orderId)}/${costId}`, payload, {
        headers: this.headers(),
      }),
    );
  }

  replaceEstimate(
    orderId: string,
    costId: string,
    payload: ReplaceOrderCostPayload,
  ): Promise<OrderCostItem> {
    return firstValueFrom(
      this.http.post<OrderCostItem>(
        `${this.base(orderId)}/${costId}/replace`,
        payload,
        { headers: this.headers() },
      ),
    );
  }

  voidCost(
    orderId: string,
    costId: string,
    reason: string,
  ): Promise<OrderCostItem> {
    return firstValueFrom(
      this.http.post<OrderCostItem>(
        `${this.base(orderId)}/${costId}/void`,
        { reason },
        { headers: this.headers() },
      ),
    );
  }
}
