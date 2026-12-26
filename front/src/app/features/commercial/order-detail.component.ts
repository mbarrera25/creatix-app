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
  CxAvatar,
  CxBadge,
  CxBreadcrumb,
  CxButton,
  CxCard,
  CxDrawer,
  CxEmptyState,
  CxTable,
} from '@creatix/components';
import { clientsRoute } from '../../core/services/clients.service';
import {
  OrderCustomizationAttachment,
  OrderDetail,
  OrderFormOptions,
  OrderLineCustomization,
  OrderLineItem,
  OrderPaymentStatus,
  OrderProductionStatus,
  OrderReceipt,
  OrderStatus,
  OrdersService,
  ordersRoute,
} from '../../core/services/orders.service';
import { homeBreadcrumb } from '../../shared/home-breadcrumb';
import { OrderCostsPanelComponent } from './order-costs-panel.component';
import { OrderOperationsPanelComponent } from './order-operations-panel.component';
import { OrderProfitabilityPanelComponent } from './order-profitability-panel.component';

type OrderDetailTab =
  | 'summary'
  | 'products'
  | 'payments'
  | 'deliveries'
  | 'costs'
  | 'profitability'
  | 'receipt'
  | 'history';

@Component({
  selector: 'app-order-detail',
  imports: [
    RouterLink,
    CxBreadcrumb,
    CxAvatar,
    CxBadge,
    CxButton,
    CxCard,
    CxDrawer,
    CxEmptyState,
    CxTable,
    OrderCostsPanelComponent,
    OrderOperationsPanelComponent,
    OrderProfitabilityPanelComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './order-detail.component.html',
  styleUrl: './order-detail.component.scss',
})
export class OrderDetailComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly service = inject(OrdersService);

  readonly ordersPath = ordersRoute;
  readonly clientsPath = clientsRoute;

  readonly order = signal<OrderDetail | null>(null);
  readonly options = signal<OrderFormOptions | null>(null);
  readonly receipt = signal<OrderReceipt | null>(null);
  readonly receiptLoading = signal(false);
  readonly activeTab = signal<OrderDetailTab>('summary');
  readonly costsCount = signal<number | null>(null);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly pdfDownloading = signal(false);
  readonly labelDownloading = signal(false);
  readonly copiedWhatsapp = signal(false);
  readonly error = signal('');
  readonly feedback = signal('');

  // Drawer de reasignación
  readonly reassignOpen = signal(false);
  readonly reassignOwnerId = signal('');
  readonly reassignReason = signal('');
  readonly reassignError = signal('');

  // Drawer de cancelación (ADR-0005)
  readonly cancelOpen = signal(false);
  readonly cancelReasonId = signal('');
  readonly cancelObservations = signal('');
  readonly cancelError = signal('');

  private orderId = '';
  private feedbackTimer?: ReturnType<typeof setTimeout>;
  private copiedTimer?: ReturnType<typeof setTimeout>;

  readonly breadcrumbs = computed(() => [
    homeBreadcrumb,
    { label: 'Pedidos', route: ordersRoute },
    { label: this.order()?.orderNumber ?? 'Ficha del pedido' },
  ]);

  readonly canManage = computed(
    () => this.options()?.permissions.includes('ORDERS_MANAGE') ?? false,
  );
  readonly canReassign = computed(
    () => this.options()?.permissions.includes('ORDERS_REASSIGN') ?? false,
  );
  readonly canManageProduction = computed(
    () =>
      this.options()?.permissions.includes('ORDERS_PRODUCTION_MANAGE') ?? false,
  );
  readonly canCancel = computed(
    () => this.options()?.permissions.includes('ORDERS_CANCEL') ?? false,
  );

  readonly selectedCancelReason = computed(() => {
    const id = this.cancelReasonId();
    return (
      this.options()?.cancellationReasons.find((r) => r.id === id) ?? null
    );
  });

  readonly postedPayments = computed(
    () => this.order()?.payments.filter((p) => p.status === 'POSTED') ?? [],
  );

  readonly totalCustomizationsCount = computed(() => {
    const o = this.order();
    if (!o) return 0;
    return o.lines.reduce((acc, l) => acc + (l.customizations?.length ?? 0), 0);
  });

  ngOnInit() {
    this.orderId = this.route.snapshot.paramMap.get('id') ?? '';
    const tabParam = this.route.snapshot.queryParamMap.get('tab');
    const validTabs: OrderDetailTab[] = [
      'summary',
      'products',
      'payments',
      'deliveries',
      'costs',
      'profitability',
      'receipt',
      'history',
    ];
    if (tabParam && validTabs.includes(tabParam as OrderDetailTab)) {
      this.activeTab.set(tabParam as OrderDetailTab);
    }
    void this.initPage();
  }

  ngOnDestroy() {
    clearTimeout(this.feedbackTimer);
    clearTimeout(this.copiedTimer);
  }

  async initPage() {
    if (!this.orderId) {
      this.error.set('Identificador de pedido no válido.');
      this.loading.set(false);
      return;
    }
    this.loading.set(true);
    this.error.set('');
    try {
      const [opts, detail] = await Promise.all([
        this.service.getFormOptions(),
        this.service.find(this.orderId),
      ]);
      this.options.set(opts);
      this.order.set(detail);
      if (this.activeTab() === 'receipt') {
        await this.loadReceipt();
      }
    } catch (err) {
      this.error.set(this.messageOf(err));
    } finally {
      this.loading.set(false);
    }
  }

  async reloadOrder() {
    if (!this.orderId) return;
    try {
      const detail = await this.service.find(this.orderId);
      this.order.set(detail);
      if (this.receipt() || this.activeTab() === 'receipt') {
        await this.loadReceipt();
      }
    } catch (err) {
      this.notify(this.messageOf(err));
    }
  }

  selectTab(tab: OrderDetailTab) {
    this.activeTab.set(tab);
    if (tab === 'receipt' && !this.receipt()) {
      void this.loadReceipt();
    }
  }

  async loadReceipt() {
    if (!this.orderId) return;
    this.receiptLoading.set(true);
    try {
      const data = await this.service.getReceipt(this.orderId);
      this.receipt.set(data);
    } catch (err) {
      this.notify(this.messageOf(err));
    } finally {
      this.receiptLoading.set(false);
    }
  }

  async confirmOrder() {
    const o = this.order();
    if (!o || o.status !== 'DRAFT' || this.saving()) return;
    this.saving.set(true);
    try {
      const updated = await this.service.confirm(o.id);
      this.order.set(updated);
      this.receipt.set(null);
      this.notify(`Pedido ${updated.orderNumber} confirmado.`);
    } catch (err) {
      this.notify(this.messageOf(err));
    } finally {
      this.saving.set(false);
    }
  }

  async changeProductionStatus(status: OrderProductionStatus) {
    const o = this.order();
    if (!o || this.saving()) return;
    this.saving.set(true);
    try {
      const updated = await this.service.updateProductionStatus(o.id, status);
      this.order.set(updated);
      this.receipt.set(null);
      this.notify(
        `Producción actualizada a "${this.productionLabel(status)}".`,
      );
    } catch (err) {
      this.notify(this.messageOf(err));
    } finally {
      this.saving.set(false);
    }
  }

  openReassignDrawer() {
    const o = this.order();
    if (!o) return;
    this.reassignOwnerId.set(o.owner.id);
    this.reassignReason.set('');
    this.reassignError.set('');
    this.reassignOpen.set(true);
  }

  async submitReassign() {
    const o = this.order();
    const ownerId = this.reassignOwnerId();
    if (!o || !ownerId || this.saving()) return;
    this.saving.set(true);
    this.reassignError.set('');
    try {
      const updated = await this.service.reassignOwner(
        o.id,
        ownerId,
        this.reassignReason().trim() || null,
      );
      this.order.set(updated);
      this.receipt.set(null);
      this.reassignOpen.set(false);
      this.notify(`Responsable actualizado a ${updated.owner.fullName}.`);
    } catch (err) {
      this.reassignError.set(this.messageOf(err));
    } finally {
      this.saving.set(false);
    }
  }

  openCancelDrawer() {
    const reasons = this.options()?.cancellationReasons ?? [];
    this.cancelReasonId.set(reasons[0]?.id ?? '');
    this.cancelObservations.set('');
    this.cancelError.set('');
    this.cancelOpen.set(true);
  }

  async submitCancel() {
    const o = this.order();
    const reasonId = this.cancelReasonId();
    if (!o || !reasonId || this.saving()) return;
    const reason = this.selectedCancelReason();
    const obs = this.cancelObservations().trim();
    if (reason?.requiresObservations && !obs) {
      this.cancelError.set(
        'Este motivo exige ingresar observaciones para cancelar el pedido.',
      );
      return;
    }
    this.saving.set(true);
    this.cancelError.set('');
    try {
      const updated = await this.service.cancelOrder(o.id, reasonId, obs || null);
      this.order.set(updated);
      this.receipt.set(null);
      this.cancelOpen.set(false);
      this.notify(`Pedido ${updated.orderNumber} cancelado.`);
    } catch (err) {
      this.cancelError.set(this.messageOf(err));
    } finally {
      this.saving.set(false);
    }
  }

  async copyWhatsAppSummary() {
    try {
      let current = this.receipt();
      if (!current) {
        current = await this.service.getReceipt(this.orderId);
        this.receipt.set(current);
      }
      await navigator.clipboard.writeText(current.whatsappText);
      this.copiedWhatsapp.set(true);
      clearTimeout(this.copiedTimer);
      this.copiedTimer = setTimeout(() => this.copiedWhatsapp.set(false), 2600);
      this.notify('Resumen para WhatsApp copiado al portapapeles.');
    } catch {
      this.notify(
        'No se pudo copiar automáticamente; abre la pestaña Comprobante para copiar el texto.',
      );
    }
  }

  async downloadReceiptPdf() {
    const o = this.order();
    if (!o || this.pdfDownloading()) return;
    this.pdfDownloading.set(true);
    try {
      const blob = await this.service.downloadReceiptPdf(o.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `comprobante-${o.orderNumber}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.notify(`PDF no fiscal de ${o.orderNumber} descargado.`);
    } catch (err) {
      this.notify(this.messageOf(err));
    } finally {
      this.pdfDownloading.set(false);
    }
  }

  async downloadShippingLabelPdf() {
    const o = this.order();
    if (!o || this.labelDownloading()) return;
    this.labelDownloading.set(true);
    try {
      const blob = await this.service.downloadShippingLabelPdf(o.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `etiqueta-envio-${o.orderNumber}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.notify(`Etiqueta de envío ${o.orderNumber} generada.`);
    } catch (err) {
      this.notify(this.messageOf(err));
    } finally {
      this.labelDownloading.set(false);
    }
  }

  async downloadAttachment(
    line: OrderLineItem,
    cust: OrderLineCustomization,
    att: OrderCustomizationAttachment,
  ) {
    const o = this.order();
    if (!o) return;
    try {
      const blob = await this.service.downloadCustomizationAttachment(
        o.id,
        line.id,
        cust.id,
        att.id,
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = att.originalFileName;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      this.notify(this.messageOf(err));
    }
  }

  goToEdit() {
    if (!this.orderId) return;
    void this.router.navigate([ordersRoute, this.orderId, 'editar']);
  }

  remainingQty(line: OrderLineItem): string {
    const ordered = Number(line.quantity) || 0;
    const delivered = Number(line.deliveredQuantity) || 0;
    const diff = Math.max(0, Math.round((ordered - delivered) * 10000) / 10000);
    return String(diff);
  }

  formatCityState(city?: string | null, state?: string | null): string {
    return [city, state].filter((v): v is string => !!v).join(', ');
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

  approvalLabel(status: string): string {
    if (status === 'APPROVED') return 'Aprobado';
    if (status === 'CHANGES_REQUESTED') return 'Con cambios';
    return 'Pendiente';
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

  formatDateTime(iso: string | null | undefined): string {
    if (!iso) return '—';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return iso;
    return date.toLocaleString('es-VE', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  }

  private notify(message: string) {
    this.feedback.set(message);
    clearTimeout(this.feedbackTimer);
    this.feedbackTimer = setTimeout(() => this.feedback.set(''), 4200);
  }

  private messageOf(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      const msg = error.error?.message;
      if (typeof msg === 'string' && msg) return msg;
    }
    return 'No se pudo completar la operación en el pedido.';
  }
}
