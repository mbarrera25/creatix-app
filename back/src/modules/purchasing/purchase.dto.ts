import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  PurchaseDestination,
  PurchaseEventType,
  PurchaseLineItemType,
  PurchaseLineKind,
  PurchasePaymentStatus,
  PurchaseReceptionStatus,
  PurchaseStatus,
} from './purchase.entity';
import {
  PurchaseOrderAllocationResponseDto,
  PurchaseReceptionResponseDto,
} from './purchase-operations.dto';
import { PurchasePaymentResponseDto } from './expense-payment.dto';

export class PurchaseLineInputDto {
  @IsOptional()
  @IsUUID()
  id?: string | null;

  @IsEnum(PurchaseLineItemType)
  itemType: PurchaseLineItemType;

  @IsOptional()
  @IsEnum(PurchaseLineKind)
  lineKind?: PurchaseLineKind;

  @IsOptional()
  @IsUUID()
  productId?: string | null;

  @IsOptional()
  @IsUUID()
  variantId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  description?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  variantLabel?: string | null;

  @IsOptional()
  @IsUUID()
  unitOfMeasureId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  unitSymbol?: string | null;

  @IsNotEmpty()
  @Transform(({ value }) =>
    value === undefined || value === null ? '' : String(value),
  )
  @IsString()
  quantity: string;

  @IsNotEmpty()
  @Transform(({ value }) =>
    value === undefined || value === null ? '' : String(value),
  )
  @IsString()
  unitPrice: string;

  @IsOptional()
  @Transform(({ value }) =>
    value === undefined || value === null ? '0.00' : String(value),
  )
  @IsString()
  lineDiscountAmount?: string;

  @IsOptional()
  @IsEnum(PurchaseDestination)
  destination?: PurchaseDestination;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string | null;
}

export class CreatePurchaseDto {
  @IsUUID()
  supplierId: string;

  @IsUUID()
  branchId: string;

  @IsDateString()
  purchaseDate: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  supplierReference?: string | null;

  @IsUUID()
  currencyId: string;

  @IsOptional()
  @Transform(({ value }) =>
    value === undefined || value === null ? null : String(value),
  )
  @IsString()
  exchangeRateValue?: string | null;

  @IsOptional()
  @IsDateString()
  exchangeRateDate?: string | null;

  @IsOptional()
  @IsEnum(PurchaseDestination)
  defaultDestination?: PurchaseDestination;

  @IsOptional()
  @Transform(({ value }) =>
    value === undefined || value === null ? '0.00' : String(value),
  )
  @IsString()
  purchaseDiscountAmount?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;

  @IsOptional()
  @IsBoolean()
  confirm?: boolean;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PurchaseLineInputDto)
  lines: PurchaseLineInputDto[];
}

export class UpdatePurchaseDto {
  @IsOptional()
  @IsUUID()
  supplierId?: string;

  @IsOptional()
  @IsUUID()
  branchId?: string;

  @IsOptional()
  @IsDateString()
  purchaseDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  supplierReference?: string | null;

  @IsOptional()
  @IsUUID()
  currencyId?: string;

  @IsOptional()
  @IsUUID()
  orderId?: string;

  @IsOptional()
  @Transform(({ value }) =>
    value === undefined || value === null ? null : String(value),
  )
  @IsString()
  exchangeRateValue?: string | null;

  @IsOptional()
  @IsDateString()
  exchangeRateDate?: string | null;

  @IsOptional()
  @IsEnum(PurchaseDestination)
  defaultDestination?: PurchaseDestination;

  @IsOptional()
  @Transform(({ value }) =>
    value === undefined || value === null ? '0.00' : String(value),
  )
  @IsString()
  purchaseDiscountAmount?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;

  @IsOptional()
  @IsBoolean()
  confirm?: boolean;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PurchaseLineInputDto)
  lines?: PurchaseLineInputDto[];
}

export class CancelPurchaseDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  reason: string;
}

export class ResolvePurchaseRateQueryDto {
  @IsUUID()
  currencyId: string;

  @IsOptional()
  @IsDateString()
  purchaseDate?: string;
}

export class PurchaseCatalogQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(60)
  limit?: number;
}

