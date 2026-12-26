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
  CxBadge,
  CxBreadcrumb,
  CxButton,
  CxCard,
  CxEmptyState,
  CxPagination,
  CxStatCard,
  CxTable,
} from '@creatix/components';
import {
  ExpensesPayablesService,
  PayableItem,
  PayablesPage,
} from '../../core/services/expenses-payables.service';
import {
  PurchaseFormOptions,
  PurchasePaymentStatus,
  PurchasesService,
  formatDateVE,
  formatMoneyVE,
  paymentStatusLabel,
  purchasesRoute,
} from '../../core/services/purchases.service';
import { suppliersRoute } from '../../core/services/suppliers.service';
import { homeBreadcrumb } from '../../shared/home-breadcrumb';
import {
  PurchasePaymentDrawerComponent,
  PurchasePaymentTarget,
} from './purchase-payment-drawer.component';
import { PurchasingNavComponent } from './purchasing-nav.component';

@Component({
  selector: 'app-payables',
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
    PurchasingNavComponent,
    PurchasePaymentDrawerComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './payables.component.html',
  styleUrl: './payables.component.scss',
})
export class PayablesComponent implements OnInit, OnDestroy {
  private readonly ep = inject(ExpensesPayablesService);
  private readonly purchases = inject(PurchasesService);

  readonly breadcrumbs = [
    homeBreadcrumb,
    { label: 'Compras y gastos', route: purchasesRoute },
    { label: 'Cuentas por pagar' },
  ];

  readonly suppliersPath = suppliersRoute;
  readonly formatMoney = formatMoneyVE;
  readonly formatDate = formatDateVE;
  readonly paymentLabel = paymentStatusLabel;

  readonly formOptions = signal<PurchaseFormOptions | null>(null);
  readonly pageData = signal<PayablesPage | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly feedback = signal('');

  // Filtros
  readonly search = signal('');
  readonly supplierFilter = signal('');
  readonly currencyFilter = signal('');
  readonly statusFilter = signal<'pending' | 'all' | PurchasePaymentStatus>(
    'pending',
  );
  readonly sort = signal<
    'recent' | '-recent' | 'balance' | '-balance' | 'supplier' | '-supplier'
  >('recent');
  readonly page = signal(1);
  readonly pageSize = signal<5 | 10 | 20 | 50>(10);

  // Drawer de pago
  readonly paymentTarget = signal<PurchasePaymentTarget | null>(null);

  private searchTimer?: ReturnType<typeof setTimeout>;
  private feedbackTimer?: ReturnType<typeof setTimeout>;

  readonly canManage = computed(() => this.formOptions()?.canManage ?? false);

  readonly pendingBalancesSummary = computed(() => {
    const list = this.pageData()?.summary.balancesByCurrency ?? [];
    if (!list.length) return '0,00';
    return list
      .map((b) => `${formatMoneyVE(b.balanceAmount)} ${b.currencyCode}`)
      .join(' · ');
  });

  readonly paginationSummary = computed(() => {
    const d = this.pageData();
    if (!d || d.total === 0) return 'Sin cuentas por pagar';
    const start = (d.page - 1) * d.pageSize + 1;
    const end = Math.min(d.total, d.page * d.pageSize);
    return `Mostrando ${start}–${end} de ${d.total} compras`;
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
      const opts = await this.purchases.getFormOptions();
      this.formOptions.set(opts);
    } catch {
      this.formOptions.set(null);
    }
  }

  async load() {
    this.loading.set(true);
    this.error.set('');
    try {
      const res = await this.ep.listPayables({
        page: this.page(),
        pageSize: this.pageSize(),
        search: this.search().trim() || undefined,
        supplierId: this.supplierFilter() || undefined,
        currencyId: this.currencyFilter() || undefined,
        paymentStatus: this.statusFilter(),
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
    this.pageSize.set(Number(raw) as 5 | 10 | 20 | 50);
    this.page.set(1);
    void this.load();
  }

  clearFilters() {
    this.search.set('');
    this.supplierFilter.set('');
    this.currencyFilter.set('');
    this.statusFilter.set('pending');
    this.sort.set('recent');
    this.page.set(1);
    void this.load();
  }

  openPayment(item: PayableItem) {
    this.paymentTarget.set({
      purchaseId: item.purchaseId,
      purchaseNumber: item.purchaseNumber,
      supplierName: item.supplierName,
      currencyId: item.currencyId,
      currencyCode: item.currencyCode,
      totalAmount: item.totalAmount,
      paidAmount: item.paidAmount,
      balanceAmount: item.balanceAmount,
    });
  }

  onPaymentSaved() {
    const target = this.paymentTarget();
    this.paymentTarget.set(null);
    this.notify(
      target
        ? `Pago registrado en compra #${target.purchaseNumber}.`
        : 'Pago registrado correctamente.',
    );
    void this.load();
  }

  paymentTone(status: PurchasePaymentStatus): 'neutral' | 'warning' | 'success' {
    if (status === 'PAID') return 'success';
    if (status === 'PARTIAL') return 'warning';
    return 'neutral';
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
    return 'No se pudieron consultar las cuentas por pagar.';
  }
}
