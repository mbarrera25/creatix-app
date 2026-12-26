import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from './auth.service';
import { CatalogPage } from './catalog-page';
import { ClientDeliverySnapshot } from './clients.service';
import { environment } from '../../../environments/environment';

export const ordersRoute = '/pedidos';
export const newOrderRoute = '/pedidos/nuevo';

export type OrderStatus = 'DRAFT' | 'CONFIRMED' | 'DELIVERED' | 'CANCELLED';
export type OrderPaymentStatus = 'UNPAID' | 'PARTIAL' | 'PAID' | 'REFUNDED';
export type OrderProductionStatus =
  | 'PENDING'
  | 'IN_DESIGN'
  | 'IN_PRODUCTION'
  | 'READY'
  | 'NOT_APPLICABLE';

export type CommercialPermission =
  | 'ORDERS_VIEW'
  | 'ORDERS_MANAGE'
  | 'ORDERS_REASSIGN'
  | 'ORDERS_PAYMENTS_MANAGE'
  | 'ORDERS_PAYMENTS_REVERSE'
  | 'ORDERS_DELIVERIES_MANAGE'
  | 'ORDERS_PRODUCTION_MANAGE'
  | 'ORDERS_CANCEL';

export interface OrderActor {
  id: string;
  fullName: string;
  initials: string;
  email: string;
  isActiveMember: boolean;
}

export interface OrderOwnerOption extends OrderActor {
  role: string;
}

export interface OrderCatalogVariantOption {
  productId: string;
  productCode: string;
  productName: string;
  productType: string;
  inventoryControl: string;
  customizable: boolean;
  variantId: string;
  variantLabel: string;
  sku: string | null;
  availableQuantity: string | null;
  stockStatus: 'IN_STOCK' | 'OUT_OF_STOCK' | 'NOT_APPLICABLE';
}

export interface OrderFormOptionItem {
  id: string;
  name: string;
  code?: string | null;
}

export interface OrderDeliveryMethodOption extends OrderFormOptionItem {
  requiresAddress: boolean;
  requiresDate: boolean;
  allowsAdditionalCost: boolean;
  requiresTracking: boolean;
}

export type CustomizationApprovalStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'CHANGES_REQUESTED';

export type CustomizationAttachmentKind = 'ORIGINAL' | 'PRINTABLE';

export interface OrderCustomizationAttachment {
  id: string;
  kind: CustomizationAttachmentKind;
  originalFileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  uploadedByUserId: string;
  createdAt: string;
}

export interface OrderLineCustomization {
  id: string;
  orderId: string;
  orderLineId: string;
  sequenceNumber: number;
  techniqueId: string;
  techniqueNameSnapshot: string;
  locationId: string;
  locationNameSnapshot: string;
  widthCm: string | null;
  heightCm: string | null;
  printCount: number;
  unitIndex: number | null;
  approvalStatus: CustomizationApprovalStatus;
  approvedAt: string | null;
  approvedByUserId: string | null;
  notes: string | null;
  productionBatchRef: string | null;
  dtfReady: boolean;
  attachments: OrderCustomizationAttachment[];
  createdAt: string;
  updatedAt: string;
}

export interface OrderLineCustomizationInput {
  id?: string | null;
  techniqueId: string;
  locationId: string;
  widthCm?: string | null;
  heightCm?: string | null;
  printCount: number;
  unitIndex?: number | null;
  approvalStatus?: CustomizationApprovalStatus;
  notes?: string | null;
}

export interface ProductCustomizationRule {
  id: string;
  techniqueId: string;
  techniqueName: string;
  locationId: string;
  locationName: string;
  minWidthCm: string | null;
  maxWidthCm: string | null;
  minHeightCm: string | null;
  maxHeightCm: string | null;
  dimensionNotes: string | null;
}

export interface ResolvedOrderRate {
  currencyId: string;
  currencyCode: string;
  baseCurrencyId: string | null;
  baseCurrencyCode: string | null;
  exchangeRateId: string | null;
  exchangeRateValue: string | null;
  exchangeRateDate: string | null;
  exchangeRateSource: string | null;
}

export interface OrderCurrencyOption {
  id: string;
  code: string;
  name: string;
  symbol: string;
  isDefault: boolean;
  isBase: boolean;
  latestRateToBase?: string | null;
  latestRateDate?: string | null;
  latestRateSource?: string | null;
  latestRateId?: string | null;
}

