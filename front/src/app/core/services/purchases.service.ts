import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from './auth.service';
import { CatalogPage } from './catalog-page';
import { environment } from '../../../environments/environment';
import type {
  CreatePurchasePaymentPayload,
  PurchasePaymentRecord,
} from './expenses-payables.service';

export const purchasingOverviewRoute = '/compras/resumen';
export const purchasesRoute = '/compras/listado';
export const newPurchaseRoute = '/compras/nueva';

export type PurchaseStatus = 'DRAFT' | 'CONFIRMED' | 'CANCELLED';
export type PurchaseReceptionStatus =
  | 'PENDING'
  | 'PARTIAL'
  | 'RECEIVED'
  | 'NOT_APPLICABLE';
export type PurchasePaymentStatus = 'UNPAID' | 'PARTIAL' | 'PAID';
export type PurchaseDestination =
  | 'INVENTORY'
  | 'ORDER'
  | 'INTERNAL_CONSUMPTION'
  | 'UNASSIGNED';
export type PurchaseLineItemType = 'CATALOG' | 'FREE';
export type PurchaseLineKind = 'GOOD' | 'SERVICE';

export interface PurchaseActor {
  id: string;
  fullName: string;
  initials: string;
  email: string;
}

export interface PurchaseCatalogVariantOption {
  productId: string;
  productCode: string;
  productName: string;
  productType: string;
  inventoryControl: string;
  baseUnitId: string;
  baseUnitSymbol: string;
  baseUnitName: string;
  variantId: string;
  variantLabel: string;
  sku: string | null;
}

export interface PurchaseFormOptions {
  canManage: boolean;
  branches: { id: string; name: string }[];
  suppliers: {
    id: string;
    name: string;
    documentDisplay: string | null;
    personType: string;
  }[];
  unitsOfMeasure: {
    id: string;
    name: string;
    symbol: string;
    dimension: string;
  }[];
  currencies: {
    id: string;
    code: string;
    name: string;
    symbol: string;
    isDefault: boolean;
    isBase: boolean;
    latestRateToBase: string | null;
    latestRateDate: string | null;
    latestRateSource: string | null;
    latestRateId: string | null;
  }[];
  defaultCurrencyId: string | null;
  baseCurrencyId: string | null;
  baseCurrencyCode: string | null;
  orders: {
    id: string;
    orderNumber: string;
    clientName: string;
  }[];
}

export interface ResolvedPurchaseRate {
  currencyId: string;
  currencyCode: string;
  baseCurrencyId: string | null;
  baseCurrencyCode: string | null;
  exchangeRateId: string | null;
  exchangeRateValue: string | null;
  exchangeRateDate: string | null;
  exchangeRateSource: string | null;
}

export interface PurchaseLine {
  id: string;
  lineNumber: number;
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
  baseUnitSymbol: string | null;
  baseUnitFactor: string | null;
  baseQuantity: string | null;
  quantity: string;
  receivedQuantity: string;
  assignedQuantity: string;
  unitPrice: string;
  lineDiscountAmount: string;
  lineSubtotal: string;
  baseLineSubtotal: string | null;
  destination: PurchaseDestination;
  notes: string | null;
}

