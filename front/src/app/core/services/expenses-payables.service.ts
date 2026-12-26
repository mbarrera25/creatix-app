import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from './auth.service';
import { CatalogPage } from './catalog-page';
import { environment } from '../../../environments/environment';
import {
  PurchaseActor,
  PurchasePaymentStatus,
  ResolvedPurchaseRate,
} from './purchases.service';

export const expensesRoute = '/compras/gastos';
export const payablesRoute = '/compras/cuentas-por-pagar';

export type ExpenseCategory =
  | 'ELECTRICITY'
  | 'TRANSPORT'
  | 'CONSUMABLES'
  | 'INK'
  | 'PACKAGING'
  | 'EXTERNAL_SERVICES'
  | 'MAINTENANCE'
  | 'ADVERTISING'
  | 'RENT'
  | 'OTHER';

export type ExpenseScope = 'GENERAL' | 'ORDER';
export type ExpenseStatus = 'POSTED' | 'CANCELLED';

export type PurchasingPaymentMethod =
  | 'CASH'
  | 'TRANSFER'
  | 'PAGO_MOVIL'
  | 'ZELLE'
  | 'BINANCE'
  | 'POS'
  | 'OTHER';

export type PurchasePaymentRecordStatus = 'POSTED' | 'REVERSED';
export type PaymentRateDirection = 'MULTIPLY' | 'DIVIDE';

export const EXPENSE_CATEGORY_OPTIONS: { value: ExpenseCategory; label: string }[] = [
  { value: 'ELECTRICITY', label: 'Electricidad y servicios' },
  { value: 'TRANSPORT', label: 'Transporte y envíos' },
  { value: 'CONSUMABLES', label: 'Consumibles operativos' },
  { value: 'INK', label: 'Tintas y químicos' },
  { value: 'PACKAGING', label: 'Empaques y bolsas' },
  { value: 'EXTERNAL_SERVICES', label: 'Servicios externos' },
  { value: 'MAINTENANCE', label: 'Mantenimiento' },
  { value: 'ADVERTISING', label: 'Publicidad y marketing' },
  { value: 'RENT', label: 'Alquiler y local' },
  { value: 'OTHER', label: 'Otros gastos' },
];

export const PAYMENT_METHOD_OPTIONS: {
  value: PurchasingPaymentMethod;
  label: string;
}[] = [
  { value: 'TRANSFER', label: 'Transferencia bancaria' },
  { value: 'PAGO_MOVIL', label: 'Pago Móvil' },
  { value: 'ZELLE', label: 'Zelle' },
  { value: 'CASH', label: 'Efectivo' },
  { value: 'BINANCE', label: 'Binance / USDT' },
  { value: 'POS', label: 'Punto de venta' },
  { value: 'OTHER', label: 'Otro método' },
];

export function expenseCategoryLabel(cat: ExpenseCategory | string): string {
  return (
    EXPENSE_CATEGORY_OPTIONS.find((o) => o.value === cat)?.label ?? cat
  );
}

export function paymentMethodLabel(
  method: PurchasingPaymentMethod | string | null | undefined,
): string {
  if (!method) return '—';
  return PAYMENT_METHOD_OPTIONS.find((o) => o.value === method)?.label ?? method;
}

export interface ExpenseCurrencyTotal {
  currencyCode: string;
  totalAmount: string;
  count: number;
}

