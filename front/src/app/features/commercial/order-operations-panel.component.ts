import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { CxBadge, CxButton, CxCard, CxDrawer, CxEmptyState } from '@creatix/components';
import {
  OrderDeliveryItem,
  OrderDeliveryStatus,
  OrderDetail,
  OrderFormOptions,
  OrderPaymentItem,
  OrderPaymentMethod,
  OrdersService,
} from '../../core/services/orders.service';

@Component({
  selector: 'app-order-operations-panel',
  imports: [CxCard, CxButton, CxBadge, CxDrawer, CxEmptyState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './order-operations-panel.component.html',
  styleUrl: './order-operations-panel.component.scss',
})
export class OrderOperationsPanelComponent {
  private readonly ordersService = inject(OrdersService);

  readonly mode = input.required<'payments' | 'deliveries'>();
  readonly order = input.required<OrderDetail>();
  readonly options = input.required<OrderFormOptions>();
  readonly orderChanged = output<void>();

  readonly saving = signal(false);
  readonly labelDownloading = signal(false);
  readonly error = signal('');
  readonly feedback = signal('');

  // Drawer de pago
  readonly paymentOpen = signal(false);
  readonly payMethod = signal<OrderPaymentMethod>('PAGO_MOVIL');
  readonly payCurrencyId = signal('');
  readonly payAmount = signal('');
  readonly payRateToOrder = signal('');
  readonly payRef = signal('');
  readonly payDate = signal(new Date().toISOString().slice(0, 10));
  readonly payNotes = signal('');

  // Drawer de reversión
  readonly reverseTarget = signal<OrderPaymentItem | null>(null);
  readonly reverseReason = signal('');

  // Drawer de entrega
  readonly deliveryOpen = signal(false);
  readonly delStatus = signal<OrderDeliveryStatus>('DELIVERED');
  readonly delScheduledDate = signal('');
  readonly delActualDate = signal(new Date().toISOString().slice(0, 10));
  readonly delTracking = signal('');
  readonly delAgency = signal('');
  readonly delLogisticsUserId = signal('');
  readonly delReceivedBy = signal('');
  readonly delNotes = signal('');
  readonly delLineQty = signal<Record<string, string>>({});

  readonly canManagePayments = computed(() =>
    this.options().permissions.includes('ORDERS_PAYMENTS_MANAGE'),
  );
  readonly canReversePayments = computed(() =>
    this.options().permissions.includes('ORDERS_PAYMENTS_REVERSE'),
  );
  readonly canManageDeliveries = computed(() =>
    this.options().permissions.includes('ORDERS_DELIVERIES_MANAGE'),
  );

  readonly isOrderPayable = computed(() => {
    const o = this.order();
    return (
      (o.status === 'CONFIRMED' || o.status === 'DELIVERED') &&
      Number(o.balanceAmount) > 0
    );
  });

  readonly pendingLines = computed(() =>
    this.order()
      .lines.map((l) => {
        const ordered = Number(l.quantity) || 0;
        const delivered = Number(l.deliveredQuantity) || 0;
        const remaining = Math.max(0, Math.round((ordered - delivered) * 10000) / 10000);
        return { ...l, remaining };
      })
      .filter((l) => l.remaining > 0),
  );

  readonly isOrderDeliverable = computed(() => {
    const o = this.order();
    return (
      (o.status === 'CONFIRMED' || o.status === 'DELIVERED') &&
      this.pendingLines().length > 0
    );
  });

  readonly payCurrencyDiffers = computed(
    () => !!this.payCurrencyId() && this.payCurrencyId() !== this.order().currencyId,
  );

  // ===== Pagos =====

  openPaymentDrawer() {
    this.error.set('');
    this.payMethod.set('PAGO_MOVIL');
    this.payCurrencyId.set(this.order().currencyId);
    this.payAmount.set(this.order().balanceAmount);
    this.payRateToOrder.set('');
    this.payRef.set('');
    this.payDate.set(new Date().toISOString().slice(0, 10));
    this.payNotes.set('');
    this.paymentOpen.set(true);
  }

  async submitPayment() {
    if (this.saving()) return;
    this.error.set('');
    this.saving.set(true);
    try {
      await this.ordersService.recordPayment(this.order().id, {
        paymentMethod: this.payMethod(),
        currencyId: this.payCurrencyId(),
        amount: this.payAmount().trim(),
        exchangeRateToOrder: this.payCurrencyDiffers()
          ? this.payRateToOrder().trim() || null
          : null,
        reference: this.payRef().trim() || null,
        paymentDate: this.payDate(),
        notes: this.payNotes().trim() || null,
      });
      this.paymentOpen.set(false);
      this.feedback.set('Pago registrado correctamente.');
      this.orderChanged.emit();
    } catch (err) {
      this.error.set(this.messageOf(err));
    } finally {
      this.saving.set(false);
    }
  }

  openReverseDrawer(payment: OrderPaymentItem) {
    this.error.set('');
    this.reverseReason.set('');
    this.reverseTarget.set(payment);
  }

  async submitReverse() {
    const target = this.reverseTarget();
    if (!target || this.saving()) return;
    this.error.set('');
    this.saving.set(true);
    try {
      await this.ordersService.reversePayment(
        this.order().id,
        target.id,
        this.reverseReason().trim(),
      );
      this.reverseTarget.set(null);
      this.feedback.set('Pago revertido y saldo recalculado.');
      this.orderChanged.emit();
    } catch (err) {
      this.error.set(this.messageOf(err));
    } finally {
      this.saving.set(false);
    }
  }

  // ===== Entregas =====

  openDeliveryDrawer() {
    this.error.set('');
    const o = this.order();
    this.delStatus.set('DELIVERED');
    this.delScheduledDate.set(o.estimatedDeliveryDate ?? '');
    this.delActualDate.set(new Date().toISOString().slice(0, 10));
    this.delTracking.set('');
    this.delAgency.set(o.deliverySnapshot?.courierAgency ?? '');
    this.delLogisticsUserId.set('');
    this.delReceivedBy.set(o.deliverySnapshot?.contactName ?? o.clientName ?? '');
    this.delNotes.set('');
    const qtyMap: Record<string, string> = {};
    for (const l of this.pendingLines()) {
      qtyMap[l.id] = String(l.remaining);
    }
    this.delLineQty.set(qtyMap);
    this.deliveryOpen.set(true);
  }

  setDeliveryLineQty(lineId: string, value: string) {
    this.delLineQty.update((curr) => ({ ...curr, [lineId]: value }));
  }

  async submitDelivery() {
    if (this.saving()) return;
    const qtyMap = this.delLineQty();
    const lines = this.pendingLines()
      .map((l) => ({ orderLineId: l.id, quantity: (qtyMap[l.id] ?? '').trim() }))
      .filter((l) => Number(l.quantity) > 0);
    if (!lines.length) {
      this.error.set('Indica al menos una cantidad mayor a cero para entregar.');
      return;
    }

    this.error.set('');
    this.saving.set(true);
    try {
      await this.ordersService.recordDelivery(this.order().id, {
        status: this.delStatus(),
        scheduledDate: this.delScheduledDate() || null,
        actualDeliveryDate:
          this.delStatus() === 'DELIVERED' ? this.delActualDate() || null : null,
        trackingNumber: this.delTracking().trim() || null,
        courierAgency: this.delAgency().trim() || null,
        logisticsResponsibleUserId: this.delLogisticsUserId() || null,
        receivedByName: this.delReceivedBy().trim() || null,
        notes: this.delNotes().trim() || null,
        idempotencyKey: `del-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        lines,
      });
      this.deliveryOpen.set(false);
      this.feedback.set('Entrega registrada correctamente.');
      this.orderChanged.emit();
    } catch (err) {
      this.error.set(this.messageOf(err));
    } finally {
      this.saving.set(false);
    }
  }

  async markDelivered(delivery: OrderDeliveryItem) {
    if (this.saving()) return;
    this.error.set('');
    this.saving.set(true);
    try {
      await this.ordersService.updateDeliveryStatus(
        this.order().id,
        delivery.id,
        'DELIVERED',
        { actualDeliveryDate: new Date().toISOString().slice(0, 10) },
      );
      this.feedback.set(`Entrega #${delivery.deliveryNumber} marcada como entregada.`);
      this.orderChanged.emit();
    } catch (err) {
      this.error.set(this.messageOf(err));
    } finally {
      this.saving.set(false);
    }
  }

  async onUploadEvidence(delivery: OrderDeliveryItem, event: Event) {
    const inputEl = event.target as HTMLInputElement;
    const file = inputEl.files?.[0];
    inputEl.value = '';
    if (!file || this.saving()) return;
    this.error.set('');
    this.saving.set(true);
    try {
      await this.ordersService.uploadDeliveryEvidence(this.order().id, delivery.id, file);
      this.feedback.set('Evidencia adjuntada correctamente.');
      this.orderChanged.emit();
    } catch (err) {
      this.error.set(this.messageOf(err));
    } finally {
      this.saving.set(false);
    }
  }

  async downloadEvidence(delivery: OrderDeliveryItem) {
    try {
      const blob = await this.ordersService.downloadDeliveryEvidence(
        this.order().id,
        delivery.id,
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = delivery.evidenceFileName || 'evidencia';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      this.error.set(this.messageOf(err));
    }
  }

  async downloadShippingLabelPdf() {
    if (this.labelDownloading()) return;
    this.labelDownloading.set(true);
    this.error.set('');
    try {
      const o = this.order();
      const blob = await this.ordersService.downloadShippingLabelPdf(o.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `etiqueta-envio-${o.orderNumber}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.feedback.set(`Etiqueta de envío ${o.orderNumber} generada.`);
    } catch (err) {
      this.error.set(this.messageOf(err));
    } finally {
      this.labelDownloading.set(false);
    }
  }

  // ===== Formateadores =====

  formatMoney(raw: string | number | null): string {
    if (raw === null || raw === undefined || raw === '') return '0,00';
    const num = Number(raw);
    if (!Number.isFinite(num)) return String(raw);
    return num.toLocaleString('es-VE', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  methodLabel(m: OrderPaymentMethod): string {
    const map: Record<OrderPaymentMethod, string> = {
      CASH: 'Efectivo',
      TRANSFER: 'Transferencia',
      PAGO_MOVIL: 'Pago Móvil',
      ZELLE: 'Zelle',
      BINANCE: 'Binance / USDT',
      POS: 'Punto de venta',
      OTHER: 'Otro',
    };
    return map[m] ?? m;
  }

  deliveryStatusLabel(s: OrderDeliveryStatus): string {
    const map: Record<OrderDeliveryStatus, string> = {
      SCHEDULED: 'Programada',
      IN_TRANSIT: 'En tránsito',
      DELIVERED: 'Entregada',
      FAILED: 'Fallida',
    };
    return map[s] ?? s;
  }

  deliveryTone(s: OrderDeliveryStatus): 'success' | 'warning' | 'error' | 'primary' {
    if (s === 'DELIVERED') return 'success';
    if (s === 'IN_TRANSIT') return 'primary';
    if (s === 'FAILED') return 'error';
    return 'warning';
  }

  private messageOf(err: unknown): string {
    if (err instanceof HttpErrorResponse) {
      const msg = err.error?.message;
      if (Array.isArray(msg) && msg.length) return String(msg[0]);
      if (typeof msg === 'string' && msg) return msg;
    }
    return 'No se pudo completar la operación.';
  }
}