export interface PurchaseEvent {
  id: string;
  eventType: string;
  actor: PurchaseActor;
  summary: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface PurchaseOrderOptionLine {
  id: string;
  lineNumber: number;
  productName: string;
  variantLabel: string;
  quantity: string;
}

export interface PurchaseOrderOption {
  id: string;
  orderNumber: string;
  clientName: string;
  orderDate: string;
  status: string;
  currencyCode: string;
  totalAmount: string;
  lines: PurchaseOrderOptionLine[];
}

export interface PurchaseReceptionWarehouseOption {
  id: string;
  code: string;
  name: string;
  branchId: string | null;
  locations: {
    id: string;
    code: string;
    name: string;
    isDefault: boolean;
  }[];
}

export interface PurchaseOrderAllocation {
  id: string;
  purchaseId: string;
  purchaseLineId: string;
  purchaseLineNumber: number;
  purchaseLineDescription: string;
  purchaseLineUnitSymbol: string;
  purchaseLineBaseUnitSymbol: string | null;
  baseQuantity: string | null;
  orderId: string;
  orderNumber: string;
  clientName: string;
  orderLineId: string | null;
  orderLineLabel: string | null;
  quantity: string;
  allocatedAmount: string;
  baseAllocatedAmount: string | null;
  currencyCode: string;
  baseCurrencyCode: string | null;
  notes: string | null;
  createdAt: string;
}

export interface PurchaseReceptionLineItem {
  id: string;
  purchaseLineId: string;
  descriptionSnapshot: string;
  variantLabelSnapshot: string | null;
  unitSymbolSnapshot: string;
  quantity: string;
  generatedStock: boolean;
}

export interface PurchaseReceptionRecord {
  id: string;
  purchaseId: string;
  receptionNumber: string;
  warehouseId: string;
  locationId: string | null;
  warehouseName: string;
  receptionDate: string;
  reference: string | null;
  notes: string | null;
  status: 'POSTED' | 'REVERSED';
  inventoryMovementId: string | null;
  inventoryMovementNumber: string | null;
  reversalMovementId: string | null;
  reversalMovementNumber: string | null;
  reversedAt: string | null;
  reversalReason: string | null;
  createdBy: PurchaseActor;
  createdAt: string;
  lines: PurchaseReceptionLineItem[];
}

export interface PurchaseSummary {
  id: string;
  tenantId: string;
  purchaseNumber: string;
  supplierId: string;
  supplierName: string;
  supplierDocument: string | null;
  branchId: string;
  branchName: string;
  purchaseDate: string;
  supplierReference: string | null;
  currencyId: string;
  currencyCode: string;
  baseCurrencyId: string | null;
  baseCurrencyCode: string | null;
  exchangeRateId: string | null;
  exchangeRateValue: string | null;
  exchangeRateDate: string | null;
  exchangeRateSource: string | null;
  status: PurchaseStatus;
  receptionStatus: PurchaseReceptionStatus;
  paymentStatus: PurchasePaymentStatus;
  defaultDestination: PurchaseDestination;
  destinations: PurchaseDestination[];
  associatedOrderNumbers: string[];
  subtotalAmount: string;
  lineDiscountsTotal: string;
  purchaseDiscountAmount: string;
  discountAmount: string;
  totalAmount: string;
  baseTotalAmount: string | null;
  paidAmount: string;
  balanceAmount: string;
  linesCount: number;
  totalUnits: string;
  receivedUnits: string;
  confirmedAt: string | null;
  cancelledAt: string | null;
  createdBy: PurchaseActor;
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseDetail extends PurchaseSummary {
  notes: string | null;
  cancellationReason: string | null;
  lines: PurchaseLine[];
  allocations: PurchaseOrderAllocation[];
  receptions: PurchaseReceptionRecord[];
  payments: PurchasePaymentRecord[];
  events: PurchaseEvent[];
}

export interface PurchasePage extends CatalogPage<PurchaseSummary> {
  totalPages: number;
  stats: {
    total: number;
    draft: number;
    confirmed: number;
    cancelled: number;
    pendingReception: number;
    pendingPayment: number;
  };
}

export interface PurchasingDashboardQuery {
  branchId?: string;
  currencyId?: string;
  analysisCurrencyId?: string;
  dateFrom?: string;
  dateTo?: string;
}

export interface PurchasingCurrencyPurchaseSummary {
  currencyCode: string;
  count: number;
  totalAmount: string;
  paidAmount: string;
  balanceAmount: string;
}

export interface PurchasingCurrencyExpenseSummary {
  currencyCode: string;
  count: number;
  totalAmount: string;
  generalCount: number;
  generalAmount: string;
  orderCount: number;
  orderAmount: string;
}

export interface PurchasingCurrencyPaymentSummary {
  currencyCode: string;
  count: number;
  totalAmount: string;
}

export interface PurchasingCurrencyPayableSummary {
  currencyCode: string;
  count: number;
  balanceAmount: string;
}

export interface PurchasingWeeklySeriesPoint {
  label: string;
  dateFrom: string;
  dateTo: string;
  purchasesAmount: string;
  expensesAmount: string;
  incompleteCount: number;
}

export interface PurchasingDashboardUpcomingPayable {
  purchaseId: string;
  purchaseNumber: string;
  supplierId: string;
  supplierName: string;
  purchaseDate: string;
  currencyCode: string;
  totalAmount: string;
  paidAmount: string;
  balanceAmount: string;
  paymentStatus: PurchasePaymentStatus;
}

export interface PurchasingDashboardRecentPurchase {
  id: string;
  purchaseNumber: string;
  purchaseDate: string;
  supplierId: string;
  supplierName: string;
  currencyCode: string;
  totalAmount: string;
  paidAmount: string;
  balanceAmount: string;
  status: PurchaseStatus;
  receptionStatus: PurchaseReceptionStatus;
  paymentStatus: PurchasePaymentStatus;
  destinations: PurchaseDestination[];
  associatedOrderNumbers: string[];
}

export interface PurchasingDashboard {
  tenantName: string;
  canManage: boolean;
  baseCurrencyCode: string | null;
  analysisCurrency: {
    id: string;
    code: string;
    name: string;
    symbol: string;
  } | null;
  kpis: {
    totalPurchasesCount: number;
    confirmedPurchasesCount: number;
    draftPurchasesCount: number;
    pendingReceptionCount: number;
    pendingPaymentCount: number;
    expensesCount: number;
    paymentsCount: number;
  };
  purchasesByCurrency: PurchasingCurrencyPurchaseSummary[];
  expensesByCurrency: PurchasingCurrencyExpenseSummary[];
  paymentsByCurrency: PurchasingCurrencyPaymentSummary[];
  pendingPayablesByCurrency: PurchasingCurrencyPayableSummary[];
  weeklySeries: {
    analysisCurrencyCode: string | null;
    hasIncompleteConversions: boolean;
    incompleteConversionCount: number;
    points: PurchasingWeeklySeriesPoint[];
  };
  upcomingPayables: PurchasingDashboardUpcomingPayable[];
  recentPurchases: PurchasingDashboardRecentPurchase[];
  filterOptions: {
    branches: { id: string; name: string }[];
    currencies: {
      id: string;
      code: string;
      name: string;
      symbol: string;
      isBase: boolean;
      isDefault: boolean;
    }[];
  };
}

export interface PurchaseListQuery {
  page?: number;
  pageSize?: 5 | 10 | 20 | 50;
  search?: string;
  supplierId?: string;
  branchId?: string;
  currencyId?: string;
  orderId?: string;
  status?: 'all' | PurchaseStatus;
  receptionStatus?: 'all' | PurchaseReceptionStatus;
  paymentStatus?: 'all' | PurchasePaymentStatus;
  destination?: 'all' | PurchaseDestination;
  dateFrom?: string;
  dateTo?: string;
  sort?: 'recent' | '-recent' | 'number' | '-number' | 'total' | '-total';
}

export interface PurchaseLinePayload {
  id?: string | null;
  itemType: PurchaseLineItemType;
  lineKind?: PurchaseLineKind;
  productId?: string | null;
  variantId?: string | null;
  description?: string | null;
  variantLabel?: string | null;
  unitOfMeasureId?: string | null;
  unitSymbol?: string | null;
  quantity: string;
  unitPrice: string;
  lineDiscountAmount?: string;
  destination?: PurchaseDestination;
  notes?: string | null;
}

export interface PurchasePayload {
  supplierId: string;
  branchId: string;
  purchaseDate: string;
  supplierReference?: string | null;
  currencyId: string;
  exchangeRateValue?: string | null;
  exchangeRateDate?: string | null;
  defaultDestination?: PurchaseDestination;
  purchaseDiscountAmount?: string;
  notes?: string | null;
  confirm?: boolean;
  lines: PurchaseLinePayload[];
}

@Injectable({ providedIn: 'root' })
export class PurchasesService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly baseUrl = `${environment.apiUrl}/tenants/active/purchases`;

