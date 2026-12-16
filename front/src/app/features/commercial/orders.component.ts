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
import { Router, RouterLink } from '@angular/router';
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
import {
  OrderFormOptions,
  OrderListQuery,
  OrderPage,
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
  private readonly router = inject(Router);

  readonly breadcrumbs = [homeBreadcrumb, { label: 'Pedidos' }];
  readonly ordersPath = ordersRoute;
  readonly newOrderPath = newOrderRoute;
  readonly pageSizes = [10, 20, 50] as const;

  readonly options = signal<OrderFormOptions | null>(null);
  readonly query = signal<OrderListQuery>({
    page: 1,
    pageSize: 10,
    search: '',
    scope: 'all',
    ownerUserId: '',
    status: '',
    campaignId: '',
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

  readonly hasFilters = computed(() => {
    const q = this.query();
    return (
      q.search.trim().length > 0 ||
      q.scope === 'mine' ||
      q.ownerUserId !== '' ||
      q.status !== '' ||
      q.campaignId !== ''
    );
  });

  ngOnInit() {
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

  filterCampaign(value: string) {
    this.changeQuery({ campaignId: value, page: 1 });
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
      campaignId: '',
      page: 1,
    });
  }

  changeQuery(patch: Partial<OrderListQuery>) {
    this.query.update((current) => ({ ...current, ...patch }));
    void this.load();
  }

  actions(item: OrderSummary): CxMenuAction[] {
    const list: CxMenuAction[] = [{ id: 'open', label: 'Abrir / Editar' }];
    if (this.canManage() && item.status === 'DRAFT') {
      list.push({ id: 'confirm', label: 'Confirmar pedido' });
    }
    if (this.canReassign()) {
      list.push({ id: 'reassign', label: 'Reasignar responsable' });
    }
    return list;
  }

  async selectAction(actionId: string, item: OrderSummary) {
    if (actionId === 'open') {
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
