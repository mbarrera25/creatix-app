import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from './auth.service';
import { CatalogPage } from './catalog-page';
import { ClientDeliverySnapshot } from './clients.service';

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
  lines: OrderLineItem[];
  events: OrderEventItem[];
}

export interface OrderListQuery {
  page: number;
  pageSize: 10 | 20 | 50;
  search: string;
  scope: 'all' | 'mine';
  ownerUserId: string;
  status: '' | OrderStatus;
  campaignId: string;
}

export interface OrderPage extends CatalogPage<OrderSummary> {
  totalPages: number;
  stats: {
    total: number;
    draft: number;
    confirmed: number;
    delivered: number;
    cancelled: number;
  };
}

@Injectable({ providedIn: 'root' })
export class OrdersService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly url = 'http://localhost:3000/api/tenants/active/orders';

  getFormOptions() {
    return firstValueFrom(
      this.http.get<OrderFormOptions>(`${this.url}/form-options`, this.options()),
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

  list({ status, ownerUserId, campaignId, ...rest }: OrderListQuery) {
    return firstValueFrom(
      this.http.get<OrderPage>(this.url, {
        ...this.options(),
        params: {
          ...rest,
          ...(status ? { status } : {}),
          ...(ownerUserId ? { ownerUserId } : {}),
          ...(campaignId ? { campaignId } : {}),
        },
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

  private options() {
    const token = this.auth.getAccessToken();
    return {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    };
  }
}