  getFormOptions(): Promise<PurchaseFormOptions> {
    return firstValueFrom(
      this.http.get<PurchaseFormOptions>(
        `${this.baseUrl}/form-options`,
        this.options(),
      ),
    );
  }

  getDashboard(
    query: PurchasingDashboardQuery = {},
  ): Promise<PurchasingDashboard> {
    let params = new HttpParams();
    if (query.branchId) params = params.set('branchId', query.branchId);
    if (query.currencyId) params = params.set('currencyId', query.currencyId);
    if (query.analysisCurrencyId)
      params = params.set('analysisCurrencyId', query.analysisCurrencyId);
    if (query.dateFrom) params = params.set('dateFrom', query.dateFrom);
    if (query.dateTo) params = params.set('dateTo', query.dateTo);
    return firstValueFrom(
      this.http.get<PurchasingDashboard>(`${this.baseUrl}/dashboard`, {
        ...this.options(),
        params,
      }),
    );
  }

  searchCatalogVariants(
    search = '',
    limit = 30,
  ): Promise<PurchaseCatalogVariantOption[]> {
    let params = new HttpParams().set('limit', String(limit));
    if (search.trim()) {
      params = params.set('search', search.trim());
    }
    return firstValueFrom(
      this.http.get<PurchaseCatalogVariantOption[]>(
        `${this.baseUrl}/catalog-variants`,
        { ...this.options(), params },
      ),
    );
  }

