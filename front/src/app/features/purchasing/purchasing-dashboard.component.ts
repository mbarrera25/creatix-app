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
import { RouterLink } from '@angular/router';
import {
  CxBadge,
  CxBreadcrumb,
  CxButton,
  CxCard,
  CxEmptyState,
  CxPageHeader,
  CxStatCard,
  CxTable,
} from '@creatix/components';
import {
  expensesRoute,
  payablesRoute,
} from '../../core/services/expenses-payables.service';
import {
  PurchaseDestination,
  PurchasePaymentStatus,
  PurchaseReceptionStatus,
  PurchaseStatus,
  PurchasesService,
  PurchasingDashboard,
  PurchasingDashboardQuery,
  destinationLabel,
  formatDateVE,
  formatMoneyVE,
  newPurchaseRoute,
  paymentStatusLabel,
  purchaseStatusLabel,
  purchasesRoute,
  receptionStatusLabel,
} from '../../core/services/purchases.service';
import { Supplier, suppliersRoute } from '../../core/services/suppliers.service';
import { homeBreadcrumb } from '../../shared/home-breadcrumb';
import { PurchasingNavComponent } from './purchasing-nav.component';
import { SupplierFormDrawerComponent } from './supplier-form-drawer.component';

type PeriodPreset = 'month' | 'prev_month' | '30d' | '90d' | 'all';

