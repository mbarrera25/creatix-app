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
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  CxActionMenu,
  CxAvatar,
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
import { clientsRoute } from '../../core/services/clients.service';
import {
  OrderFormOptions,
  OrderListQuery,
  OrderPage,
  OrderPaymentStatus,
  OrderProductionStatus,
  OrderSortOption,
  OrderStatus,
  OrderSummary,
  OrdersService,
  newOrderRoute,
  ordersRoute,
} from '../../core/services/orders.service';
import { homeBreadcrumb } from '../../shared/home-breadcrumb';

@Component({
  selector: 'app-orders',
  imports: [
    RouterLink,
    CxBreadcrumb,
    CxPageHeader,
    CxButton,
    CxStatCard,
    CxCard,
    CxTableToolbar,
    CxTable,
    CxBadge,
    CxAvatar,
    CxActionMenu,
    CxEmptyState,
    CxPagination,
    CxDrawer,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './orders.component.html',
  styleUrl: './orders.component.scss',
})
export class OrdersComponent implements OnInit, OnDestroy {
  private readonly service = inject(OrdersService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly breadcrumbs = [homeBreadcrumb, { label: 'Pedidos' }];
  readonly ordersPath = ordersRoute;
  readonly clientsPath = clientsRoute;
  readonly newOrderPath = newOrderRoute;
  readonly pageSizes = [10, 20, 50] as const;

  readonly options = signal<OrderFormOptions | null>(null);
  readonly showAdvancedFilters = signal(false);
  readonly query = signal<OrderListQuery>({
    page: 1,
    pageSize: 10,
    search: '',
    scope: 'all',
    ownerUserId: '',
    status: '',
    paymentStatus: '',
    productionStatus: '',
    campaignId: '',
    salesChannelId: '',
    currencyId: '',
    dateFrom: '',
    dateTo: '',
    sort: 'recent',
  });
  readonly result = signal<OrderPage | null>(null);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly feedback = signal('');

  readonly reassignTarget = signal<OrderSummary | null>(null);
  readonly reassignOwnerId = signal('');
  readonly reassignReason = signal('');
  readonly reassignError = signal('');

  private searchTimer?: ReturnType<typeof setTimeout>;
  private feedbackTimer?: ReturnType<typeof setTimeout>;

  readonly canManage = computed(
    () => this.options()?.permissions.includes('ORDERS_MANAGE') ?? false,
  );
  readonly canReassign = computed(
    () => this.options()?.permissions.includes('ORDERS_REASSIGN') ?? false,
  );

  readonly summary = computed(() => {
    const page = this.result();
    if (!page || !page.total) return 'Sin resultados';
    const start = (page.page - 1) * page.pageSize + 1;
    const end = Math.min(page.page * page.pageSize, page.total);
    return `Mostrando ${start}–${end} de ${page.total} pedidos`;
  });

  readonly activeAdvancedCount = computed(() => {
    const q = this.query();
    let count = 0;
    if (q.paymentStatus) count++;
    if (q.productionStatus) count++;
    if (q.salesChannelId) count++;
    if (q.currencyId) count++;
    if (q.dateFrom) count++;
    if (q.dateTo) count++;
    return count;
  });

  readonly hasFilters = computed(() => {
    const q = this.query();
    return (
      q.search.trim().length > 0 ||
      q.scope === 'mine' ||
      q.ownerUserId !== '' ||
      q.status !== '' ||
      (q.paymentStatus ?? '') !== '' ||
      (q.productionStatus ?? '') !== '' ||
      q.campaignId !== '' ||
      (q.salesChannelId ?? '') !== '' ||
      (q.currencyId ?? '') !== '' ||
      (q.clientId ?? '') !== '' ||
      (q.dateFrom ?? '') !== '' ||
      (q.dateTo ?? '') !== '' ||
      (q.sort ?? 'recent') !== 'recent'
    );
  });

  ngOnInit() {
    const params = this.route.snapshot.queryParamMap;
    const campaignId = params.get('campaignId') ?? '';
    const clientId = params.get('clientId') ?? '';
    if (campaignId || clientId) {
      this.query.update((current) => ({
        ...current,
        ...(campaignId ? { campaignId } : {}),
        ...(clientId ? { clientId } : {}),
      }));
    }
    void this.init();
  }

  ngOnDestroy() {
    clearTimeout(this.searchTimer);
    clearTimeout(this.feedbackTimer);
  }

  async init() {
    try {
      const opts = await this.service.getFormOptions();
      this.options.set(opts);
    } catch {
      this.options.set(null);
    }
    await this.load();
  }

  async load() {
    this.loading.set(true);
    this.error.set('');
    try {
      const page = await this.service.list(this.query());
      this.result.set(page);
    } catch (error) {
      this.error.set(this.messageOf(error));
    } finally {
      this.loading.set(false);
    }
  }

  setScope(scope: 'all' | 'mine') {
    this.changeQuery({
      scope,
      ownerUserId: scope === 'mine' ? '' : this.query().ownerUserId,
      page: 1,
    });
  }

  search(value: string) {
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      this.changeQuery({ search: value, page: 1 });
    }, 280);
  }

  filterOwner(value: string) {
    this.changeQuery({ ownerUserId: value, scope: 'all', page: 1 });
  }

  filterStatus(value: string) {
    const valid: OrderStatus[] = ['DRAFT', 'CONFIRMED', 'DELIVERED', 'CANCELLED'];
    const status = valid.includes(value as OrderStatus)
      ? (value as OrderStatus)
      : '';
    this.changeQuery({ status, page: 1 });
  }

  filterPaymentStatus(value: string) {
    const valid: OrderPaymentStatus[] = ['UNPAID', 'PARTIAL', 'PAID', 'REFUNDED'];
    const paymentStatus = valid.includes(value as OrderPaymentStatus)
      ? (value as OrderPaymentStatus)
      : '';
    this.changeQuery({ paymentStatus, page: 1 });
  }

  filterProductionStatus(value: string) {
    const valid: OrderProductionStatus[] = [
      'PENDING',
      'IN_DESIGN',
      'IN_PRODUCTION',
      'READY',
      'NOT_APPLICABLE',
    ];
    const productionStatus = valid.includes(value as OrderProductionStatus)
      ? (value as OrderProductionStatus)
      : '';
    this.changeQuery({ productionStatus, page: 1 });
  }

  filterCampaign(value: string) {
    this.changeQuery({ campaignId: value, page: 1 });
  }

  filterChannel(value: string) {
    this.changeQuery({ salesChannelId: value, page: 1 });
  }

  filterCurrency(value: string) {
    this.changeQuery({ currencyId: value, page: 1 });
  }

  filterDateFrom(value: string) {
    this.changeQuery({ dateFrom: value, page: 1 });
  }

  filterDateTo(value: string) {
    this.changeQuery({ dateTo: value, page: 1 });
  }

  changeSort(value: string) {
    const valid: OrderSortOption[] = [
      'recent',
      'oldest',
      'total_desc',
      'total_asc',
      'number',
    ];
    const sort = valid.includes(value as OrderSortOption)
      ? (value as OrderSortOption)
      : 'recent';
    this.changeQuery({ sort, page: 1 });
  }

  changePageSize(value: string) {
    const parsed = Number(value);
    const pageSize: 10 | 20 | 50 =
      parsed === 20 || parsed === 50 ? parsed : 10;
    this.changeQuery({ pageSize, page: 1 });
  }

  clearFilters() {
    clearTimeout(this.searchTimer);
    this.changeQuery({
      search: '',
      scope: 'all',
      ownerUserId: '',
      status: '',
      paymentStatus: '',
      productionStatus: '',
      campaignId: '',
      salesChannelId: '',
      currencyId: '',
      clientId: '',
      dateFrom: '',
      dateTo: '',
      sort: 'recent',
      page: 1,
    });
  }

  changeQuery(patch: Partial<OrderListQuery>) {
    this.query.update((current) => ({ ...current, ...patch }));
    void this.load();
  }

  actions(item: OrderSummary): CxMenuAction[] {
    const list: CxMenuAction[] = [
      { id: 'detail', label: 'Ver ficha integral' },
      { id: 'receipt', label: 'Comprobante / WhatsApp' },
    ];
    if (this.canManage() && item.status !== 'CANCELLED') {
      list.push({ id: 'edit', label: 'Editar pedido' });
    }
    if (this.canManage() && item.status === 'DRAFT') {
      list.push({ id: 'confirm', label: 'Confirmar pedido' });
    }
    if (this.canReassign()) {
      list.push({ id: 'reassign', label: 'Reasignar responsable' });
    }
    return list;
  }

  async selectAction(actionId: string, item: OrderSummary) {
    if (actionId === 'detail') {
      void this.router.navigate([ordersRoute, item.id]);
      return;
    }
    if (actionId === 'receipt') {
      void this.router.navigate([ordersRoute, item.id], {
        queryParams: { tab: 'receipt' },
      });
      return;
    }
    if (actionId === 'edit') {
      void this.router.navigate([ordersRoute, item.id, 'editar']);
      return;
    }
    if (actionId === 'confirm') {
      await this.confirmOrder(item);
      return;
    }
    if (actionId === 'reassign') {
      this.reassignTarget.set(item);
      this.reassignOwnerId.set(item.owner.id);
      this.reassignReason.set('');
      this.reassignError.set('');
    }
  }

  async confirmOrder(item: OrderSummary) {
    if (this.saving()) return;
    this.saving.set(true);
    try {
      const updated = await this.service.confirm(item.id);
      this.notify(`Pedido ${updated.orderNumber} confirmado.`);
      await this.load();
    } catch (error) {
      this.notify(this.messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  async submitReassign() {
    const target = this.reassignTarget();
    const ownerId = this.reassignOwnerId();
    if (!target || !ownerId || this.saving()) return;
    this.saving.set(true);
    this.reassignError.set('');
    try {
      const updated = await this.service.reassignOwner(
        target.id,
        ownerId,
        this.reassignReason().trim() || null,
      );
      this.reassignTarget.set(null);
      this.notify(
        `Responsable de ${updated.orderNumber} actualizado a ${updated.owner.fullName}.`,
      );
      await this.load();
    } catch (error) {
      this.reassignError.set(this.messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  statusLabel(status: OrderStatus): string {
    switch (status) {
      case 'CONFIRMED':
        return 'Confirmado';
      case 'DELIVERED':
        return 'Entregado';
      case 'CANCELLED':
        return 'Cancelado';
      default:
        return 'Borrador';
    }
  }

  statusTone(
    status: OrderStatus,
  ): 'success' | 'warning' | 'error' | 'primary' | 'neutral' {
    switch (status) {
      case 'CONFIRMED':
        return 'success';
      case 'DELIVERED':
        return 'primary';
      case 'CANCELLED':
        return 'error';
      default:
        return 'warning';
    }
  }

  paymentLabel(status: OrderPaymentStatus): string {
    switch (status) {
      case 'PAID':
        return 'Pagado';
      case 'PARTIAL':
        return 'Abono parcial';
      case 'REFUNDED':
        return 'Reembolsado';
      default:
        return 'Sin pago';
    }
  }

  paymentTone(
    status: OrderPaymentStatus,
  ): 'success' | 'warning' | 'error' | 'primary' | 'neutral' {
    switch (status) {
      case 'PAID':
        return 'success';
      case 'PARTIAL':
        return 'warning';
      case 'REFUNDED':
        return 'primary';
      default:
        return 'neutral';
    }
  }

  productionLabel(status: OrderProductionStatus): string {
    switch (status) {
      case 'IN_DESIGN':
        return 'En diseño';
      case 'IN_PRODUCTION':
        return 'En producción';
      case 'READY':
        return 'Listo';
      case 'NOT_APPLICABLE':
        return 'No aplica';
      default:
        return 'Pendiente';
    }
  }

  hasPendingBalance(item: OrderSummary): boolean {
    return item.status !== 'CANCELLED' && Number(item.balanceAmount) > 0;
  }

  formatMoney(raw: string): string {
    const n = Number(raw) || 0;
    return n.toLocaleString('es-VE', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  private notify(message: string) {
    this.feedback.set(message);
    clearTimeout(this.feedbackTimer);
    this.feedbackTimer = setTimeout(() => this.feedback.set(''), 4000);
  }

  private messageOf(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      const msg = error.error?.message;
      if (typeof msg === 'string' && msg) return msg;
    }
    return 'No se pudieron consultar los pedidos.';
  }
}