export interface OrderCampaignOption {
  id: string;
  name: string;
  status: string;
  isPermanent: boolean;
}

export type OrderPaymentMethod =
  | 'CASH'
  | 'TRANSFER'
  | 'PAGO_MOVIL'
  | 'ZELLE'
  | 'BINANCE'
  | 'POS'
  | 'OTHER';

export type OrderPaymentRecordStatus = 'POSTED' | 'REVERSED';
export type OrderDeliveryStatus =
  | 'SCHEDULED'
  | 'IN_TRANSIT'
  | 'DELIVERED'
  | 'FAILED';

export interface OrderCancellationReasonOption {
  id: string;
  name: string;
  code: string;
  requiresObservations: boolean;
}

export interface OrderPaymentItem {
  id: string;
  orderId: string;
  paymentMethod: OrderPaymentMethod;
  currencyId: string;
  currencyCode: string;
  amount: string;
  exchangeRateId: string | null;
  exchangeRateToOrder: string;
  orderCurrencyAmount: string;
  vesExchangeRate: string | null;
  vesEquivalentAmount: string | null;
  reference: string | null;
  paymentDate: string;
  notes: string | null;
  status: OrderPaymentRecordStatus;
  recordedByUserId: string;
  recordedByName: string;
  reversedAt: string | null;
  reversedByUserId: string | null;
  reversedByName: string | null;
  reversalReason: string | null;
  createdAt: string;
}

export interface OrderDeliveryLineItem {
  id: string;
  orderLineId: string;
  productNameSnapshot: string;
  variantLabelSnapshot: string;
  quantity: string;
}

export interface OrderDeliveryItem {
  id: string;
  orderId: string;
  deliveryNumber: number;
  deliveryMethodId: string | null;
  deliveryMethodNameSnapshot: string | null;
  deliverySnapshot: ClientDeliverySnapshot;
  scheduledDate: string | null;
  actualDeliveryDate: string | null;
  status: OrderDeliveryStatus;
  trackingNumber: string | null;
  courierAgency: string | null;
  logisticsResponsibleUserId: string | null;
  logisticsResponsibleName: string | null;
  receivedByName: string | null;
  notes: string | null;
  hasEvidence: boolean;
  evidenceFileName: string | null;
  evidenceMimeType: string | null;
  recordedByUserId: string;
  recordedByName: string;
  lines: OrderDeliveryLineItem[];
  createdAt: string;
}

export interface RecordOrderPaymentPayload {
  paymentMethod: OrderPaymentMethod;
  currencyId: string;
  amount: string;
  exchangeRateToOrder?: string | null;
  vesExchangeRate?: string | null;
  reference?: string | null;
  paymentDate?: string;
  notes?: string | null;
}

export interface RecordOrderDeliveryPayload {
  status?: OrderDeliveryStatus;
  scheduledDate?: string | null;
  actualDeliveryDate?: string | null;
  trackingNumber?: string | null;
  courierAgency?: string | null;
  logisticsResponsibleUserId?: string | null;
  receivedByName?: string | null;
  notes?: string | null;
  idempotencyKey?: string | null;
  lines: { orderLineId: string; quantity: string }[];
}

export interface OrderFormOptions {
  currentUserId: string;
  permissions: CommercialPermission[];
  branches: OrderFormOptionItem[];
  salesChannels: OrderFormOptionItem[];
  deliveryMethods: OrderDeliveryMethodOption[];
  currencies: OrderCurrencyOption[];
  defaultCurrencyId: string | null;
  baseCurrencyId: string | null;
  baseCurrencyCode: string | null;
  techniques: OrderFormOptionItem[];
  locations: OrderFormOptionItem[];
  cancellationReasons: OrderCancellationReasonOption[];
  campaigns: OrderCampaignOption[];
  owners: OrderOwnerOption[];
}

export interface OrderLineInput {
  id?: string | null;
  productId: string;
  variantId: string;
  quantity: string;
  unitPrice: string;
  lineDiscountAmount?: string;
  requiresCustomization?: boolean;
  notes?: string | null;
}