export interface ExpenseFormOptions {
  canManage: boolean;
  branches: { id: string; name: string }[];
  suppliers: { id: string; name: string; documentDisplay: string | null }[];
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

export interface ExpenseRecord {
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
  exchangeRateDate: string | null;
  exchangeRateSource: string | null;
  amount: string;
  baseAmount: string | null;
  paymentMethod: PurchasingPaymentMethod | null;
  receiptReference: string | null;
  notes: string | null;
  status: ExpenseStatus;
  cancelledAt: string | null;
  cancellationReason: string | null;
  createdBy: PurchaseActor;
  createdAt: string;
  updatedAt: string;
}

export interface ExpensePage extends CatalogPage<ExpenseRecord> {
  totalPages: number;
  stats: {
    totalPosted: number;
    totalCancelled: number;
    generalCount: number;
    orderCount: number;
    totalsByCurrency: ExpenseCurrencyTotal[];
  };
}

export interface ExpenseListQuery {
  page?: number;
  pageSize?: 5 | 10 | 20 | 50;
  search?: string;
  category?: 'all' | ExpenseCategory;
  scope?: 'all' | ExpenseScope;
  supplierId?: string;
  orderId?: string;
  currencyId?: string;
  status?: 'all' | ExpenseStatus;
  dateFrom?: string;
  dateTo?: string;
  sort?: 'recent' | '-recent' | 'amount' | '-amount' | 'number' | '-number';
}

export interface SaveExpensePayload {
  expenseDate: string;
  concept: string;
  category: ExpenseCategory;
  scope: ExpenseScope;
  branchId?: string | null;
  supplierId?: string | null;
  orderId?: string | null;
  currencyId: string;
  exchangeRateValue?: string | null;
  exchangeRateDate?: string | null;
  amount: string;
  paymentMethod?: PurchasingPaymentMethod | null;
  receiptReference?: string | null;
  notes?: string | null;
}

export interface PurchasePaymentRecord {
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
  reversedAt: string | null;
  reversalReason: string | null;
  recordedBy: PurchaseActor;
  createdAt: string;
}

export interface PayableCurrencySummary {
  currencyCode: string;
  totalAmount: string;
  paidAmount: string;
  balanceAmount: string;
  count: number;
}

export interface PayableItem {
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

export interface PayablesPage extends CatalogPage<PayableItem> {
  totalPages: number;
  summary: {
    pendingPurchasesCount: number;
    unpaidCount: number;
    partialCount: number;
    suppliersWithDebtCount: number;
    balancesByCurrency: PayableCurrencySummary[];
  };
}

export interface PayablesListQuery {
  page?: number;
  pageSize?: 5 | 10 | 20 | 50;
  search?: string;
  supplierId?: string;
  currencyId?: string;
  paymentStatus?: 'pending' | 'all' | PurchasePaymentStatus;
  dateFrom?: string;
  dateTo?: string;
  sort?: 'recent' | '-recent' | 'balance' | '-balance' | 'supplier' | '-supplier';
}

export interface SupplierPaymentsPage extends CatalogPage<PurchasePaymentRecord> {
  totalPages: number;
}

export interface ResolvedPaymentRate {
  paymentCurrencyId: string;
  paymentCurrencyCode: string;
  purchaseCurrencyId: string;
  purchaseCurrencyCode: string;
  sameCurrency: boolean;
  exchangeRateId: string | null;
  exchangeRateValue: string | null;
  rateDirection: PaymentRateDirection;
  exchangeRateDate: string | null;
  exchangeRateSource: string | null;
}

export interface CreatePurchasePaymentPayload {
  paymentMethod: PurchasingPaymentMethod;
  currencyId: string;
  amount: string;
  exchangeRateValue?: string | null;
  rateDirection?: PaymentRateDirection | null;
  reference?: string | null;
  paymentDate: string;
  notes?: string | null;
  idempotencyKey?: string | null;
}

@Injectable({ providedIn: 'root' })
export class ExpensesPayablesService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly expensesUrl = `${environment.apiUrl}/tenants/active/expenses`;
  private readonly payablesUrl = `${environment.apiUrl}/tenants/active/payables`;

  getExpenseFormOptions(): Promise<ExpenseFormOptions> {
    return firstValueFrom(
      this.http.get<ExpenseFormOptions>(`${this.expensesUrl}/form-options`, this.options()),
    );
  }

  resolveExpenseRate(
    currencyId: string,
    expenseDate?: string,
  ): Promise<ResolvedPurchaseRate> {
    let params = new HttpParams().set('currencyId', currencyId);
    if (expenseDate) params = params.set('expenseDate', expenseDate);
    return firstValueFrom(
      this.http.get<ResolvedPurchaseRate>(`${this.expensesUrl}/resolve-rate`, {
        ...this.options(),
        params,
      }),
    );
  }

  listExpenses(query: ExpenseListQuery = {}): Promise<ExpensePage> {
    let params = new HttpParams();
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') {
        params = params.set(k, String(v));
      }
    }
    return firstValueFrom(
      this.http.get<ExpensePage>(this.expensesUrl, { ...this.options(), params }),
    );
  }

  createExpense(payload: SaveExpensePayload): Promise<ExpenseRecord> {
    return firstValueFrom(
      this.http.post<ExpenseRecord>(this.expensesUrl, payload, this.options()),
    );
  }

  updateExpense(
    id: string,
    payload: Partial<SaveExpensePayload>,
  ): Promise<ExpenseRecord> {
    return firstValueFrom(
      this.http.patch<ExpenseRecord>(
        `${this.expensesUrl}/${id}`,
        payload,
        this.options(),
      ),
    );
  }

  cancelExpense(id: string, reason: string): Promise<ExpenseRecord> {
    return firstValueFrom(
      this.http.post<ExpenseRecord>(
        `${this.expensesUrl}/${id}/cancel`,
        { reason },
        this.options(),
      ),
    );
  }

  listPayables(query: PayablesListQuery = {}): Promise<PayablesPage> {
    let params = new HttpParams();
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') {
        params = params.set(k, String(v));
      }
    }
    return firstValueFrom(
      this.http.get<PayablesPage>(this.payablesUrl, {
        ...this.options(),
        params,
      }),
    );
  }

  resolvePaymentRate(
    purchaseId: string,
    currencyId: string,
    paymentDate?: string,
  ): Promise<ResolvedPaymentRate> {
    let params = new HttpParams()
      .set('purchaseId', purchaseId)
      .set('currencyId', currencyId);
    if (paymentDate) params = params.set('paymentDate', paymentDate);
    return firstValueFrom(
      this.http.get<ResolvedPaymentRate>(`${this.payablesUrl}/resolve-rate`, {
        ...this.options(),
        params,
      }),
    );
  }

  listSupplierPayments(
    supplierId: string,
    page = 1,
    pageSize: 5 | 10 | 20 | 50 = 10,
  ): Promise<SupplierPaymentsPage> {
    const params = new HttpParams()
      .set('page', String(page))
      .set('pageSize', String(pageSize));
    return firstValueFrom(
      this.http.get<SupplierPaymentsPage>(
        `${this.payablesUrl}/suppliers/${supplierId}/payments`,
        { ...this.options(), params },
      ),
    );
  }

  private options() {
    return {
      headers: {
        Authorization: `Bearer ${this.auth.getAccessToken()}`,
      },
    };
  }
}
