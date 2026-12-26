import { Transform, Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';
import {
  ExpenseCategory,
  ExpenseScope,
  ExpenseStatus,
  PaymentRateDirection,
  PurchasePaymentRecordStatus,
  PurchasingPaymentMethod,
} from './expense-payment.entity';
import { PurchaseActorDto } from './purchase.dto';
import { PurchasePaymentStatus } from './purchase.entity';

// ===== Gastos empresariales (CREAT-61 / CRX-072) =====

export class CreateExpenseDto {
  @IsDateString()
  expenseDate: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  concept: string;

  @IsEnum(ExpenseCategory)
  category: ExpenseCategory;

  @IsEnum(ExpenseScope)
  scope: ExpenseScope;

  @IsOptional()
  @IsUUID()
  branchId?: string | null;

  @IsOptional()
  @IsUUID()
  supplierId?: string | null;

  @IsOptional()
  @IsUUID()
  orderId?: string | null;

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

  @IsNotEmpty()
  @Transform(({ value }) =>
    value === undefined || value === null ? '' : String(value),
  )
  @IsString()
  amount: string;

  @IsOptional()
  @IsEnum(PurchasingPaymentMethod)
  paymentMethod?: PurchasingPaymentMethod | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  receiptReference?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;
}

export class UpdateExpenseDto {
  @IsOptional()
  @IsDateString()
  expenseDate?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  concept?: string;

  @IsOptional()
  @IsEnum(ExpenseCategory)
  category?: ExpenseCategory;

  @IsOptional()
  @IsEnum(ExpenseScope)
  scope?: ExpenseScope;

  @IsOptional()
  @IsUUID()
  branchId?: string | null;

  @IsOptional()
  @IsUUID()
  supplierId?: string | null;

  @IsOptional()
  @IsUUID()
  orderId?: string | null;

  @IsOptional()
  @IsUUID()
  currencyId?: string;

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
  @Transform(({ value }) =>
    value === undefined || value === null ? undefined : String(value),
  )
  @IsString()
  amount?: string;

  @IsOptional()
  @IsEnum(PurchasingPaymentMethod)
  paymentMethod?: PurchasingPaymentMethod | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  receiptReference?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;
}

export class CancelExpenseDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  reason: string;
}

export class ResolveExpenseRateQueryDto {
  @IsUUID()
  currencyId: string;

  @IsOptional()
  @IsDateString()
  expenseDate?: string;
}

export class ExpenseListQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @IsIn(['all', ...Object.values(ExpenseCategory)])
  category?: 'all' | ExpenseCategory;

  @IsOptional()
  @IsIn(['all', ...Object.values(ExpenseScope)])
  scope?: 'all' | ExpenseScope;

  @IsOptional()
  @IsUUID()
  supplierId?: string;

  @IsOptional()
  @IsUUID()
  orderId?: string;

  @IsOptional()
  @IsUUID()
  currencyId?: string;

  @IsOptional()
  @IsIn(['all', ...Object.values(ExpenseStatus)])
  status?: 'all' | ExpenseStatus;

  @IsOptional()
  @IsDateString()
  dateFrom?: string;

  @IsOptional()
  @IsDateString()
  dateTo?: string;

  @IsOptional()
  @IsIn(['recent', '-recent', 'amount', '-amount', 'number', '-number'])
  sort?: 'recent' | '-recent' | 'amount' | '-amount' | 'number' | '-number';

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

export interface ExpenseCurrencyTotalDto {
  currencyCode: string;
  totalAmount: string;
  count: number;
}

export interface ExpenseFormOptionsResponseDto {
  canManage: boolean;
  branches: { id: string; name: string }[];
  suppliers: {
    id: string;
    name: string;
    documentDisplay: string | null;
  }[];
  orders: {
    id: string;
    orderNumber: string;
    clientName: string;
    orderDate: string;
    currencyCode: string;
    totalAmount: string;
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
}

export interface ExpenseResponseDto {
  id: string;
  tenantId: string;
  expenseNumber: string;
  expenseDate: string;
  concept: string;
  category: ExpenseCategory;
  scope: ExpenseScope;
  branchId: string | null;
  branchName: string | null;
  supplierId: string | null;
  supplierName: string | null;
  orderId: string | null;
  orderNumber: string | null;
  currencyId: string;
  currencyCode: string;
  baseCurrencyId: string | null;
  baseCurrencyCode: string | null;
  exchangeRateId: string | null;
  exchangeRateValue: string | null;
  exchangeRateDate: Date | null;
  exchangeRateSource: string | null;
  amount: string;
  baseAmount: string | null;
  paymentMethod: PurchasingPaymentMethod | null;
  receiptReference: string | null;
  notes: string | null;
  status: ExpenseStatus;
  cancelledAt: Date | null;
  cancellationReason: string | null;
  createdBy: PurchaseActorDto;
  createdAt: Date;
  updatedAt: Date;
}

export interface ExpensePageDto {
  items: ExpenseResponseDto[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  stats: {
    totalPosted: number;
    totalCancelled: number;
    generalCount: number;
    orderCount: number;
    totalsByCurrency: ExpenseCurrencyTotalDto[];
  };
}

// ===== Pagos a proveedores y Cuentas por pagar (CREAT-65 / CRX-076) =====

export class CreatePurchasePaymentDto {
  @IsEnum(PurchasingPaymentMethod)
  paymentMethod: PurchasingPaymentMethod;