export interface CreateOrderPayload {
  clientId: string;
  branchId: string;
  campaignId: string | null;
  salesChannelId: string | null;
  deliveryMethodId: string | null;
  currencyId: string;
  orderDate: string;
  estimatedDeliveryDate: string | null;
  deliveryAddressId: string | null;
  deliveryContactId: string | null;
  courierAgencyId?: string | null;
  courierAgencyName?: string | null;
  courierAgencyCode?: string | null;
  courierAgencyBranch?: string | null;
  courierAgencyState?: string | null;
  courierAgencyCity?: string | null;
  courierAgencyAddress?: string | null;
  recipientName?: string | null;
  recipientDocument?: string | null;
  recipientPhone?: string | null;
  ownerUserId?: string | null;
  notes: string | null;
  orderDiscountAmount?: string;
  exchangeRateValue?: string | null;
  exchangeRateDate?: string | null;
  lines: OrderLineInput[];
  confirm: boolean;
}

export interface UpdateOrderPayload {
  clientId?: string;
  branchId?: string;
  campaignId?: string | null;
  salesChannelId?: string | null;
  deliveryMethodId?: string | null;
  currencyId?: string;
  orderDate?: string;
  estimatedDeliveryDate?: string | null;
  deliveryAddressId?: string | null;
  deliveryContactId?: string | null;
  courierAgencyId?: string | null;
  courierAgencyName?: string | null;
  courierAgencyCode?: string | null;
  courierAgencyBranch?: string | null;
  courierAgencyState?: string | null;
  courierAgencyCity?: string | null;
  courierAgencyAddress?: string | null;
  recipientName?: string | null;
  recipientDocument?: string | null;
  recipientPhone?: string | null;
  notes?: string | null;
  orderDiscountAmount?: string;
  exchangeRateValue?: string | null;
  exchangeRateDate?: string | null;
  lines?: OrderLineInput[];
}

export interface OrderLineItem {
  id: string;
  lineNumber: number;
  productId: string;
  variantId: string;
  productCodeSnapshot: string;
  productNameSnapshot: string;
  variantLabelSnapshot: string;
  skuSnapshot: string | null;
  productTypeSnapshot: string;
  inventoryControlSnapshot: string;
  isCustomizable: boolean;
  requiresCustomization: boolean;
  quantity: string;
  unitPrice: string;
  lineDiscountAmount: string;
  lineSubtotal: string;
  deliveredQuantity: string;
  notes: string | null;
  availableQuantity: string | null;
  stockStatus: 'IN_STOCK' | 'OUT_OF_STOCK' | 'NOT_APPLICABLE';
  customizations: OrderLineCustomization[];
}

