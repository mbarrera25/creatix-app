import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  CxAvatar,
  CxBadge,
  CxButton,
  CxCard,
  CxEmptyState,
  CxStatCard,
} from '@creatix/components';
import { AuthService } from '../../core/services/auth.service';
import { campaignsRoute } from '../../core/services/campaigns.service';
import { clientsRoute } from '../../core/services/clients.service';
import {
  CommercialDashboard,
  CommercialDashboardQuery,
  OrderFormOptions,
  OrderPaymentStatus,
  OrderProductionStatus,
  OrderStatus,
  OrdersService,
  newOrderRoute,
  ordersRoute,
} from '../../core/services/orders.service';

type PeriodPreset = 'all' | 'today' | '7d' | '30d' | 'month';

@Component({
  selector: 'app-dashboard',
  imports: [
    RouterLink,
    CxCard,
    CxBadge,
    CxAvatar,
    CxButton,
    CxStatCard,
    CxEmptyState,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly ordersService = inject(OrdersService);

  readonly ordersPath = ordersRoute;
  readonly newOrderPath = newOrderRoute;
  readonly clientsPath = clientsRoute;
  readonly campaignsPath = campaignsRoute;

  readonly options = signal<OrderFormOptions | null>(null);
  readonly data = signal<CommercialDashboard | null>(null);
  readonly loading = signal(true);
  readonly forbidden = signal(false);
  readonly error = signal('');

  readonly period = signal<PeriodPreset>('all');
  readonly scope = signal<'all' | 'mine'>('all');
  readonly ownerUserId = signal('');
  readonly campaignId = signal('');
  readonly branchId = signal('');

  readonly firstName = computed(
    () => this.auth.user()?.firstName ?? 'Equipo',
  );
  readonly tenantName = computed(
    () => this.data()?.tenantName ?? this.auth.tenant()?.name ?? 'Empresa activa',
  );
  readonly canManage = computed(
    () => this.options()?.permissions.includes('ORDERS_MANAGE') ?? false,
  );

  readonly maxProductionCount = computed(() => {
    const items = this.data()?.productionBreakdown ?? [];
    return Math.max(1, ...items.map((i) => i.count));
  });

  readonly alerts = computed(() => {
    const d = this.data();
    if (!d) return [];
    const list: { kind: 'warning' | 'primary' | 'error'; title: string; detail: string; link: string }[] = [];
    if (d.kpis.pendingDeliveryOrders > 0) {
      list.push({
        kind: 'primary',
        title: `${d.kpis.pendingDeliveryOrders} pedido(s) pendientes de entrega`,
        detail: 'Pedidos confirmados que aún no han completado su entrega.',
        link: ordersRoute,
      });
    }
    if (d.kpis.pendingPaymentOrders > 0) {
      list.push({
        kind: 'warning',
        title: `${d.kpis.pendingPaymentOrders} pedido(s) con saldo por cobrar`,
        detail: 'Revisa los saldos por moneda y registra los abonos recibidos.',
        link: ordersRoute,
      });
    }
    if (d.kpis.pendingCustomizationApprovals > 0) {
      list.push({
        kind: 'error',
        title: `${d.kpis.pendingCustomizationApprovals} personalización(es) sin aprobar`,
        detail: 'Diseños pendientes de aprobación o con cambios solicitados en pedidos activos.',
        link: ordersRoute,
      });
    }
    return list;
  });

  ngOnInit() {
    void this.init();
  }

  async init() {
    this.loading.set(true);
    this.error.set('');
    this.forbidden.set(false);
    try {
      const opts = await this.ordersService.getFormOptions();
      this.options.set(opts);
    } catch (err) {
      if (err instanceof HttpErrorResponse && err.status === 403) {
        this.forbidden.set(true);
        this.loading.set(false);
        return;
      }
      this.options.set(null);
    }
    await this.load();
  }

  async load() {
    this.loading.set(true);
    this.error.set('');
    this.forbidden.set(false);
    try {
      const query = this.buildQuery();
      const dashboard = await this.ordersService.getDashboard(query);
      this.data.set(dashboard);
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

  setPeriod(value: string) {
    const valid: PeriodPreset[] = ['all', 'today', '7d', '30d', 'month'];
    this.period.set(
      valid.includes(value as PeriodPreset) ? (value as PeriodPreset) : 'all',
    );
    void this.load();
  }

  setScope(value: 'all' | 'mine') {
    this.scope.set(value);
    if (value === 'mine') {
      this.ownerUserId.set('');
    }
    void this.load();
  }

  setOwner(value: string) {
    this.ownerUserId.set(value);
    this.scope.set('all');
    void this.load();
  }

  setCampaign(value: string) {
    this.campaignId.set(value);
    void this.load();
  }

  setBranch(value: string) {
    this.branchId.set(value);
    void this.load();
  }

  clearFilters() {
    this.period.set('all');
    this.scope.set('all');
    this.ownerUserId.set('');
    this.campaignId.set('');
    this.branchId.set('');
    void this.load();
  }

  productionPct(count: number): number {
    return Math.round((count / this.maxProductionCount()) * 100);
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
        return 'Parcial';
      case 'REFUNDED':
        return 'Reembolsado';
      default:
        return 'Sin pago';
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

  paymentMethodLabel(method: string): string {
    const map: Record<string, string> = {
      CASH: 'Efectivo',
      TRANSFER: 'Transferencia',
      PAGO_MOVIL: 'Pago Móvil',
      ZELLE: 'Zelle',
      BINANCE: 'Binance',
      POS: 'Punto de venta',
      OTHER: 'Otro',
    };
    return map[method] ?? method;
  }

  formatMoney(raw: string | number | null | undefined): string {
    const n = Number(raw ?? 0);
    if (!Number.isFinite(n)) return '0,00';
    return n.toLocaleString('es-VE', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  private buildQuery(): CommercialDashboardQuery {
    const { dateFrom, dateTo } = this.resolveDates(this.period());
    return {
      scope: this.scope(),
      ownerUserId: this.ownerUserId() || undefined,
      campaignId: this.campaignId() || undefined,
      branchId: this.branchId() || undefined,
      dateFrom,
      dateTo,
    };
  }

  private resolveDates(preset: PeriodPreset): {
    dateFrom?: string;
    dateTo?: string;
  } {
    if (preset === 'all') return {};
    const now = new Date();
    const to = now.toISOString().slice(0, 10);
    if (preset === 'today') return { dateFrom: to, dateTo: to };
    if (preset === '7d') {
      const from = new Date(now);
      from.setDate(from.getDate() - 6);
      return { dateFrom: from.toISOString().slice(0, 10), dateTo: to };
    }
    if (preset === '30d') {
      const from = new Date(now);
      from.setDate(from.getDate() - 29);
      return { dateFrom: from.toISOString().slice(0, 10), dateTo: to };
    }
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    return { dateFrom: monthStart.toISOString().slice(0, 10), dateTo: to };
  }

  private messageOf(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      const msg = error.error?.message;
      if (typeof msg === 'string' && msg) return msg;
    }
    return 'No se pudo cargar el dashboard comercial.';
  }
}
