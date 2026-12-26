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
  CxSelect,
  CxStatCard,
  CxTable,
} from '@creatix/components';
import {
  Client,
  ClientAddress,
  ClientAddressType,
  ClientContact,
  ClientDetail,
  ClientsService,
  clientsRoute,
} from '../../core/services/clients.service';
import {
  OrderPaymentStatus,
  OrderStatus,
  OrderSummary,
  OrdersService,
  ordersRoute,
} from '../../core/services/orders.service';
import { TenantUsersService } from '../../core/services/tenant-users.service';
import { homeBreadcrumb } from '../../shared/home-breadcrumb';
import { ClientFormDrawerComponent } from './client-form-drawer.component';
import { CommercialNavComponent } from './commercial-nav.component';

type DetailTab = 'info' | 'addresses' | 'orders' | 'payments';
type SubEditor =
  | { kind: 'address'; item?: ClientAddress }
  | { kind: 'contact'; item?: ClientContact }
  | { kind: 'address-status'; item: ClientAddress }
  | { kind: 'contact-status'; item: ClientContact };

@Component({
  selector: 'app-client-detail',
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
    CxPagination,
    CxSelect,
    CxTable,
    CommercialNavComponent,
    ClientFormDrawerComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './client-detail.component.html',
  styleUrl: './client-detail.component.scss',
})
export class ClientDetailComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly service = inject(ClientsService);
  private readonly ordersService = inject(OrdersService);
  private readonly users = inject(TenantUsersService);
  private readonly fb = inject(FormBuilder);

  readonly ordersPath = ordersRoute;
  readonly client = signal<ClientDetail | null>(null);
  readonly clientOrders = signal<OrderSummary[]>([]);
  readonly clientOrdersPage = signal(1);
  readonly clientOrdersTotalPages = signal(1);
  readonly clientOrdersTotal = signal(0);
  readonly ordersLoading = signal(false);

  readonly clientOrdersSummary = computed(() => {
    const total = this.clientOrdersTotal();
    if (!total) return 'Sin pedidos';
    const page = this.clientOrdersPage();
    const start = (page - 1) * 10 + 1;
    const end = Math.min(page * 10, total);
    return `Mostrando ${start}–${end} de ${total} pedidos`;
  });
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly canManage = signal(false);
  readonly error = signal('');
  readonly activeTab = signal<DetailTab>('info');
  readonly editClientOpen = signal(false);
  readonly subEditor = signal<SubEditor | null>(null);
  readonly subFormError = signal('');
  readonly feedback = signal('');

  private clientId = '';
  private feedbackTimer?: ReturnType<typeof setTimeout>;

  readonly breadcrumbs = computed(() => [
    homeBreadcrumb,
    { label: 'Clientes', route: clientsRoute },
    { label: this.client()?.fullName ?? 'Ficha del cliente' },
  ]);

  readonly activeAddressesCount = computed(
    () => this.client()?.addresses.filter((a) => a.isActive).length ?? 0,
  );
  readonly activeContactsCount = computed(
    () => this.client()?.contacts.filter((c) => c.isActive).length ?? 0,
  );

  readonly courierAgencies = [
    'MRW',
    'Zoom',
    'Tealca',
    'Domesa',
    'Liberty Express',
  ] as const;

  readonly addressForm = this.fb.nonNullable.group({
    addressType: ['STANDARD' as ClientAddressType, Validators.required],
    courierAgency: ['', Validators.maxLength(80)],
    agencyBranch: ['', Validators.maxLength(120)],
    label: ['', [Validators.required, Validators.maxLength(80)]],
    addressLine: ['', [Validators.required, Validators.maxLength(500)]],
    reference: ['', Validators.maxLength(255)],
    city: ['', Validators.maxLength(100)],
    state: ['', Validators.maxLength(100)],
    deliveryNotes: ['', Validators.maxLength(1000)],
    isPrimary: [false],
  });

  readonly contactForm = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(150)]],
    roleOrRelation: ['', Validators.maxLength(80)],
    whatsapp: ['', Validators.maxLength(40)],
    phone: ['', Validators.maxLength(40)],
    email: ['', [Validators.email, Validators.maxLength(160)]],
    notes: ['', Validators.maxLength(1000)],
    isPrimary: [false],
  });

  readonly subDrawerTitle = computed(() => {
    const state = this.subEditor();
    if (!state) return '';
    if (state.kind === 'address') {
      return state.item ? 'Editar dirección' : 'Nueva dirección';
    }
    if (state.kind === 'contact') {
      return state.item ? 'Editar contacto' : 'Nuevo contacto';
    }
    if (state.kind === 'address-status') {
      return state.item.isActive ? 'Desactivar dirección' : 'Activar dirección';
    }
    return state.item.isActive ? 'Desactivar contacto' : 'Activar contacto';
  });

  ngOnInit() {
    this.clientId = this.route.snapshot.paramMap.get('id') ?? '';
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
    if (!this.clientId) {
      this.error.set('Identificador de cliente no válido.');
      return;
    }
    this.loading.set(true);
    this.error.set('');
    try {
      const detail = await this.service.find(this.clientId);
      this.client.set(detail);
      void this.loadClientOrders();
    } catch (error) {
      this.error.set(this.messageOf(error));
    } finally {
      this.loading.set(false);
    }
  }

  async loadClientOrders(page = 1) {
    if (!this.clientId) return;
    this.ordersLoading.set(true);
    try {
      const res = await this.ordersService.list({
        page,
        pageSize: 10,
        search: '',
        scope: 'all',
        ownerUserId: '',
        status: '',
        campaignId: '',
        clientId: this.clientId,
        sort: 'recent',
      });
      this.clientOrders.set(res.items);
      this.clientOrdersPage.set(res.page);
      this.clientOrdersTotalPages.set(res.totalPages);
      this.clientOrdersTotal.set(res.total);
    } catch {
      this.clientOrders.set([]);
      this.clientOrdersPage.set(1);
      this.clientOrdersTotalPages.set(1);
      this.clientOrdersTotal.set(0);
    } finally {
      this.ordersLoading.set(false);
    }
  }

  orderStatusLabel(status: OrderStatus): string {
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

  orderStatusTone(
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

  paymentStatusLabel(status: OrderPaymentStatus): string {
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

  formatMoney(raw: string): string {
    const n = Number(raw) || 0;
    return n.toLocaleString('es-VE', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  onClientEdited(saved: Client) {
    this.editClientOpen.set(false);
    this.notify(`Datos de "${saved.fullName}" actualizados.`);
    void this.load();
  }

  // ===== Direcciones =====

  openAddressForm(item?: ClientAddress) {
    this.subFormError.set('');
    this.addressForm.reset({
      addressType: item?.addressType ?? 'STANDARD',
      courierAgency: item?.courierAgency ?? '',
      agencyBranch: item?.agencyBranch ?? '',
      label: item?.label ?? '',
      addressLine: item?.addressLine ?? '',
      reference: item?.reference ?? '',
      city: item?.city ?? '',
      state: item?.state ?? '',
      deliveryNotes: item?.deliveryNotes ?? '',
      isPrimary: item?.isPrimary ?? false,
    });
    this.subEditor.set({ kind: 'address', item });
  }

  addressActions(item: ClientAddress): CxMenuAction[] {
    if (!this.canManage()) return [];
    const list: CxMenuAction[] = [{ id: 'edit', label: 'Editar dirección' }];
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

  async selectAddressAction(actionId: string, item: ClientAddress) {
    if (actionId === 'edit') {
      this.openAddressForm(item);
      return;
    }
    if (actionId === 'primary') {
      await this.toggleAddressPrimary(item);
      return;
    }
    if (actionId === 'status') {
      this.subFormError.set('');
      this.subEditor.set({ kind: 'address-status', item });
    }
  }

  async toggleAddressPrimary(item: ClientAddress) {
    if (this.saving()) return;
    this.saving.set(true);
    try {
      await this.service.saveAddress(this.clientId, item.id, {
        addressType: item.addressType,
        courierAgency: item.courierAgency,
        agencyBranch: item.agencyBranch,
        label: item.label,
        addressLine: item.addressLine,
        reference: item.reference,
        city: item.city,
        state: item.state,
        deliveryNotes: item.deliveryNotes,
        isPrimary: !item.isPrimary,
      });
      this.notify(
        !item.isPrimary
          ? `Dirección "${item.label}" marcada como principal.`
          : `Dirección "${item.label}" ya no es principal.`,
      );
      await this.load();
    } catch (error) {
      this.notify(this.messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  async submitAddress() {
    const state = this.subEditor();
    if (!state || state.kind !== 'address' || this.saving()) return;
    this.addressForm.markAllAsTouched();
    if (this.addressForm.invalid) return;

    const raw = this.addressForm.getRawValue();
    if (raw.addressType === 'AGENCY' && !raw.courierAgency.trim()) {
      this.subFormError.set(
        'Indica el nombre de la agencia de envíos (ej. MRW, Zoom, Tealca).',
      );
      return;
    }
    this.saving.set(true);
    this.subFormError.set('');
    try {
      await this.service.saveAddress(this.clientId, state.item?.id, {
        addressType: raw.addressType,
        courierAgency:
          raw.addressType === 'AGENCY' ? raw.courierAgency.trim() : null,
        agencyBranch:
          raw.addressType === 'AGENCY' ? raw.agencyBranch.trim() || null : null,
        label: raw.label.trim(),
        addressLine: raw.addressLine.trim(),
        reference: raw.reference.trim() || null,
        city: raw.city.trim() || null,
        state: raw.state.trim() || null,
        deliveryNotes: raw.deliveryNotes.trim() || null,
        isPrimary: raw.isPrimary,
      });
      this.subEditor.set(null);
      this.notify(
        state.item ? 'Dirección actualizada.' : 'Dirección agregada al cliente.',
      );
      await this.load();
    } catch (error) {
      this.subFormError.set(this.messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  // ===== Contactos =====

  openContactForm(item?: ClientContact) {
    this.subFormError.set('');
    this.contactForm.reset({
      name: item?.name ?? '',
      roleOrRelation: item?.roleOrRelation ?? '',
      whatsapp: item?.whatsapp ?? '',
      phone: item?.phone ?? '',
      email: item?.email ?? '',
      notes: item?.notes ?? '',
      isPrimary: item?.isPrimary ?? false,
    });
    this.subEditor.set({ kind: 'contact', item });
  }

  contactActions(item: ClientContact): CxMenuAction[] {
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

  async selectContactAction(actionId: string, item: ClientContact) {
    if (actionId === 'edit') {
      this.openContactForm(item);
      return;
    }
    if (actionId === 'primary') {
      await this.toggleContactPrimary(item);
      return;
    }
    if (actionId === 'status') {
      this.subFormError.set('');
      this.subEditor.set({ kind: 'contact-status', item });
    }
  }

  async toggleContactPrimary(item: ClientContact) {
    if (this.saving()) return;
    this.saving.set(true);
    try {
      await this.service.saveContact(this.clientId, item.id, {
        name: item.name,
        roleOrRelation: item.roleOrRelation,
        phone: item.phone,
        whatsapp: item.whatsapp,
        email: item.email,
        notes: item.notes,
        isPrimary: !item.isPrimary,
      });
      this.notify(
        !item.isPrimary
          ? `Contacto "${item.name}" marcado como principal.`
          : `Contacto "${item.name}" ya no es principal.`,
      );
      await this.load();
    } catch (error) {
      this.notify(this.messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  async submitContact() {
    const state = this.subEditor();
    if (!state || state.kind !== 'contact' || this.saving()) return;
    this.contactForm.markAllAsTouched();
    if (this.contactForm.invalid) return;

    const raw = this.contactForm.getRawValue();
    this.saving.set(true);
    this.subFormError.set('');
    try {
      await this.service.saveContact(this.clientId, state.item?.id, {
        name: raw.name.trim(),
        roleOrRelation: raw.roleOrRelation.trim() || null,
        phone: raw.phone.trim() || null,
        whatsapp: raw.whatsapp.trim() || null,
        email: raw.email.trim() || null,
        notes: raw.notes.trim() || null,
        isPrimary: raw.isPrimary,
      });
      this.subEditor.set(null);
      this.notify(
        state.item ? 'Contacto actualizado.' : 'Contacto agregado al cliente.',
      );
      await this.load();
    } catch (error) {
      this.subFormError.set(this.messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  async confirmSubStatus() {
    const state = this.subEditor();
    if (!state || this.saving()) return;
    this.saving.set(true);
    this.subFormError.set('');
    try {
      if (state.kind === 'address-status') {
        await this.service.setAddressStatus(
          this.clientId,
          state.item.id,
          !state.item.isActive,
        );
        this.notify(
          state.item.isActive ? 'Dirección desactivada.' : 'Dirección activada.',
        );
      } else if (state.kind === 'contact-status') {
        await this.service.setContactStatus(
          this.clientId,
          state.item.id,
          !state.item.isActive,
        );
        this.notify(
          state.item.isActive ? 'Contacto desactivado.' : 'Contacto activado.',
        );
      }
      this.subEditor.set(null);
      await this.load();
    } catch (error) {
      this.subFormError.set(this.messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  addressMeta(addr: ClientAddress): string {
    return [addr.reference, addr.city, addr.state].filter(Boolean).join(' · ');
  }

  contactMeta(ct: ClientContact): string {
    const parts = [
      ct.whatsapp ? `WhatsApp: ${ct.whatsapp}` : '',
      ct.phone ? `Tel: ${ct.phone}` : '',
      ct.email ?? '',
    ].filter(Boolean);
    return parts.join(' · ') || 'Sin datos de contacto adicionales';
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
        return 'No se encontró el cliente en la empresa activa.';
      }
    }
    return 'Ocurrió un error al consultar la ficha del cliente.';
  }
}