@Component({
  selector: 'app-purchasing-dashboard',
  imports: [
    RouterLink,
    CxBreadcrumb,
    CxPageHeader,
    CxStatCard,
    CxCard,
    CxTable,
    CxBadge,
    CxButton,
    CxEmptyState,
    PurchasingNavComponent,
    SupplierFormDrawerComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './purchasing-dashboard.component.html',
  styleUrl: './purchasing-dashboard.component.scss',
})
export class PurchasingDashboardComponent implements OnInit, OnDestroy {
  private readonly service = inject(PurchasesService);

  readonly breadcrumbs = [homeBreadcrumb, { label: 'Compras y gastos' }];

  readonly newPurchasePath = newPurchaseRoute;
  readonly purchasesPath = purchasesRoute;
  readonly suppliersPath = suppliersRoute;
  readonly expensesPath = expensesRoute;
  readonly payablesPath = payablesRoute;

  readonly data = signal<PurchasingDashboard | null>(null);
  readonly loading = signal(true);
  readonly forbidden = signal(false);
  readonly error = signal('');
  readonly feedback = signal('');

  readonly period = signal<PeriodPreset>('month');
  readonly branchId = signal('');
  readonly analysisCurrencyId = signal('');
  readonly supplierDrawerOpen = signal(false);

  private feedbackTimer?: ReturnType<typeof setTimeout>;

  readonly formatMoney = formatMoneyVE;
  readonly formatDate = formatDateVE;
  readonly statusLabel = purchaseStatusLabel;
  readonly receptionLabel = receptionStatusLabel;
  readonly paymentLabel = paymentStatusLabel;
  readonly destLabel = destinationLabel;

  readonly periodLabel = computed(() => {
    switch (this.period()) {
      case 'month':
        return 'Este mes';
      case 'prev_month':
        return 'Mes anterior';
      case '30d':
        return 'Últimos 30 días';
      case '90d':
        return 'Últimos 90 días';
      default:
        return 'Todo el historial';
    }
  });

  readonly purchasesKpiValue = computed(() => {
    const list = this.data()?.purchasesByCurrency ?? [];
    if (!list.length) return '0,00';
    return `${formatMoneyVE(list[0].totalAmount)} ${list[0].currencyCode}`;
  });

  readonly expensesKpiValue = computed(() => {
    const list = this.data()?.expensesByCurrency ?? [];
    if (!list.length) return '0,00';
    return `${formatMoneyVE(list[0].totalAmount)} ${list[0].currencyCode}`;
  });

  readonly paymentsKpiValue = computed(() => {
    const list = this.data()?.paymentsByCurrency ?? [];
    if (!list.length) return '0,00';
    return `${formatMoneyVE(list[0].totalAmount)} ${list[0].currencyCode}`;
  });

  readonly payablesKpiValue = computed(() => {
    const list = this.data()?.pendingPayablesByCurrency ?? [];
    if (!list.length) return '0,00';
    return `${formatMoneyVE(list[0].balanceAmount)} ${list[0].currencyCode}`;
  });

  readonly maxChartValue = computed(() => {
    const points = this.data()?.weeklySeries.points ?? [];
    let max = 1;
    for (const pt of points) {
      max = Math.max(
        max,
        Number(pt.purchasesAmount) || 0,
        Number(pt.expensesAmount) || 0,
      );
    }
    return max;
  });

  ngOnInit() {
    void this.load();
  }

  ngOnDestroy() {
    clearTimeout(this.feedbackTimer);
  }

  async load() {
    this.loading.set(true);
    this.forbidden.set(false);
    this.error.set('');
    try {
      const range = this.periodRange(this.period());
      const query: PurchasingDashboardQuery = {
        ...range,
        branchId: this.branchId() || undefined,
        analysisCurrencyId: this.analysisCurrencyId() || undefined,
      };
      const res = await this.service.getDashboard(query);
      this.data.set(res);
      if (!this.analysisCurrencyId() && res.analysisCurrency) {
        this.analysisCurrencyId.set(res.analysisCurrency.id);
      }
    } catch (err) {
      if (err instanceof HttpErrorResponse && err.status === 403) {
        this.forbidden.set(true);
      } else {
        this.error.set(this.messageOf(err));
      }
    } finally {
      this.loading.set(false);
    }
  }

  onPeriodChange(value: string) {
    this.period.set(value as PeriodPreset);
    void this.load();
  }

  onBranchChange(value: string) {
    this.branchId.set(value);
    void this.load();
  }

  onAnalysisCurrencyChange(value: string) {
    this.analysisCurrencyId.set(value);
    void this.load();
  }

  onSupplierSaved(supplier: Supplier) {
    this.supplierDrawerOpen.set(false);
    this.showFeedback(`Proveedor "${supplier.name}" registrado correctamente.`);
    void this.load();
  }

  barHeight(raw: string): string {
    const val = Number(raw) || 0;
    if (val <= 0) return '4px';
    const pct = Math.max(8, Math.round((val / this.maxChartValue()) * 100));
    return `${pct}%`;
  }

  destinationsSummary(item: {
    destinations: PurchaseDestination[];
    associatedOrderNumbers: string[];
  }): string {
    const base = item.destinations.map((d) => this.destLabel(d)).join(' · ');
    if (item.associatedOrderNumbers.length > 0) {
      return `${base} (${item.associatedOrderNumbers.join(', ')})`;
    }
    return base;
  }

  statusTone(status: PurchaseStatus): 'neutral' | 'primary' | 'error' {
    switch (status) {
      case 'CONFIRMED':
        return 'primary';
      case 'CANCELLED':
        return 'error';
      default:
        return 'neutral';
    }
  }

  receptionTone(
    status: PurchaseReceptionStatus,
  ): 'neutral' | 'warning' | 'success' {
    switch (status) {
      case 'RECEIVED':
        return 'success';
      case 'PARTIAL':
        return 'warning';
      default:
        return 'neutral';
    }
  }

  paymentTone(status: PurchasePaymentStatus): 'error' | 'warning' | 'success' {
    switch (status) {
      case 'PAID':
        return 'success';
      case 'PARTIAL':
        return 'warning';
      default:
        return 'error';
    }
  }

  private periodRange(
    preset: PeriodPreset,
  ): { dateFrom?: string; dateTo?: string } {
    const now = new Date();
    const toIso = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const today = toIso(now);
    switch (preset) {
      case 'month':
        return {
          dateFrom: toIso(new Date(now.getFullYear(), now.getMonth(), 1)),
          dateTo: today,
        };
      case 'prev_month': {
        const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        const end = new Date(now.getFullYear(), now.getMonth(), 0);
        return { dateFrom: toIso(start), dateTo: toIso(end) };
      }
      case '30d':
        return {
          dateFrom: toIso(new Date(now.getTime() - 29 * 86400000)),
          dateTo: today,
        };
      case '90d':
        return {
          dateFrom: toIso(new Date(now.getTime() - 89 * 86400000)),
          dateTo: today,
        };
      default:
        return {};
    }
  }

  private showFeedback(msg: string) {
    this.feedback.set(msg);
    clearTimeout(this.feedbackTimer);
    this.feedbackTimer = setTimeout(() => this.feedback.set(''), 4000);
  }

  private messageOf(err: unknown): string {
    if (err instanceof HttpErrorResponse) {
      const m = err.error?.message;
      if (Array.isArray(m) && m.length) return String(m[0]);
      if (typeof m === 'string' && m) return m;
    }
    return 'No se pudo cargar el resumen de compras y gastos.';
  }
}