  @IsUUID()
  currencyId: string;

  @IsNotEmpty()
  @Transform(({ value }) =>
    value === undefined || value === null ? '' : String(value),
  )
  @IsString()
  amount: string;

  @IsOptional()
  @Transform(({ value }) =>
    value === undefined || value === null ? null : String(value),
  )
  @IsString()
  exchangeRateValue?: string | null;

  @IsOptional()
  @IsEnum(PaymentRateDirection)
  rateDirection?: PaymentRateDirection | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  reference?: string | null;

  @IsDateString()
  paymentDate: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  idempotencyKey?: string | null;
}

export class ReversePurchasePaymentDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  reason: string;
}

export class ResolvePaymentRateQueryDto {
  @IsUUID()
  purchaseId: string;

  @IsUUID()
  currencyId: string;

  @IsOptional()
  @IsDateString()
  paymentDate?: string;
}

export class PayablesListQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @IsUUID()
  supplierId?: string;

  @IsOptional()
  @IsUUID()
  currencyId?: string;

  @IsOptional()
  @IsIn(['pending', 'all', ...Object.values(PurchasePaymentStatus)])
  paymentStatus?: 'pending' | 'all' | PurchasePaymentStatus;

  @IsOptional()
  @IsDateString()
  dateFrom?: string;

  @IsOptional()
  @IsDateString()
  dateTo?: string;

  @IsOptional()
  @IsIn(['recent', '-recent', 'balance', '-balance', 'supplier', '-supplier'])
  sort?:
    'recent' | '-recent' | 'balance' | '-balance' | 'supplier' | '-supplier';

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

export class SupplierPaymentsQueryDto {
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

export interface PurchasePaymentResponseDto {
  id: string;
  purchaseId: string;
  purchaseNumber: string;
  supplierId: string;
  supplierName: string;
  paymentMethod: PurchasingPaymentMethod;
  currencyId: string;
  currencyCode: string;
  amount: string;
  purchaseCurrencyCode: string;
  exchangeRateId: string | null;
  exchangeRateValue: string;
  rateDirection: PaymentRateDirection;
  purchaseCurrencyAmount: string;
  baseCurrencyCode: string | null;
  baseExchangeRate: string | null;
  baseEquivalentAmount: string | null;
  reference: string | null;
  paymentDate: string;
  notes: string | null;
  status: PurchasePaymentRecordStatus;
  reversedAt: Date | null;
  reversalReason: string | null;
  recordedBy: PurchaseActorDto;
  createdAt: Date;
}

export interface PayableCurrencySummaryDto {
  currencyCode: string;
  totalAmount: string;
  paidAmount: string;
  balanceAmount: string;
  count: number;
}

export interface PayableItemDto {
  purchaseId: string;
  purchaseNumber: string;
  supplierId: string;
  supplierName: string;
  supplierDocument: string | null;
  branchName: string;
  purchaseDate: string;
  supplierReference: string | null;
  currencyId: string;
  currencyCode: string;
  baseCurrencyCode: string | null;
  totalAmount: string;
  paidAmount: string;
  balanceAmount: string;
  baseTotalAmount: string | null;
  paymentStatus: PurchasePaymentStatus;
  paymentsCount: number;
  lastPaymentDate: string | null;
}

export interface PayablesPageDto {
  items: PayableItemDto[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  summary: {
    pendingPurchasesCount: number;
    unpaidCount: number;
    partialCount: number;
    suppliersWithDebtCount: number;
    balancesByCurrency: PayableCurrencySummaryDto[];
  };
}

export interface SupplierPaymentsPageDto {
  items: PurchasePaymentResponseDto[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface ResolvedPaymentRateDto {
  paymentCurrencyId: string;
  paymentCurrencyCode: string;
  purchaseCurrencyId: string;
  purchaseCurrencyCode: string;
  sameCurrency: boolean;
  exchangeRateId: string | null;
  exchangeRateValue: string | null;
  rateDirection: PaymentRateDirection;
  exchangeRateDate: Date | null;
  exchangeRateSource: string | null;
}
