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
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  CxActionMenu,
  CxAvatar,
  CxBadge,
  CxBreadcrumb,
  CxButton,
  CxCard,
  CxDrawer,
  CxEmptyState,
  CxInput,
  CxMenuAction,
  CxPagination,
  CxStatCard,
  CxTable,
} from '@creatix/components';
import {
  PurchasePage,
  PurchasePaymentStatus,
  PurchaseReceptionStatus,
  PurchaseStatus,
  PurchasesService,
  formatDateVE,
  formatMoneyVE,
  newPurchaseRoute,
  paymentStatusLabel,
  purchaseStatusLabel,
  purchasesRoute,
  receptionStatusLabel,
} from '../../core/services/purchases.service';
import {
  ExpensesPayablesService,
  PayableItem,
  PayablesPage,
  SupplierPaymentsPage,
  payablesRoute,
  paymentMethodLabel,
} from '../../core/services/expenses-payables.service';
import {
  Supplier,
  SupplierContact,
  SupplierDetail,
  SuppliersService,
  suppliersRoute,
} from '../../core/services/suppliers.service';
import { TenantUsersService } from '../../core/services/tenant-users.service';
import { homeBreadcrumb } from '../../shared/home-breadcrumb';
import {
  PurchasePaymentDrawerComponent,
  PurchasePaymentTarget,
} from './purchase-payment-drawer.component';
import { PurchasingNavComponent } from './purchasing-nav.component';
import { SupplierFormDrawerComponent } from './supplier-form-drawer.component';

type SupplierTab = 'info' | 'contacts' | 'purchases' | 'payments' | 'balances';
type ContactEditor =
  | { kind: 'form'; item?: SupplierContact }
  | { kind: 'status'; item: SupplierContact };

