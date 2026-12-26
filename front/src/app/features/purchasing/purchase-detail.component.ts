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
  CxBadge,
  CxBreadcrumb,
  CxButton,
  CxCard,
  CxDrawer,
  CxEmptyState,
  CxStatCard,
  CxTable,
} from '@creatix/components';
import {
  PurchaseDetail,
  PurchaseLine,
  PurchasePaymentStatus,
  PurchaseReceptionRecord,
  PurchaseReceptionStatus,
  PurchaseStatus,
  PurchasesService,
  destinationLabel,
  formatDateVE,
  formatMoneyVE,
  paymentStatusLabel,
  purchaseStatusLabel,
  purchasesRoute,
  receptionStatusLabel,
} from '../../core/services/purchases.service';
import {
  PurchasePaymentRecord,
  paymentMethodLabel,
} from '../../core/services/expenses-payables.service';
import { suppliersRoute } from '../../core/services/suppliers.service';
import { TenantUsersService } from '../../core/services/tenant-users.service';
import { homeBreadcrumb } from '../../shared/home-breadcrumb';
import { PurchaseAllocationDrawerComponent } from './purchase-allocation-drawer.component';
import {
  PurchasePaymentDrawerComponent,
  PurchasePaymentTarget,
} from './purchase-payment-drawer.component';
import { PurchaseReceptionDrawerComponent } from './purchase-reception-drawer.component';
import { PurchasingNavComponent } from './purchasing-nav.component';

type PurchaseTab = 'detail' | 'reception' | 'orders' | 'payments' | 'history';