  resolveRate(
    currencyId: string,
    purchaseDate?: string,
  ): Promise<ResolvedPurchaseRate> {
    let params = new HttpParams().set('currencyId', currencyId);
    if (purchaseDate) {
      params = params.set('purchaseDate', purchaseDate);
    }
    return firstValueFrom(
      this.http.get<ResolvedPurchaseRate>(`${this.baseUrl}/resolve-rate`, {
        ...this.options(),
        params,
      }),
    );
  }

  list(query: PurchaseListQuery): Promise<PurchasePage> {
    let params = new HttpParams();
    if (query.page) params = params.set('page', String(query.page));
    if (query.pageSize) params = params.set('pageSize', String(query.pageSize));
    if (query.search?.trim()) params = params.set('search', query.search.trim());
    if (query.supplierId) params = params.set('supplierId', query.supplierId);
    if (query.branchId) params = params.set('branchId', query.branchId);
    if (query.currencyId) params = params.set('currencyId', query.currencyId);
    if (query.orderId) params = params.set('orderId', query.orderId);
    if (query.status && query.status !== 'all')
      params = params.set('status', query.status);
    if (query.receptionStatus && query.receptionStatus !== 'all')
      params = params.set('receptionStatus', query.receptionStatus);
    if (query.paymentStatus && query.paymentStatus !== 'all')
      params = params.set('paymentStatus', query.paymentStatus);
    if (query.destination && query.destination !== 'all')
      params = params.set('destination', query.destination);
    if (query.dateFrom) params = params.set('dateFrom', query.dateFrom);
    if (query.dateTo) params = params.set('dateTo', query.dateTo);
    if (query.sort) params = params.set('sort', query.sort);

    return firstValueFrom(
      this.http.get<PurchasePage>(this.baseUrl, { ...this.options(), params }),
    );
  }

  find(id: string): Promise<PurchaseDetail> {
    return firstValueFrom(
      this.http.get<PurchaseDetail>(`${this.baseUrl}/${id}`, this.options()),
    );
  }

  create(payload: PurchasePayload): Promise<PurchaseDetail> {
    return firstValueFrom(
      this.http.post<PurchaseDetail>(this.baseUrl, payload, this.options()),
    );
  }

  update(id: string, payload: Partial<PurchasePayload>): Promise<PurchaseDetail> {
    return firstValueFrom(
      this.http.patch<PurchaseDetail>(
        `${this.baseUrl}/${id}`,
        payload,
        this.options(),
      ),
    );
  }

  confirm(id: string): Promise<PurchaseDetail> {
    return firstValueFrom(
      this.http.post<PurchaseDetail>(
        `${this.baseUrl}/${id}/confirm`,
        {},
        this.options(),
      ),
    );
  }

  cancel(id: string, reason: string): Promise<PurchaseDetail> {
    return firstValueFrom(
      this.http.post<PurchaseDetail>(
        `${this.baseUrl}/${id}/cancel`,
        { reason },
        this.options(),
      ),
    );
  }

  getOrderOptions(search = ''): Promise<PurchaseOrderOption[]> {
    let params = new HttpParams();
    if (search.trim()) params = params.set('search', search.trim());
    return firstValueFrom(
      this.http.get<PurchaseOrderOption[]>(`${this.baseUrl}/order-options`, {
        ...this.options(),
        params,
      }),
    );
  }