@Component({
  selector: 'app-supplier-detail',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    CxBreadcrumb,
    CxAvatar,
    CxBadge,
    CxButton,
    CxCard,
    CxStatCard,
    CxEmptyState,
    CxActionMenu,
    CxDrawer,
    CxInput,
    CxTable,
    CxPagination,
    PurchasingNavComponent,
    SupplierFormDrawerComponent,
    PurchasePaymentDrawerComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './supplier-detail.component.html',
  styleUrl: './supplier-detail.component.scss',
})
export class SupplierDetailComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly service = inject(SuppliersService);
  private readonly purchasesService = inject(PurchasesService);
  private readonly epService = inject(ExpensesPayablesService);
  private readonly users = inject(TenantUsersService);
  private readonly fb = inject(FormBuilder);

  readonly newPurchasePath = newPurchaseRoute;
  readonly purchasesPath = purchasesRoute;
  readonly payablesPath = payablesRoute;
  readonly purchasesPage = signal<PurchasePage | null>(null);
  readonly purchasesLoading = signal(false);
  readonly purchasesPageNum = signal(1);

  readonly supplierPaymentsPage = signal<SupplierPaymentsPage | null>(null);
  readonly supplierPaymentsLoading = signal(false);
  readonly supplierPayablesPage = signal<PayablesPage | null>(null);
  readonly supplierPayablesLoading = signal(false);
  readonly paymentTarget = signal<PurchasePaymentTarget | null>(null);
  readonly paymentMethodText = paymentMethodLabel;

  readonly formatMoney = formatMoneyVE;
  readonly formatDate = formatDateVE;
  readonly purchaseStatusText = purchaseStatusLabel;
  readonly receptionStatusText = receptionStatusLabel;
  readonly paymentStatusText = paymentStatusLabel;

  readonly supplier = signal<SupplierDetail | null>(null);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly canManage = signal(false);
  readonly error = signal('');
  readonly activeTab = signal<SupplierTab>('contacts');
  readonly editSupplierOpen = signal(false);
  readonly contactEditor = signal<ContactEditor | null>(null);
  readonly contactError = signal('');
  readonly feedback = signal('');

  private supplierId = '';
  private feedbackTimer?: ReturnType<typeof setTimeout>;

  readonly breadcrumbs = computed(() => [
    homeBreadcrumb,
    { label: 'Compras y gastos', route: suppliersRoute },
    { label: 'Proveedores', route: suppliersRoute },
    { label: this.supplier()?.name ?? 'Ficha de proveedor' },
  ]);

  readonly activeContactsCount = computed(
    () => this.supplier()?.contacts.filter((c) => c.isActive).length ?? 0,
  );

  readonly contactForm = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(150)]],
    roleOrDepartment: ['', Validators.maxLength(80)],
    whatsapp: ['', Validators.maxLength(40)],
    phone: ['', Validators.maxLength(40)],
    email: ['', [Validators.email, Validators.maxLength(160)]],
    notes: ['', Validators.maxLength(1000)],
    isPrimary: [false],
  });

  readonly contactDrawerTitle = computed(() => {
    const state = this.contactEditor();
    if (!state) return '';
    if (state.kind === 'form') {
      return state.item ? 'Editar contacto' : 'Nuevo contacto';
    }
    return state.item.isActive ? 'Desactivar contacto' : 'Activar contacto';
  });

  ngOnInit() {
    this.supplierId = this.route.snapshot.paramMap.get('id') ?? '';
    void this.loadPermissions();
    void this.load();
    void this.loadSupplierPurchases(1);
    void this.loadSupplierPayments(1);
    void this.loadSupplierPayables(1);
  }

  async loadSupplierPayments(page: number) {
    if (!this.supplierId) return;
    this.supplierPaymentsLoading.set(true);
    try {
      const res = await this.epService.listSupplierPayments(
        this.supplierId,
        page,
        10,
      );
      this.supplierPaymentsPage.set(res);
    } catch {
      this.supplierPaymentsPage.set(null);
    } finally {
      this.supplierPaymentsLoading.set(false);
    }
  }

  async loadSupplierPayables(page: number) {
    if (!this.supplierId) return;
    this.supplierPayablesLoading.set(true);
    try {
      const res = await this.epService.listPayables({
        supplierId: this.supplierId,
        paymentStatus: 'pending',
        page,
        pageSize: 10,
        sort: 'recent',
      });
      this.supplierPayablesPage.set(res);
    } catch {
      this.supplierPayablesPage.set(null);
    } finally {
      this.supplierPayablesLoading.set(false);
    }
  }

  openPayablePayment(item: PayableItem) {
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

  onSupplierPaymentSaved() {
    this.paymentTarget.set(null);
    this.notify('Pago al proveedor registrado correctamente.');
    void this.load();
    void this.loadSupplierPurchases(this.purchasesPageNum());
    void this.loadSupplierPayments(1);
    void this.loadSupplierPayables(1);
  }

  async loadSupplierPurchases(page: number) {
    if (!this.supplierId) return;
    this.purchasesPageNum.set(page);
    this.purchasesLoading.set(true);
    try {
      const res = await this.purchasesService.list({
        supplierId: this.supplierId,
        page,
        pageSize: 10,
        sort: 'recent',
      });
      this.purchasesPage.set(res);
    } catch {
      this.purchasesPage.set(null);
    } finally {
      this.purchasesLoading.set(false);
    }
  }

  purchaseStatusTone(status: PurchaseStatus): 'primary' | 'neutral' | 'error' {
    if (status === 'CONFIRMED') return 'primary';
    if (status === 'CANCELLED') return 'error';
    return 'neutral';
  }

  receptionTone(
    status: PurchaseReceptionStatus,
  ): 'primary' | 'neutral' | 'success' | 'warning' {
    if (status === 'RECEIVED') return 'success';
    if (status === 'PARTIAL') return 'primary';
    if (status === 'PENDING') return 'warning';
    return 'neutral';
  }

  paymentTone(status: PurchasePaymentStatus): 'neutral' | 'success' | 'warning' {
    if (status === 'PAID') return 'success';
    if (status === 'PARTIAL') return 'warning';
    return 'neutral';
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
    if (!this.supplierId) {
      this.error.set('Identificador de proveedor no válido.');
      return;
    }
    this.loading.set(true);
    this.error.set('');
    try {
      const detail = await this.service.find(this.supplierId);
      this.supplier.set(detail);
    } catch (error) {
      this.error.set(this.messageOf(error));
    } finally {
      this.loading.set(false);
    }
  }

  onSupplierEdited(saved: Supplier) {
    this.editSupplierOpen.set(false);
    this.notify(`Datos de "${saved.name}" actualizados.`);
    void this.load();
  }

  openContactForm(item?: SupplierContact) {
    this.contactError.set('');
    this.contactForm.reset({
      name: item?.name ?? '',
      roleOrDepartment: item?.roleOrDepartment ?? '',
      whatsapp: item?.whatsapp ?? '',
      phone: item?.phone ?? '',
      email: item?.email ?? '',
      notes: item?.notes ?? '',
      isPrimary: item?.isPrimary ?? false,
    });
    this.contactEditor.set({ kind: 'form', item });
  }

  contactActions(item: SupplierContact): CxMenuAction[] {
    if (!this.canManage()) return [];
    const list: CxMenuAction[] = [{ id: 'edit', label: 'Editar contacto' }];
    if (item.isActive) {
      list.push({
        id: 'primary',
        label: item.isPrimary ? 'Quitar como principal' : 'Marcar como principal',
      });
    }
    list.push({
      id: 'status',
      label: item.isActive ? 'Desactivar' : 'Activar',
      destructive: item.isActive,
    });
    return list;
  }

  async selectContactAction(actionId: string, item: SupplierContact) {
    if (actionId === 'edit') {
      this.openContactForm(item);
      return;
    }
    if (actionId === 'primary') {
      await this.togglePrimary(item);
      return;
    }
    if (actionId === 'status') {
      this.contactError.set('');
      this.contactEditor.set({ kind: 'status', item });
    }
  }

  async togglePrimary(item: SupplierContact) {
    if (this.saving()) return;
    this.saving.set(true);
    try {
      await this.service.saveContact(this.supplierId, item.id, {
        name: item.name,
        isPrimary: !item.isPrimary,
      });
      this.notify(
        item.isPrimary
          ? `"${item.name}" dejó de ser contacto principal.`
          : `"${item.name}" marcado como contacto principal.`,
      );
      await this.load();
    } catch (error) {
      this.notify(this.messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  async submitContact() {
    const state = this.contactEditor();
    if (!state || state.kind !== 'form' || this.saving()) return;
    this.contactForm.markAllAsTouched();
    if (this.contactForm.invalid) return;

    const raw = this.contactForm.getRawValue();
    const name = raw.name.trim();
    if (!name) {
      this.contactForm.controls.name.setErrors({ required: true });
      return;
    }

    this.saving.set(true);
    this.contactError.set('');
    try {
      await this.service.saveContact(this.supplierId, state.item?.id, {
        name,
        roleOrDepartment: raw.roleOrDepartment.trim() || null,
        phone: raw.phone.trim() || null,
        whatsapp: raw.whatsapp.trim() || null,
        email: raw.email.trim() || null,
        notes: raw.notes.trim() || null,
        isPrimary: raw.isPrimary,
      });
      this.contactEditor.set(null);
      this.notify(
        state.item ? 'Contacto actualizado.' : 'Contacto agregado al proveedor.',
      );
      await this.load();
    } catch (error) {
      this.contactError.set(this.messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  async confirmContactStatus() {
    const state = this.contactEditor();
    if (!state || state.kind !== 'status' || this.saving()) return;
    this.saving.set(true);
    this.contactError.set('');
    try {
      await this.service.setContactStatus(
        this.supplierId,
        state.item.id,
        !state.item.isActive,
      );
      this.contactEditor.set(null);
      this.notify(
        state.item.isActive ? 'Contacto desactivado.' : 'Contacto activado.',
      );
      await this.load();
    } catch (error) {
      this.contactError.set(this.messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  contactChannels(ct: SupplierContact): string {
    return (
      [
        ct.whatsapp ? `WhatsApp: ${ct.whatsapp}` : '',
        ct.phone ? `Tel: ${ct.phone}` : '',
        ct.email ?? '',
      ]
        .filter(Boolean)
        .join(' · ') || 'Sin canales de contacto adicionales'
    );
  }

  private notify(message: string) {
    this.feedback.set(message);
    clearTimeout(this.feedbackTimer);
    this.feedbackTimer = setTimeout(() => this.feedback.set(''), 4000);
  }

  private messageOf(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      const msg = error.error?.message;
      if (Array.isArray(msg) && msg.length) return String(msg[0]);
      if (typeof msg === 'string' && msg) return msg;
      if (error.status === 404) {
        return 'No se encontró el proveedor en la empresa activa.';
      }
    }
    return 'Ocurrió un error al consultar la ficha del proveedor.';
  }
}
