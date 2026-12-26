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
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  CxActionMenu,
  CxBadge,
  CxBreadcrumb,
  CxButton,
  CxCard,
  CxDrawer,
  CxEmptyState,
  CxMenuAction,
  CxPageHeader,
  CxPagination,
  CxStatCard,
  CxTable,
  CxTableToolbar,
} from '@creatix/components';
import {
  PurchaseDestination,
  PurchaseFormOptions,
  PurchaseListQuery,
  PurchasePage,
  PurchasePaymentStatus,
  PurchaseReceptionStatus,
  PurchaseStatus,
  PurchaseSummary,
  PurchasesService,
  destinationLabel,
  formatDateVE,
  formatMoneyVE,
  newPurchaseRoute,
  paymentStatusLabel,
  purchaseStatusLabel,
  purchasesRoute,
  receptionStatusLabel,
} from '../../core/services/purchases.service';
import { suppliersRoute } from '../../core/services/suppliers.service';
import { homeBreadcrumb } from '../../shared/home-breadcrumb';
import { PurchasingNavComponent } from './purchasing-nav.component';

@Component({
  selector: 'app-purchases',
  imports: [
    FormsModule,
    RouterLink,
    CxBreadcrumb,
    CxPageHeader,
    CxButton,
    CxStatCard,
    CxCard,
    CxTableToolbar,
    CxTable,
    CxBadge,
    CxActionMenu,
    CxPagination,
    CxEmptyState,
    CxDrawer,
    PurchasingNavComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './purchases.component.html',
  styleUrl: './purchases.component.scss',
})
export class PurchasesComponent implements OnInit, OnDestroy {
  private readonly service = inject(PurchasesService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly breadcrumbs = [
    homeBreadcrumb,
    { label: 'Compras y gastos', route: purchasesRoute },
    { label: 'Compras' },
  ];

  readonly newRoute = newPurchaseRoute;
  readonly suppliersPath = suppliersRoute;

  readonly options = signal<PurchaseFormOptions | null>(null);
  readonly result = signal<PurchasePage | null>(null);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly canManage = signal(false);
  readonly error = signal('');
  readonly feedback = signal('');

  readonly query = signal<Required<Pick<PurchaseListQuery, 'page' | 'pageSize' | 'search' | 'status' | 'receptionStatus' | 'paymentStatus' | 'destination' | 'sort'>> & {
    supplierId: string;
    currencyId: string;
    orderId: string;
    dateFrom: string;
    dateTo: string;
  }>({
    page: 1,
    pageSize: 10,
    search: '',
    supplierId: '',
    currencyId: '',
    orderId: '',
    status: 'all',
    receptionStatus: 'all',
    paymentStatus: 'all',
    destination: 'all',
    dateFrom: '',
    dateTo: '',
    sort: 'recent',
  });

  readonly showAdvancedFilters = signal(false);
  readonly cancelTarget = signal<PurchaseSummary | null>(null);
  readonly cancelReason = signal('');
  readonly cancelError = signal('');

  private searchTimer?: ReturnType<typeof setTimeout>;
  private feedbackTimer?: ReturnType<typeof setTimeout>;

  readonly activeAdvancedCount = computed(() => {
    const q = this.query();
    return [
      q.currencyId,
      q.orderId,
      q.receptionStatus !== 'all' ? q.receptionStatus : '',
      q.dateFrom,
      q.dateTo,
    ].filter(Boolean).length;
  });

  readonly hasFilters = computed(() => {
    const q = this.query();
    return Boolean(
      q.search.trim() ||
        q.supplierId ||
        q.currencyId ||
        q.orderId ||
        q.status !== 'all' ||
        q.receptionStatus !== 'all' ||
        q.paymentStatus !== 'all' ||
        q.destination !== 'all' ||
        q.dateFrom ||
        q.dateTo,
    );
  });

  readonly formatMoney = formatMoneyVE;
  readonly formatDate = formatDateVE;
  readonly statusLabel = purchaseStatusLabel;
  readonly receptionLabel = receptionStatusLabel;
  readonly paymentLabel = paymentStatusLabel;
  readonly destLabel = destinationLabel;

  ngOnInit() {
    const params = this.route.snapshot.queryParamMap;
    const supplierId = params.get('supplierId') ?? '';
    const currencyId = params.get('currencyId') ?? '';
    const orderId = params.get('orderId') ?? '';
    const dateFrom = params.get('dateFrom') ?? '';
    const dateTo = params.get('dateTo') ?? '';
    const receptionStatus =
      (params.get('receptionStatus') as 'all' | PurchaseReceptionStatus) ??
      'all';
    if (supplierId || currencyId || orderId || dateFrom || dateTo || receptionStatus !== 'all') {
      this.query.update((q) => ({
        ...q,
        supplierId,
        currencyId,
        orderId,
        dateFrom,
        dateTo,
        receptionStatus,
      }));
      if (currencyId || orderId || dateFrom || dateTo || receptionStatus !== 'all') {
        this.showAdvancedFilters.set(true);
      }
    }
    void this.loadOptions();
    void this.load();
  }

  ngOnDestroy() {
    clearTimeout(this.searchTimer);
    clearTimeout(this.feedbackTimer);
  }

  async loadOptions() {
    try {
      const opts = await this.service.getFormOptions();
      this.options.set(opts);
      this.canManage.set(opts.canManage);
    } catch {
      this.canManage.set(false);
    }
  }

  async load() {
    this.loading.set(true);
    this.error.set('');
    try {
      const q = this.query();
      const page = await this.service.list({
        page: q.page,
        pageSize: q.pageSize,
        search: q.search || undefined,
        supplierId: q.supplierId || undefined,
        currencyId: q.currencyId || undefined,
        orderId: q.orderId || undefined,
        status: q.status,
        receptionStatus: q.receptionStatus,
        paymentStatus: q.paymentStatus,
        destination: q.destination,
        dateFrom: q.dateFrom || undefined,
        dateTo: q.dateTo || undefined,
        sort: q.sort,
      });
      this.result.set(page);
    } catch (error) {
      this.error.set(this.messageOf(error));
    } finally {
      this.loading.set(false);
    }
  }

  search(value: string) {
    this.query.update((q) => ({ ...q, search: value, page: 1 }));
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => void this.load(), 260);
  }

  updateFilter(
    patch: Partial<{
      supplierId: string;
      currencyId: string;
      orderId: string;
      status: 'all' | PurchaseStatus;
      receptionStatus: 'all' | PurchaseReceptionStatus;
      paymentStatus: 'all' | PurchasePaymentStatus;
      destination: 'all' | PurchaseDestination;
      dateFrom: string;
      dateTo: string;
      sort: 'recent' | '-recent' | 'number' | '-number' | 'total' | '-total';
    }>,
  ) {
    this.query.update((q) => ({ ...q, ...patch, page: 1 }));
    void this.load();
  }

  clearFilters() {
    this.query.set({
      page: 1,
      pageSize: this.query().pageSize,
      search: '',
      supplierId: '',
      currencyId: '',
      orderId: '',
      status: 'all',
      receptionStatus: 'all',
      paymentStatus: 'all',
      destination: 'all',
      dateFrom: '',
      dateTo: '',
      sort: 'recent',
    });
    void this.load();
  }

  changePage(page: number) {
    this.query.update((q) => ({ ...q, page }));
    void this.load();
  }

  changePageSize(size: string) {
    const parsed = Number(size) as 5 | 10 | 20 | 50;
    if (![5, 10, 20, 50].includes(parsed)) return;
    this.query.update((q) => ({ ...q, pageSize: parsed, page: 1 }));
    void this.load();
  }

  statusTone(
    status: PurchaseStatus,
  ): 'primary' | 'neutral' | 'error' | 'success' | 'warning' {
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
  ): 'primary' | 'neutral' | 'error' | 'success' | 'warning' {
    switch (status) {
      case 'RECEIVED':
        return 'success';
      case 'PARTIAL':
        return 'primary';
      case 'PENDING':
        return 'warning';
      default:
        return 'neutral';
    }
  }

  paymentTone(
    status: PurchasePaymentStatus,
  ): 'primary' | 'neutral' | 'error' | 'success' | 'warning' {
    switch (status) {
      case 'PAID':
        return 'success';
      case 'PARTIAL':
        return 'warning';
      default:
        return 'neutral';
    }
  }

  destinationsSummary(item: PurchaseSummary): string {
    if (item.associatedOrderNumbers && item.associatedOrderNumbers.length > 0) {
      return item.associatedOrderNumbers.join(', ');
    }
    const unique = Array.from(new Set(item.destinations));
    if (!unique.length) return destinationLabel(item.defaultDestination);
    return unique.map((d) => destinationLabel(d)).join(', ');
  }

  actionsFor(item: PurchaseSummary): CxMenuAction[] {
    const actions: CxMenuAction[] = [{ id: 'view', label: 'Ver ficha' }];
    if (this.canManage()) {
      if (item.status === 'DRAFT') {
        actions.push({ id: 'edit', label: 'Editar borrador' });
        actions.push({ id: 'confirm', label: 'Confirmar compra' });
      }
      if (item.status !== 'CANCELLED') {
        actions.push({
          id: 'cancel',
          label: 'Anular compra',
          destructive: true,
        });
      }
    }
    return actions;
  }

  async onAction(actionId: string, item: PurchaseSummary) {
    if (actionId === 'view') {
      await this.router.navigate(['/compras', item.id]);
      return;
    }
    if (actionId === 'edit') {
      await this.router.navigate(['/compras', item.id, 'editar']);
      return;
    }
    if (actionId === 'confirm') {
      await this.confirmPurchase(item);
      return;
    }
    if (actionId === 'cancel') {
      this.cancelTarget.set(item);
      this.cancelReason.set('');
      this.cancelError.set('');
    }
  }

  async confirmPurchase(item: PurchaseSummary) {
    if (this.saving()) return;
    this.saving.set(true);
    try {
      await this.service.confirm(item.id);
      this.notify(
        `Compra ${item.purchaseNumber} confirmada (sin recepción ni pago automático).`,
      );
      await this.load();
    } catch (error) {
      this.notify(this.messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  async submitCancel() {
    const target = this.cancelTarget();
    if (!target || this.saving()) return;
    const reason = this.cancelReason().trim();
    if (!reason) {
      this.cancelError.set('Debes indicar el motivo de anulación.');
      return;
    }
    this.saving.set(true);
    this.cancelError.set('');
    try {
      await this.service.cancel(target.id, reason);
      this.cancelTarget.set(null);
      this.notify(`Compra ${target.purchaseNumber} anulada.`);
      await this.load();
    } catch (error) {
      this.cancelError.set(this.messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  private notify(message: string) {
    this.feedback.set(message);
    clearTimeout(this.feedbackTimer);
    this.feedbackTimer = setTimeout(() => this.feedback.set(''), 4200);
  }

  private messageOf(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      const msg = error.error?.message;
      if (Array.isArray(msg) && msg.length) return String(msg[0]);
      if (typeof msg === 'string' && msg) return msg;
    }
    return 'No se pudo completar la operación en Compras.';
  }
}