  getReceptionOptions(): Promise<PurchaseReceptionWarehouseOption[]> {
    return firstValueFrom(
      this.http.get<PurchaseReceptionWarehouseOption[]>(
        `${this.baseUrl}/reception-options`,
        this.options(),
      ),
    );
  }

  setLineAllocations(
    purchaseId: string,
    lineId: string,
    allocations: {
      orderId: string;
      orderLineId?: string | null;
      quantity: string;
      unitMode?: 'PURCHASE' | 'BASE';
      notes?: string | null;
    }[],
  ): Promise<PurchaseDetail> {
    return firstValueFrom(
      this.http.put<PurchaseDetail>(
        `${this.baseUrl}/${purchaseId}/lines/${lineId}/allocations`,
        { allocations },
        this.options(),
      ),
    );
  }

  createReception(
    purchaseId: string,
    payload: {
      warehouseId: string;
      locationId?: string | null;
      receptionDate: string;
      reference?: string | null;
      notes?: string | null;
      idempotencyKey?: string | null;
      lines: { purchaseLineId: string; quantity: string }[];
    },
  ): Promise<PurchaseDetail> {
    return firstValueFrom(
      this.http.post<PurchaseDetail>(
        `${this.baseUrl}/${purchaseId}/receptions`,
        payload,
        this.options(),
      ),
    );
  }

  reverseReception(
    purchaseId: string,
    receptionId: string,
    reason: string,
  ): Promise<PurchaseDetail> {
    return firstValueFrom(
      this.http.post<PurchaseDetail>(
        `${this.baseUrl}/${purchaseId}/receptions/${receptionId}/reverse`,
        { reason },
        this.options(),
      ),
    );
  }

  recordPayment(
    purchaseId: string,
    payload: CreatePurchasePaymentPayload,
    idempotencyKey?: string,
  ): Promise<PurchaseDetail> {
    const token = this.auth.getAccessToken();
    const headers: Record<string, string> = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;
    if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
    return firstValueFrom(
      this.http.post<PurchaseDetail>(
        `${this.baseUrl}/${purchaseId}/payments`,
        payload,
        { headers },
      ),
    );
  }

  reversePayment(
    purchaseId: string,
    paymentId: string,
    reason: string,
  ): Promise<PurchaseDetail> {
    return firstValueFrom(
      this.http.post<PurchaseDetail>(
        `${this.baseUrl}/${purchaseId}/payments/${paymentId}/reverse`,
        { reason },
        this.options(),
      ),
    );
  }

  private options() {
    const token = this.auth.getAccessToken();
    return {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    };
  }
}

export function formatMoneyVE(raw: string | number | null | undefined): string {
  const num = Number(String(raw ?? '0').replace(',', '.'));
  if (!Number.isFinite(num)) return '0,00';
  return num.toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatDateVE(iso: string | null | undefined): string {
  if (!iso) return '—';
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) return `${match[3]}/${match[2]}/${match[1]}`;
  const d = new Date(iso);
  if (!Number.isFinite(+d)) return iso;
  return d.toLocaleDateString('es-VE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function purchaseStatusLabel(status: PurchaseStatus): string {
  switch (status) {
    case 'DRAFT':
      return 'Borrador';
    case 'CONFIRMED':
      return 'Confirmada';
    case 'CANCELLED':
      return 'Anulada';
  }
}

export function receptionStatusLabel(status: PurchaseReceptionStatus): string {
  switch (status) {
    case 'PENDING':
      return 'Recepción pendiente';
    case 'PARTIAL':
      return 'Recibida parcialmente';
    case 'RECEIVED':
      return 'Recibida';
    case 'NOT_APPLICABLE':
      return 'No requiere recepción';
  }
}

export function paymentStatusLabel(status: PurchasePaymentStatus): string {
  switch (status) {
    case 'UNPAID':
      return 'Pendiente de pago';
    case 'PARTIAL':
      return 'Pago parcial';
    case 'PAID':
      return 'Pagada';
  }
}

export function destinationLabel(dest: PurchaseDestination): string {
  switch (dest) {
    case 'INVENTORY':
      return 'Inventario';
    case 'ORDER':
      return 'Pedido específico';
    case 'INTERNAL_CONSUMPTION':
      return 'Consumo interno';
    case 'UNASSIGNED':
      return 'Sin asignar';
  }
}