export class PurchaseListQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @IsUUID()
  supplierId?: string;

  @IsOptional()
  @IsUUID()
  branchId?: string;

  @IsOptional()
  @IsUUID()
  currencyId?: string;

  @IsOptional()
  @IsUUID()
  orderId?: string;

  @IsOptional()
  @IsIn(['all', ...Object.values(PurchaseStatus)])
  status?: 'all' | PurchaseStatus;

  @IsOptional()
  @IsIn(['all', ...Object.values(PurchaseReceptionStatus)])
  receptionStatus?: 'all' | PurchaseReceptionStatus;

  @IsOptional()
  @IsIn(['all', ...Object.values(PurchasePaymentStatus)])
  paymentStatus?: 'all' | PurchasePaymentStatus;

  @IsOptional()
  @IsIn(['all', ...Object.values(PurchaseDestination)])
  destination?: 'all' | PurchaseDestination;

  @IsOptional()
  @IsDateString()
  dateFrom?: string;

  @IsOptional()
  @IsDateString()
  dateTo?: string;

  @IsOptional()
  @IsIn(['recent', '-recent', 'number', '-number', 'total', '-total'])
  sort?: 'recent' | '-recent' | 'number' | '-number' | 'total' | '-total';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsIn([5, 10, 20, 50])
  pageSize?: 5 | 10 | 20 | 50;
}

export interface PurchaseActorDto {
  id: string;
  fullName: string;
  initials: string;
  email: string;
}

export interface PurchaseCatalogVariantOptionDto {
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

export interface PurchaseFormOptionsResponseDto {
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

export interface ResolvedPurchaseRateDto {
  currencyId: string;
  currencyCode: string;
  baseCurrencyId: string | null;
  baseCurrencyCode: string | null;
  exchangeRateId: string | null;
  exchangeRateValue: string | null;
  exchangeRateDate: Date | null;
  exchangeRateSource: string | null;
}

export interface PurchaseLineResponseDto {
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

export interface PurchaseEventResponseDto {
  id: string;
  eventType: PurchaseEventType;
  actor: PurchaseActorDto;
  summary: string;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

export interface PurchaseSummaryDto {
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
  exchangeRateDate: Date | null;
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
  confirmedAt: Date | null;
  cancelledAt: Date | null;
  createdBy: PurchaseActorDto;
  createdAt: Date;
  updatedAt: Date;
}

export interface PurchaseDetailDto extends PurchaseSummaryDto {
  notes: string | null;
  cancellationReason: string | null;
  lines: PurchaseLineResponseDto[];
  allocations: PurchaseOrderAllocationResponseDto[];
  receptions: PurchaseReceptionResponseDto[];
  payments: PurchasePaymentResponseDto[];
  events: PurchaseEventResponseDto[];
}

export interface PurchasePageDto {
  items: PurchaseSummaryDto[];
  total: number;
  page: number;
  pageSize: number;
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

export class PurchasingDashboardQueryDto {
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @IsOptional()
  @IsUUID()
  currencyId?: string;

  @IsOptional()
  @IsUUID()
  analysisCurrencyId?: string;

  @IsOptional()
  @IsDateString()
  dateFrom?: string;

  @IsOptional()
  @IsDateString()
  dateTo?: string;
}

export interface PurchasingCurrencyPurchaseSummaryDto {
  currencyCode: string;
  count: number;
  totalAmount: string;
  paidAmount: string;
  balanceAmount: string;
}

export interface PurchasingCurrencyExpenseSummaryDto {
  currencyCode: string;
  count: number;
  totalAmount: string;
  generalCount: number;
  generalAmount: string;
  orderCount: number;
  orderAmount: string;
}

export interface PurchasingCurrencyPaymentSummaryDto {
  currencyCode: string;
  count: number;
  totalAmount: string;
}

export interface PurchasingCurrencyPayableSummaryDto {
  currencyCode: string;
  count: number;
  balanceAmount: string;
}

export interface PurchasingWeeklySeriesPointDto {
  label: string;
  dateFrom: string;
  dateTo: string;
  purchasesAmount: string;
  expensesAmount: string;
  incompleteCount: number;
}

export interface PurchasingDashboardUpcomingPayableDto {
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

export interface PurchasingDashboardRecentPurchaseDto {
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

export interface PurchasingDashboardResponseDto {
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
  purchasesByCurrency: PurchasingCurrencyPurchaseSummaryDto[];
  expensesByCurrency: PurchasingCurrencyExpenseSummaryDto[];
  paymentsByCurrency: PurchasingCurrencyPaymentSummaryDto[];
  pendingPayablesByCurrency: PurchasingCurrencyPayableSummaryDto[];
  weeklySeries: {
    analysisCurrencyCode: string | null;
    hasIncompleteConversions: boolean;
    incompleteConversionCount: number;
    points: PurchasingWeeklySeriesPointDto[];
  };
  upcomingPayables: PurchasingDashboardUpcomingPayableDto[];
  recentPurchases: PurchasingDashboardRecentPurchaseDto[];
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