@Component({
  selector: 'app-purchase-detail',
  imports: [
    FormsModule,
    RouterLink,
    CxBreadcrumb,
    CxCard,
    CxStatCard,
    CxBadge,
    CxButton,
    CxTable,
    CxEmptyState,
    CxDrawer,
    PurchasingNavComponent,
    PurchaseAllocationDrawerComponent,
    PurchaseReceptionDrawerComponent,
    PurchasePaymentDrawerComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './purchase-detail.component.html',
  styleUrl: './purchase-detail.component.scss',
})
export class PurchaseDetailComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly service = inject(PurchasesService);
  private readonly users = inject(TenantUsersService);

  readonly purchasesPath = purchasesRoute;
  readonly suppliersPath = suppliersRoute;

  readonly purchase = signal<PurchaseDetail | null>(null);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly canManage = signal(false);
  readonly error = signal('');
  readonly feedback = signal('');
  readonly activeTab = signal<PurchaseTab>('detail');

  readonly cancelOpen = signal(false);
  readonly cancelReason = signal('');
  readonly cancelError = signal('');

  readonly allocationLine = signal<PurchaseLine | null>(null);
  readonly receptionOpen = signal(false);
  readonly reverseTarget = signal<PurchaseReceptionRecord | null>(null);
  readonly reverseReason = signal('');
  readonly reverseError = signal('');

  readonly paymentOpen = signal(false);
  readonly reversePaymentTarget = signal<PurchasePaymentRecord | null>(null);
  readonly reversePaymentReason = signal('');
  readonly reversePaymentError = signal('');

  readonly paymentMethodText = paymentMethodLabel;

  readonly canRecordPayment = computed(() => {
    const p = this.purchase();
    if (!p || p.status !== 'CONFIRMED') return false;
    return Number(p.balanceAmount) > 0.004;
  });

  readonly paymentDrawerTarget = computed<PurchasePaymentTarget | null>(() => {
    const p = this.purchase();
    if (!p) return null;
    return {
      purchaseId: p.id,
      purchaseNumber: p.purchaseNumber,
      supplierName: p.supplierName,
      currencyId: p.currencyId,
      currencyCode: p.currencyCode,
      totalAmount: p.totalAmount,
      paidAmount: p.paidAmount,
      balanceAmount: p.balanceAmount,
    };
  });

  readonly hasPendingReception = computed(() => {
    const p = this.purchase();
    if (!p || p.status !== 'CONFIRMED') return false;
    return p.lines.some((l) => {
      const receivable =
        l.itemType === 'CATALOG' &&
        l.lineKind === 'GOOD' &&
        l.inventoryControlSnapshot !== 'NONE' &&
        l.destination !== 'INTERNAL_CONSUMPTION';
      if (!receivable) return false;
      return Number(l.quantity) - Number(l.receivedQuantity) > 0.00005;
    });
  });

  private purchaseId = '';
  private feedbackTimer?: ReturnType<typeof setTimeout>;

  readonly breadcrumbs = computed(() => [
    homeBreadcrumb,
    { label: 'Compras y gastos', route: purchasesRoute },
    { label: 'Compras', route: purchasesRoute },
    {
      label: this.purchase()
        ? `#${this.purchase()!.purchaseNumber}`
        : 'Ficha de compra',
    },
  ]);

  readonly formatMoney = formatMoneyVE;
  readonly formatDate = formatDateVE;
  readonly statusLabel = purchaseStatusLabel;
  readonly receptionLabel = receptionStatusLabel;
  readonly paymentLabel = paymentStatusLabel;
  readonly destLabel = destinationLabel;

  ngOnInit() {
    this.purchaseId = this.route.snapshot.paramMap.get('id') ?? '';
    void this.loadPermissions();
    void this.load();
  }

  ngOnDestroy() {
    clearTimeout(this.feedbackTimer);
  }

  async loadPermissions() {
    try {
      const access = await this.users.permissions();
      this.canManage.set(access.permissions.includes('OPERATIONS_MANAGE'));
    } catch {
      this.canManage.set(false);
    }
  }

  async load() {
    if (!this.purchaseId) {
      this.error.set('Identificador de compra no válido.');
      return;
    }
    this.loading.set(true);
    this.error.set('');
    try {
      const detail = await this.service.find(this.purchaseId);
      this.purchase.set(detail);
    } catch (error) {
      this.error.set(this.messageOf(error));
    } finally {
      this.loading.set(false);
    }
  }

  async editPurchase() {
    const p = this.purchase();
    if (!p || p.status !== 'DRAFT') return;
    await this.router.navigate(['/compras', p.id, 'editar']);
  }

  async confirmPurchase() {
    const p = this.purchase();
    if (!p || p.status !== 'DRAFT' || this.saving()) return;
    this.saving.set(true);
    try {
      const updated = await this.service.confirm(p.id);
      this.purchase.set(updated);
      this.notify(
        `Compra #${updated.purchaseNumber} confirmada sin recepción ni pago automático.`,
      );
    } catch (error) {
      this.notify(this.messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  openCancel() {
    this.cancelReason.set('');
    this.cancelError.set('');
    this.cancelOpen.set(true);
  }

  openAllocation(line: PurchaseLine) {
    this.allocationLine.set(line);
  }

  onAllocationsSaved(updated: PurchaseDetail) {
    this.allocationLine.set(null);
    this.purchase.set(updated);
    this.notify('Asignación a pedidos actualizada correctamente.');
  }

  onReceptionSaved(updated: PurchaseDetail) {
    this.receptionOpen.set(false);
    this.purchase.set(updated);
    this.notify('Recepción registrada e ingresada a Inventario.');
  }

  onPaymentSaved(updated: PurchaseDetail) {
    this.paymentOpen.set(false);
    this.purchase.set(updated);
    this.notify('Pago al proveedor registrado correctamente.');
  }

  openReversePayment(pay: PurchasePaymentRecord) {
    this.reversePaymentTarget.set(pay);
    this.reversePaymentReason.set('');
    this.reversePaymentError.set('');
  }

  async submitReversePayment() {
    const p = this.purchase();
    const pay = this.reversePaymentTarget();
    if (!p || !pay || this.saving()) return;
    const reason = this.reversePaymentReason().trim();
    if (!reason) {
      this.reversePaymentError.set('El motivo de reversión es obligatorio.');
      return;
    }
    this.saving.set(true);
    this.reversePaymentError.set('');
    try {
      const updated = await this.service.reversePayment(p.id, pay.id, reason);
      this.purchase.set(updated);
      this.reversePaymentTarget.set(null);
      this.notify('Pago revertido y saldo recalculado correctamente.');
    } catch (error) {
      this.reversePaymentError.set(this.messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  openReverseReception(rec: PurchaseReceptionRecord) {
    this.reverseTarget.set(rec);
    this.reverseReason.set('');
    this.reverseError.set('');
  }

  async submitReverseReception() {
    const p = this.purchase();
    const rec = this.reverseTarget();
    if (!p || !rec || this.saving()) return;
    const reason = this.reverseReason().trim();
    if (!reason) {
      this.reverseError.set('El motivo de reversión es obligatorio.');
      return;
    }
    this.saving.set(true);
    this.reverseError.set('');
    try {
      const updated = await this.service.reverseReception(p.id, rec.id, reason);
      this.purchase.set(updated);
      this.reverseTarget.set(null);
      this.notify(`Recepción ${rec.receptionNumber} revertida en Inventario.`);
    } catch (error) {
      this.reverseError.set(this.messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  lineById(lineId: string): PurchaseLine | null {
    return this.purchase()?.lines.find((l) => l.id === lineId) ?? null;
  }

  async submitCancel() {
    const p = this.purchase();
    if (!p || this.saving()) return;
    const reason = this.cancelReason().trim();
    if (!reason) {
      this.cancelError.set('El motivo de anulación es obligatorio.');
      return;
    }
    this.saving.set(true);
    this.cancelError.set('');
    try {
      const updated = await this.service.cancel(p.id, reason);
      this.purchase.set(updated);
      this.cancelOpen.set(false);
      this.notify(`Compra #${updated.purchaseNumber} anulada.`);
    } catch (error) {
      this.cancelError.set(this.messageOf(error));
    } finally {
      this.saving.set(false);
    }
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

  formatDateTime(iso: string | null): string {
    if (!iso) return '—';
    const d = new Date(iso);
    if (!Number.isFinite(+d)) return iso;
    return d.toLocaleString('es-VE', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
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
      if (Array.isArray(msg) && msg.length) return String(msg[0]);
      if (typeof msg === 'string' && msg) return msg;
      if (error.status === 404) {
        return 'Compra no encontrada en la empresa activa.';
      }
    }
    return 'No se pudo cargar la ficha de la compra.';
  }
}
