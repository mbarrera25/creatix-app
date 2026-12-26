import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  CxActionMenu,
  CxBadge,
  CxBreadcrumb,
  CxButton,
  CxCard,
  CxDrawer,
  CxEmptyState,
  CxMenuAction,
  CxPagination,
  CxStatCard,
  CxTable,
} from '@creatix/components';
import {
  EXPENSE_CATEGORY_OPTIONS,
  ExpenseCategory,
  ExpenseFormOptions,
  ExpensePage,
  ExpenseRecord,
  ExpenseScope,
  ExpenseStatus,
  ExpensesPayablesService,
  PAYMENT_METHOD_OPTIONS,
  PurchasingPaymentMethod,
  expenseCategoryLabel,
  paymentMethodLabel,
} from '../../core/services/expenses-payables.service';
import {
  formatDateVE,
  formatMoneyVE,
  purchasesRoute,
} from '../../core/services/purchases.service';
import { homeBreadcrumb } from '../../shared/home-breadcrumb';
import { PurchasingNavComponent } from './purchasing-nav.component';

@Component({
  selector: 'app-expenses',
  imports: [
    FormsModule,
    RouterLink,
    CxBreadcrumb,
    CxCard,
    CxStatCard,
    CxBadge,
    CxButton,
    CxTable,
    CxPagination,
    CxEmptyState,
    CxDrawer,
    CxActionMenu,
    PurchasingNavComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './expenses.component.html',
  styleUrl: './expenses.component.scss',
})
export class ExpensesComponent implements OnInit, OnDestroy {
  private readonly service = inject(ExpensesPayablesService);

  readonly breadcrumbs = [
    homeBreadcrumb,
    { label: 'Compras y gastos', route: purchasesRoute },
    { label: 'Gastos' },
  ];

  readonly categoryOptions = EXPENSE_CATEGORY_OPTIONS;
  readonly methodOptions = PAYMENT_METHOD_OPTIONS;
  readonly formatMoney = formatMoneyVE;
  readonly formatDate = formatDateVE;
  readonly categoryLabel = expenseCategoryLabel;
  readonly methodLabel = paymentMethodLabel;

  readonly formOptions = signal<ExpenseFormOptions | null>(null);
  readonly pageData = signal<ExpensePage | null>(null);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly feedback = signal('');

  // Filtros
  readonly search = signal('');
  readonly categoryFilter = signal<'all' | ExpenseCategory>('all');
  readonly scopeFilter = signal<'all' | ExpenseScope>('all');
  readonly statusFilter = signal<'all' | ExpenseStatus>('all');
  readonly dateFrom = signal('');
  readonly dateTo = signal('');
  readonly sort = signal<
    'recent' | '-recent' | 'amount' | '-amount' | 'number' | '-number'
  >('recent');
  readonly page = signal(1);
  readonly pageSize = signal<5 | 10 | 20 | 50>(10);

  // Drawer alta / edición
  readonly drawerOpen = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly formDate = signal(new Date().toISOString().slice(0, 10));
  readonly formConcept = signal('');
  readonly formCategory = signal<ExpenseCategory>('ELECTRICITY');
  readonly formScope = signal<ExpenseScope>('GENERAL');
  readonly formOrderId = signal('');
  readonly formSupplierId = signal('');
  readonly formBranchId = signal('');
  readonly formCurrencyId = signal('');
  readonly formAmount = signal('');
  readonly formRate = signal('');
  readonly formPaymentMethod = signal<PurchasingPaymentMethod | ''>('TRANSFER');
  readonly formReceiptRef = signal('');
  readonly formNotes = signal('');
  readonly formError = signal('');
  readonly rateHint = signal('');

  // Drawer anulación
  readonly cancelTarget = signal<ExpenseRecord | null>(null);
  readonly cancelReason = signal('');
  readonly cancelError = signal('');

  private searchTimer?: ReturnType<typeof setTimeout>;
  private feedbackTimer?: ReturnType<typeof setTimeout>;

  readonly canManage = computed(() => this.formOptions()?.canManage ?? false);

  readonly selectedCurrency = computed(() => {
    const id = this.formCurrencyId();
    return this.formOptions()?.currencies.find((c) => c.id === id) ?? null;
  });

  readonly needsRate = computed(() => {
    const cur = this.selectedCurrency();
    const baseId = this.formOptions()?.baseCurrencyId;
    return Boolean(cur && baseId && cur.id !== baseId);
  });

  readonly basePreview = computed(() => {
    const amt = this.parseNum(this.formAmount());
    if (amt <= 0) return null;
    if (!this.needsRate()) return amt;
    const rate = this.parseNum(this.formRate());
    if (rate <= 0) return null;
    return Math.round(amt * rate * 100) / 100;
  });

  readonly totalsSummaryText = computed(() => {
    const list = this.pageData()?.stats.totalsByCurrency ?? [];
    if (!list.length) return '0,00';
    return list
      .map((t) => `${formatMoneyVE(t.totalAmount)} ${t.currencyCode}`)
      .join(' · ');
  });

  readonly paginationSummary = computed(() => {
    const d = this.pageData();
    if (!d || d.total === 0) return 'Sin resultados';
    const start = (d.page - 1) * d.pageSize + 1;
    const end = Math.min(d.total, d.page * d.pageSize);
    return `Mostrando ${start}–${end} de ${d.total} gastos`;
  });

  ngOnInit() {
    void this.loadOptions();
    void this.load();
  }

  ngOnDestroy() {
    clearTimeout(this.searchTimer);
    clearTimeout(this.feedbackTimer);
  }

  async loadOptions() {
    try {
      const opts = await this.service.getExpenseFormOptions();
      this.formOptions.set(opts);
    } catch {
      this.formOptions.set(null);
    }
  }

  async load() {
    this.loading.set(true);
    this.error.set('');
    try {
      const res = await this.service.listExpenses({
        page: this.page(),
        pageSize: this.pageSize(),
        search: this.search().trim() || undefined,
        category: this.categoryFilter(),
        scope: this.scopeFilter(),
        status: this.statusFilter(),
        dateFrom: this.dateFrom() || undefined,
        dateTo: this.dateTo() || undefined,
        sort: this.sort(),
      });
      this.pageData.set(res);
    } catch (err) {
      this.error.set(this.messageOf(err));
    } finally {
      this.loading.set(false);
    }
  }

  onSearchChange(value: string) {
    this.search.set(value);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      this.page.set(1);
      void this.load();
    }, 300);
  }

  onFilterChange() {
    this.page.set(1);
    void this.load();
  }

  onPageChange(next: number) {
    this.page.set(next);
    void this.load();
  }

  onPageSizeChange(raw: number | string) {
    const val = Number(raw) as 5 | 10 | 20 | 50;
    this.pageSize.set(val);
    this.page.set(1);
    void this.load();
  }

  clearFilters() {
    this.search.set('');
    this.categoryFilter.set('all');
    this.scopeFilter.set('all');
    this.statusFilter.set('all');
    this.dateFrom.set('');
    this.dateTo.set('');
    this.sort.set('recent');
    this.page.set(1);
    void this.load();
  }

  openCreate() {
    const opts = this.formOptions();
    this.editingId.set(null);
    this.formError.set('');
    this.rateHint.set('');
    this.formDate.set(new Date().toISOString().slice(0, 10));
    this.formConcept.set('');
    this.formCategory.set('ELECTRICITY');
    this.formScope.set('GENERAL');
    this.formOrderId.set('');
    this.formSupplierId.set('');
    this.formBranchId.set(opts?.branches[0]?.id ?? '');
    const defaultCurr =
      opts?.defaultCurrencyId ?? opts?.currencies[0]?.id ?? '';
    this.formCurrencyId.set(defaultCurr);
    this.formAmount.set('');
    this.formRate.set('');
    this.formPaymentMethod.set('TRANSFER');
    this.formReceiptRef.set('');
    this.formNotes.set('');
    this.drawerOpen.set(true);
    if (defaultCurr) {
      void this.resolveDrawerRate(defaultCurr, this.formDate());
    }
  }

  openEdit(item: ExpenseRecord) {
    this.editingId.set(item.id);
    this.formError.set('');
    this.rateHint.set('');
    this.formDate.set(item.expenseDate);
    this.formConcept.set(item.concept);
    this.formCategory.set(item.category);
    this.formScope.set(item.scope);
    this.formOrderId.set(item.orderId ?? '');
    this.formSupplierId.set(item.supplierId ?? '');
    this.formBranchId.set(item.branchId ?? '');
    this.formCurrencyId.set(item.currencyId);
    this.formAmount.set(item.amount);
    this.formRate.set(
      item.exchangeRateValue && item.baseCurrencyId !== item.currencyId
        ? Number(item.exchangeRateValue).toFixed(2)
        : '',
    );
    this.formPaymentMethod.set(item.paymentMethod ?? '');
    this.formReceiptRef.set(item.receiptReference ?? '');
    this.formNotes.set(item.notes ?? '');
    this.drawerOpen.set(true);
  }

  onFormCurrencyOrDateChange() {
    const cid = this.formCurrencyId();
    if (!cid) return;
    void this.resolveDrawerRate(cid, this.formDate());
  }

  private async resolveDrawerRate(currencyId: string, expenseDate: string) {
    const opts = this.formOptions();
    if (!opts?.baseCurrencyId || opts.baseCurrencyId === currencyId) {
      this.formRate.set('');
      this.rateHint.set('');
      return;
    }
    this.rateHint.set('Consultando tasa vigente…');
    try {
      const resolved = await this.service.resolveExpenseRate(
        currencyId,
        expenseDate,
      );
      if (resolved.exchangeRateValue) {
        const clean = Number(resolved.exchangeRateValue).toFixed(2);
        this.formRate.set(clean);
        this.rateHint.set(
          `Tasa sugerida (${resolved.exchangeRateSource ?? 'Catálogo'}): ${formatMoneyVE(clean)} ${resolved.baseCurrencyCode ?? ''}`,
        );
      } else {
        this.formRate.set('');
        this.rateHint.set('Sin tasa vigente registrada; puedes ingresarla manualmente.');
      }
    } catch {
      this.rateHint.set('');
    }
  }

  async saveExpense() {
    if (this.saving()) return;
    this.formError.set('');

    if (!this.formConcept().trim()) {
      this.formError.set('El concepto del gasto es obligatorio.');
      return;
    }
    if (this.parseNum(this.formAmount()) <= 0) {
      this.formError.set('El monto del gasto debe ser mayor a cero.');
      return;
    }
    if (this.formScope() === 'ORDER' && !this.formOrderId()) {
      this.formError.set('Selecciona el pedido asociado a este gasto.');
      return;
    }

    const payload = {
      expenseDate: this.formDate(),
      concept: this.formConcept().trim(),
      category: this.formCategory(),
      scope: this.formScope(),
      branchId: this.formBranchId() || null,
      supplierId: this.formSupplierId() || null,
      orderId: this.formScope() === 'ORDER' ? this.formOrderId() || null : null,
      currencyId: this.formCurrencyId(),
      exchangeRateValue:
        this.needsRate() && this.formRate().trim()
          ? this.formRate().trim().replace(',', '.')
          : null,
      amount: this.formAmount().trim().replace(',', '.'),
      paymentMethod:
        (this.formPaymentMethod() as PurchasingPaymentMethod) || null,
      receiptReference: this.formReceiptRef().trim() || null,
      notes: this.formNotes().trim() || null,
    };

    this.saving.set(true);
    try {
      const id = this.editingId();
      if (id) {
        const saved = await this.service.updateExpense(id, payload);
        this.notify(`Gasto ${saved.expenseNumber} actualizado.`);
      } else {
        const saved = await this.service.createExpense(payload);
        this.notify(`Gasto ${saved.expenseNumber} registrado correctamente.`);
      }
      this.drawerOpen.set(false);
      await this.load();
    } catch (err) {
      this.formError.set(this.messageOf(err));
    } finally {
      this.saving.set(false);
    }
  }

  rowActions(item: ExpenseRecord): CxMenuAction[] {
    if (!this.canManage() || item.status === 'CANCELLED') return [];
    return [
      { id: 'edit', label: 'Editar gasto' },
      { id: 'cancel', label: 'Anular gasto', destructive: true },
    ];
  }

  onRowAction(actionId: string, item: ExpenseRecord) {
    if (actionId === 'edit') {
      this.openEdit(item);
    } else if (actionId === 'cancel') {
      this.cancelTarget.set(item);
      this.cancelReason.set('');
      this.cancelError.set('');
    }
  }

  async submitCancel() {
    const item = this.cancelTarget();
    if (!item || this.saving()) return;
    const reason = this.cancelReason().trim();
    if (!reason) {
      this.cancelError.set('El motivo de anulación es obligatorio.');
      return;
    }
    this.saving.set(true);
    this.cancelError.set('');
    try {
      await this.service.cancelExpense(item.id, reason);
      this.cancelTarget.set(null);
      this.notify(`Gasto ${item.expenseNumber} anulado.`);
      await this.load();
    } catch (err) {
      this.cancelError.set(this.messageOf(err));
    } finally {
      this.saving.set(false);
    }
  }

  private parseNum(raw: string | number | null | undefined): number {
    const n = Number(String(raw ?? '0').trim().replace(',', '.'));
    return Number.isFinite(n) ? n : 0;
  }

  private notify(msg: string) {
    this.feedback.set(msg);
    clearTimeout(this.feedbackTimer);
    this.feedbackTimer = setTimeout(() => this.feedback.set(''), 4200);
  }

  private messageOf(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      const msg = error.error?.message;
      if (Array.isArray(msg) && msg.length) return String(msg[0]);
      if (typeof msg === 'string' && msg) return msg;
    }
    return 'No se pudo completar la operación de gastos.';
  }
}