export interface OrderEventItem {
  id: string;
  eventType: string;
  actor: OrderActor;
  previousOwner: OrderActor | null;
  newOwner: OrderActor | null;
  summary: string;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface OrderSummary {
  id: string;
  tenantId: string;
  orderNumber: string;
  clientId: string;
  clientName: string;
  clientWhatsapp: string | null;
  branchId: string;
  branchName: string;
  campaignId: string | null;
  campaignName: string | null;
  salesChannelId: string | null;
  salesChannelName: string | null;
  deliveryMethodId: string | null;
  deliveryMethodName: string | null;
  currencyId: string;
  currencyCode: string;
  orderDate: string;
  estimatedDeliveryDate: string | null;
  status: OrderStatus;
  paymentStatus: OrderPaymentStatus;
  productionStatus: OrderProductionStatus;
  linesCount: number;
  totalUnits: string;
  subtotalAmount: string;
  lineDiscountsTotal: string;
  orderDiscountAmount: string;
  discountAmount: string;
  totalAmount: string;
  paidAmount: string;
  balanceAmount: string;
  baseCurrencyId: string | null;
  baseCurrencyCode: string | null;
  exchangeRateId: string | null;
  exchangeRateValue: string | null;
  exchangeRateDate: string | null;
  exchangeRateSource: string | null;
  baseTotalAmount: string | null;
  owner: OrderActor;
  createdBy: OrderActor;
  updatedBy: OrderActor;
  confirmedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OrderDetail extends OrderSummary {
  deliveryAddressId: string | null;
  deliveryContactId: string | null;
  deliveryMethodSnapshot: OrderDeliveryMethodOption | null;
  deliverySnapshot: ClientDeliverySnapshot;
  notes: string | null;
  cancelledAt: string | null;
  cancellationReasonId: string | null;
  cancellationReasonNameSnapshot: string | null;
  cancellationObservations: string | null;
  deliveredAt: string | null;
  lines: OrderLineItem[];
  payments: OrderPaymentItem[];
  deliveries: OrderDeliveryItem[];
  events: OrderEventItem[];
}

export type OrderSortOption =
  | 'recent'
  | 'oldest'
  | 'total_desc'
  | 'total_asc'
  | 'number';

export interface OrderListQuery {
  page: number;
  pageSize: 10 | 20 | 50;
  search: string;
  scope: 'all' | 'mine';
  ownerUserId: string;
  status: '' | OrderStatus;
  paymentStatus?: '' | OrderPaymentStatus;
  productionStatus?: '' | OrderProductionStatus;
  campaignId: string;
  salesChannelId?: string;
  currencyId?: string;
  clientId?: string;
  dateFrom?: string;
  dateTo?: string;
  sort?: OrderSortOption;
}

export interface OrderReceipt {
  tenantName: string;
  orderNumber: string;
  emittedAt: string;
  whatsappText: string;
  order: OrderDetail;
}

export interface CommercialDashboardQuery {
  scope?: 'all' | 'mine';
  ownerUserId?: string;
  campaignId?: string;
  branchId?: string;
  dateFrom?: string;
  dateTo?: string;
}

export interface DashboardSalesCurrency {
  currencyCode: string;
  ordersCount: number;
  salesTotal: string;
  appliedPaidTotal: string;
  pendingBalanceTotal: string;
}

export interface DashboardCollectionCurrency {
  currencyCode: string;
  paymentsCount: number;
  collectedTotal: string;
  vesEquivalentTotal: string | null;
}

export interface DashboardOwnerSummary {
  owner: OrderActor;
  ordersCount: number;
  activeOrdersCount: number;
  pendingDeliveryCount: number;
  pendingPaymentCount: number;
}

export interface DashboardRecentPayment {
  id: string;
  orderId: string;
  orderNumber: string;
  clientName: string;
  paymentMethod: string;
  currencyCode: string;
  amount: string;
  orderCurrencyCode: string;
  orderCurrencyAmount: string;
  paymentDate: string;
  reference: string | null;
  recordedByName: string;
  orderOwnerName: string;
}

export interface CommercialDashboard {
  tenantName: string;
  generatedAt: string;
  kpis: {
    totalOrders: number;
    activeOrders: number;
    draftOrders: number;
    confirmedOrders: number;
    deliveredOrders: number;
    cancelledOrders: number;
    pendingDeliveryOrders: number;
    pendingPaymentOrders: number;
    pendingCustomizationApprovals: number;
  };
  salesByCurrency: DashboardSalesCurrency[];
  collectionsByCurrency: DashboardCollectionCurrency[];
  productionBreakdown: { status: OrderProductionStatus; count: number }[];
  byOwner: DashboardOwnerSummary[];
  recentOrders: OrderSummary[];
  recentPayments: DashboardRecentPayment[];
}

export interface CourierAgencyItem {
  id: string;
  courierCode: string;
  code: string;
  name: string;
  state: string;
  city: string;
  address: string;
}

export interface CourierAgenciesResponse {
  states: string[];
  cities: string[];
  agencies: CourierAgencyItem[];
}

export interface OrderPage extends CatalogPage<OrderSummary> {
  totalPages: number;
  stats: {
    total: number;
    draft: number;
    confirmed: number;
    delivered: number;
    cancelled: number;
    pendingBalance: number;
  };
}

@Injectable({ providedIn: 'root' })
export class OrdersService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly url = `${environment.apiUrl}/tenants/active/orders`;

  getFormOptions() {
    return firstValueFrom(
      this.http.get<OrderFormOptions>(`${this.url}/form-options`, this.options()),
    );
  }

  getDashboard(query: CommercialDashboardQuery = {}) {
    return firstValueFrom(
      this.http.get<CommercialDashboard>(`${this.url}/dashboard`, {
        ...this.options(),
        params: {
          ...(query.scope ? { scope: query.scope } : {}),
          ...(query.ownerUserId ? { ownerUserId: query.ownerUserId } : {}),
          ...(query.campaignId ? { campaignId: query.campaignId } : {}),
          ...(query.branchId ? { branchId: query.branchId } : {}),
          ...(query.dateFrom ? { dateFrom: query.dateFrom } : {}),
          ...(query.dateTo ? { dateTo: query.dateTo } : {}),
        },
      }),
    );
  }

  listOwners() {
    return firstValueFrom(
      this.http.get<OrderOwnerOption[]>(`${this.url}/owners`, this.options()),
    );
  }

  searchCatalogVariants(search = '', limit = 30) {
    return firstValueFrom(
      this.http.get<OrderCatalogVariantOption[]>(`${this.url}/catalog-variants`, {
        ...this.options(),
        params: { ...(search.trim() ? { search: search.trim() } : {}), limit },
      }),
    );
  }

  listCourierAgencies(query: {
    courier?: string;
    state?: string;
    city?: string;
    search?: string;
  } = {}) {
    return firstValueFrom(
      this.http.get<CourierAgenciesResponse>(`${this.url}/courier-agencies`, {
        ...this.options(),
        params: {
          ...(query.courier ? { courier: query.courier } : {}),
          ...(query.state ? { state: query.state } : {}),
          ...(query.city ? { city: query.city } : {}),
          ...(query.search ? { search: query.search } : {}),
        },
      }),
    );
  }

  downloadShippingLabelPdf(id: string) {
    return firstValueFrom(
      this.http.get(`${this.url}/${id}/shipping-label/pdf`, {
        ...this.options(),
        responseType: 'blob',
      }),
    );
  }

  list({
    status,
    paymentStatus,
    productionStatus,
    ownerUserId,
    campaignId,
    salesChannelId,
    currencyId,
    clientId,
    dateFrom,
    dateTo,
    sort,
    ...rest
  }: OrderListQuery) {
    return firstValueFrom(
      this.http.get<OrderPage>(this.url, {
        ...this.options(),
        params: {
          ...rest,
          ...(status ? { status } : {}),
          ...(paymentStatus ? { paymentStatus } : {}),
          ...(productionStatus ? { productionStatus } : {}),
          ...(ownerUserId ? { ownerUserId } : {}),
          ...(campaignId ? { campaignId } : {}),
          ...(salesChannelId ? { salesChannelId } : {}),
          ...(currencyId ? { currencyId } : {}),
          ...(clientId ? { clientId } : {}),
          ...(dateFrom ? { dateFrom } : {}),
          ...(dateTo ? { dateTo } : {}),
          ...(sort ? { sort } : {}),
        },
      }),
    );
  }

  getReceipt(id: string) {
    return firstValueFrom(
      this.http.get<OrderReceipt>(`${this.url}/${id}/receipt`, this.options()),
    );
  }

  downloadReceiptPdf(id: string) {
    return firstValueFrom(
      this.http.get(`${this.url}/${id}/receipt/pdf`, {
        ...this.options(),
        responseType: 'blob',
      }),
    );
  }

  find(id: string) {
    return firstValueFrom(
      this.http.get<OrderDetail>(`${this.url}/${id}`, this.options()),
    );
  }

  create(payload: CreateOrderPayload) {
    return firstValueFrom(
      this.http.post<OrderDetail>(this.url, payload, this.options()),
    );
  }

  update(id: string, payload: UpdateOrderPayload) {
    return firstValueFrom(
      this.http.patch<OrderDetail>(`${this.url}/${id}`, payload, this.options()),
    );
  }

  confirm(id: string) {
    return firstValueFrom(
      this.http.post<OrderDetail>(`${this.url}/${id}/confirm`, {}, this.options()),
    );
  }

  reassignOwner(id: string, ownerUserId: string, reason?: string | null) {
    return firstValueFrom(
      this.http.patch<OrderDetail>(
        `${this.url}/${id}/owner`,
        { ownerUserId, ...(reason ? { reason } : {}) },
        this.options(),
      ),
    );
  }

  resolveRate(currencyId: string, orderDate?: string) {
    return firstValueFrom(
      this.http.get<ResolvedOrderRate>(`${this.url}/resolve-rate`, {
        ...this.options(),
        params: { currencyId, ...(orderDate ? { orderDate } : {}) },
      }),
    );
  }

  getProductCustomizationRules(productId: string) {
    return firstValueFrom(
      this.http.get<ProductCustomizationRule[]>(
        `${this.url}/products/${productId}/customization-rules`,
        this.options(),
      ),
    );
  }

  saveLineCustomizations(
    orderId: string,
    lineId: string,
    customizations: OrderLineCustomizationInput[],
  ) {
    return firstValueFrom(
      this.http.put<OrderLineCustomization[]>(
        `${this.url}/${orderId}/lines/${lineId}/customizations`,
        { customizations },
        this.options(),
      ),
    );
  }

  updateCustomizationApproval(
    orderId: string,
    lineId: string,
    customizationId: string,
    approvalStatus: CustomizationApprovalStatus,
    notes?: string | null,
  ) {
    return firstValueFrom(
      this.http.patch<OrderLineCustomization>(
        `${this.url}/${orderId}/lines/${lineId}/customizations/${customizationId}/approval`,
        { approvalStatus, ...(notes !== undefined ? { notes } : {}) },
        this.options(),
      ),
    );
  }

  uploadCustomizationAttachment(
    orderId: string,
    lineId: string,
    customizationId: string,
    kind: CustomizationAttachmentKind,
    file: File,
  ) {
    const body = new FormData();
    body.append('kind', kind);
    body.append('file', file, file.name);
    return firstValueFrom(
      this.http.post<OrderCustomizationAttachment>(
        `${this.url}/${orderId}/lines/${lineId}/customizations/${customizationId}/attachments`,
        body,
        this.options(),
      ),
    );
  }

  downloadCustomizationAttachment(
    orderId: string,
    lineId: string,
    customizationId: string,
    attachmentId: string,
    inline = false,
  ) {
    return firstValueFrom(
      this.http.get(
        `${this.url}/${orderId}/lines/${lineId}/customizations/${customizationId}/attachments/${attachmentId}/download`,
        {
          ...this.options(),
          params: inline ? { inline: '1' } : undefined,
          responseType: 'blob',
        },
      ),
    );
  }

  removeCustomizationAttachment(
    orderId: string,
    lineId: string,
    customizationId: string,
    attachmentId: string,
  ) {
    return firstValueFrom(
      this.http.delete<void>(
        `${this.url}/${orderId}/lines/${lineId}/customizations/${customizationId}/attachments/${attachmentId}`,
        this.options(),
      ),
    );
  }

  recordPayment(orderId: string, payload: RecordOrderPaymentPayload) {
    return firstValueFrom(
      this.http.post<OrderPaymentItem>(
        `${this.url}/${orderId}/payments`,
        payload,
        this.options(),
      ),
    );
  }

  reversePayment(orderId: string, paymentId: string, reason: string) {
    return firstValueFrom(
      this.http.post<OrderPaymentItem>(
        `${this.url}/${orderId}/payments/${paymentId}/reverse`,
        { reason },
        this.options(),
      ),
    );
  }

  updateProductionStatus(
    orderId: string,
    productionStatus: OrderProductionStatus,
    notes?: string | null,
  ) {
    return firstValueFrom(
      this.http.patch<OrderDetail>(
        `${this.url}/${orderId}/production-status`,
        { productionStatus, ...(notes ? { notes } : {}) },
        this.options(),
      ),
    );
  }

  cancelOrder(orderId: string, reasonId: string, observations?: string | null) {
    return firstValueFrom(
      this.http.post<OrderDetail>(
        `${this.url}/${orderId}/cancel`,
        { reasonId, ...(observations ? { observations } : {}) },
        this.options(),
      ),
    );
  }

  recordDelivery(orderId: string, payload: RecordOrderDeliveryPayload) {
    return firstValueFrom(
      this.http.post<OrderDeliveryItem>(
        `${this.url}/${orderId}/deliveries`,
        payload,
        this.options(),
      ),
    );
  }

  updateDeliveryStatus(
    orderId: string,
    deliveryId: string,
    status: OrderDeliveryStatus,
    extra?: { actualDeliveryDate?: string; receivedByName?: string; trackingNumber?: string },
  ) {
    return firstValueFrom(
      this.http.patch<OrderDeliveryItem>(
        `${this.url}/${orderId}/deliveries/${deliveryId}/status`,
        { status, ...extra },
        this.options(),
      ),
    );
  }

  uploadDeliveryEvidence(orderId: string, deliveryId: string, file: File) {
    const body = new FormData();
    body.append('file', file, file.name);
    return firstValueFrom(
      this.http.post<OrderDeliveryItem>(
        `${this.url}/${orderId}/deliveries/${deliveryId}/evidence`,
        body,
        this.options(),
      ),
    );
  }

  downloadDeliveryEvidence(orderId: string, deliveryId: string) {
    return firstValueFrom(
      this.http.get(`${this.url}/${orderId}/deliveries/${deliveryId}/evidence/download`, {
        ...this.options(),
        responseType: 'blob',
      }),
    );
  }

  private options() {
    const token = this.auth.getAccessToken();
    return {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    };
  }
}
