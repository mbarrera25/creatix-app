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
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  CxAvatar,
  CxBadge,
  CxBreadcrumb,
  CxButton,
  CxCard,
  CxDrawer,
  CxEmptyState,
  CxInput,
  CxSelect,
} from '@creatix/components';
import {
  Client,
  ClientAddress,
  ClientContact,
  ClientsService,
} from '../../core/services/clients.service';
import {
  CourierAgencyItem,
  OrderCatalogVariantOption,
  OrderDetail,
  OrderFormOptions,
  OrderLineCustomization,
  OrderProductionStatus,
  OrdersService,
  ordersRoute,
} from '../../core/services/orders.service';
import { deliveryMethodsRoute } from '../../core/services/delivery-methods.service';
import { salesChannelsRoute } from '../../core/services/sales-channels.service';
import { homeBreadcrumb } from '../../shared/home-breadcrumb';
import { ClientFormDrawerComponent } from './client-form-drawer.component';
import { OrderCustomizationDrawerComponent } from './order-customization-drawer.component';
import { OrderOperationsPanelComponent } from './order-operations-panel.component';

interface EditableLine {
  localId: string;
  id: string | null;
  productId: string;
  variantId: string;
  productCode: string;
  productName: string;
  variantLabel: string;
  sku: string | null;
  isCustomizable: boolean;
  requiresCustomization: boolean;
  inventoryControl: string;
  availableQuantity: string | null;
  stockStatus: 'IN_STOCK' | 'OUT_OF_STOCK' | 'NOT_APPLICABLE';
  quantity: string;
  unitPrice: string;
  lineDiscountAmount: string;
  notes: string;
  customizations: OrderLineCustomization[];
}

@Component({
  selector: 'app-order-editor',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    CxBreadcrumb,
    CxCard,
    CxButton,
    CxBadge,
    CxAvatar,
    CxInput,
    CxSelect,
    CxEmptyState,
    CxDrawer,
    ClientFormDrawerComponent,
    OrderCustomizationDrawerComponent,
    OrderOperationsPanelComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './order-editor.component.html',
  styleUrl: './order-editor.component.scss',
})
export class OrderEditorComponent implements OnInit, OnDestroy {
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly ordersService = inject(OrdersService);
  private readonly clientsService = inject(ClientsService);

  readonly ordersPath = ordersRoute;
  readonly salesChannelsPath = salesChannelsRoute;
  readonly deliveryMethodsPath = deliveryMethodsRoute;
  readonly options = signal<OrderFormOptions | null>(null);
  readonly existingOrder = signal<OrderDetail | null>(null);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly activeTab = signal<'details' | 'payments' | 'deliveries' | 'history'>('details');
  readonly error = signal('');
  readonly formError = signal('');
  readonly feedback = signal('');

  readonly clientSearch = signal('');
  readonly clientResults = signal<Client[]>([]);
  readonly selectedClient = signal<Client | null>(null);
  readonly clientAddresses = signal<ClientAddress[]>([]);
  readonly clientContacts = signal<ClientContact[]>([]);
  readonly quickClientOpen = signal(false);

  // Envío por agencia (MRW / ZOOM)
  readonly selectedDeliveryMethodIdSig = signal('');
  readonly agencyCatalog = signal<CourierAgencyItem[]>([]);
  readonly loadingAgencies = signal(false);
  readonly agencyCity = signal('');
  readonly citySearch = signal('');
  readonly cityDropdownOpen = signal(false);
  readonly agencySearch = signal('');
  readonly agencyDropdownOpen = signal(false);
  readonly selectedAgencyId = signal('');
  readonly manualAgencyMode = signal(false);
  readonly manualAgencyCode = signal('');
  readonly manualAgencyBranch = signal('');
  readonly manualAgencyCity = signal('');
  readonly manualAgencyState = signal('');
  readonly manualAgencyAddress = signal('');
  readonly recipientName = signal('');
  readonly recipientDocument = signal('');
  readonly recipientPhone = signal('');
  readonly labelDownloading = signal(false);
  private loadedCourierCode = '';
  private deliveryMethodSub?: { unsubscribe(): void };

  readonly catalogSearch = signal('');
  readonly catalogResults = signal<OrderCatalogVariantOption[]>([]);
  readonly loadingCatalog = signal(false);
  readonly lines = signal<EditableLine[]>([]);

  readonly orderDiscountAmount = signal('0.00');
  readonly appliedRateValue = signal<string | null>(null);
  readonly appliedRateDate = signal<string | null>(null);
  readonly appliedRateSource = signal<string | null>(null);
  readonly manualRateOverride = signal('');
  readonly selectedCurrencyIdSig = signal('');

  readonly customizationLine = signal<EditableLine | null>(null);

  readonly reassignOpen = signal(false);
  readonly reassignOwnerId = signal('');
  readonly reassignReason = signal('');
  readonly reassignError = signal('');

  readonly cancelOpen = signal(false);
  readonly cancelReasonId = signal('');
  readonly cancelObservations = signal('');
  readonly cancelError = signal('');

  private orderId: string | null = null;
  private clientTimer?: ReturnType<typeof setTimeout>;
  private catalogTimer?: ReturnType<typeof setTimeout>;
  private feedbackTimer?: ReturnType<typeof setTimeout>;
  private lineSeq = 0;

  readonly form = this.fb.nonNullable.group({
    branchId: ['', Validators.required],
    campaignId: [''],
    salesChannelId: [''],
    deliveryMethodId: [''],
    currencyId: ['', Validators.required],
    orderDate: [new Date().toISOString().slice(0, 10), Validators.required],
    estimatedDeliveryDate: [''],
    deliveryAddressId: [''],
    deliveryContactId: [''],
    ownerUserId: [''],
    notes: ['', Validators.maxLength(1500)],
  });

  readonly breadcrumbs = computed(() => [
    homeBreadcrumb,
    { label: 'Pedidos', route: ordersRoute },
    {
      label: this.existingOrder()
        ? `Pedido ${this.existingOrder()!.orderNumber}`
        : 'Nuevo pedido',
    },
  ]);

  readonly canManage = computed(
    () => this.options()?.permissions.includes('ORDERS_MANAGE') ?? false,
  );
  readonly canReassign = computed(
    () => this.options()?.permissions.includes('ORDERS_REASSIGN') ?? false,
  );
  readonly canManageProduction = computed(
    () => this.options()?.permissions.includes('ORDERS_PRODUCTION_MANAGE') ?? false,
  );
  readonly canCancel = computed(
    () => this.options()?.permissions.includes('ORDERS_CANCEL') ?? false,
  );
  readonly selectedCancelReason = computed(() =>
    this.options()?.cancellationReasons.find((r) => r.id === this.cancelReasonId()) ?? null,
  );

  readonly isReadOnly = computed(() => {
    const order = this.existingOrder();
    if (!this.canManage()) return true;
    return order?.status === 'CANCELLED' || order?.status === 'DELIVERED';
  });

  readonly selectedCurrencyCode = computed(() => {
    const id = this.selectedCurrencyIdSig() || this.form.controls.currencyId.value;
    return (
      this.options()?.currencies.find((c) => c.id === id)?.code ??
      this.existingOrder()?.currencyCode ??
      '—'
    );
  });

  readonly selectedCurrencyOption = computed(() => {
    const id = this.selectedCurrencyIdSig() || this.form.controls.currencyId.value;
    return this.options()?.currencies.find((c) => c.id === id) ?? null;
  });

  readonly selectedDeliveryMethod = computed(() => {
    const id =
      this.selectedDeliveryMethodIdSig() ||
      this.form.controls.deliveryMethodId.value;
    return this.options()?.deliveryMethods.find((d) => d.id === id) ?? null;
  });

  readonly detectedCourierCode = computed<string | null>(() => {
    const dm = this.selectedDeliveryMethod();
    if (!dm) return null;
    const hay = `${dm.name} ${dm.code}`.toUpperCase();
    if (hay.includes('MRW')) return 'MRW';
    if (hay.includes('ZOOM')) return 'ZOOM';
    if (
      hay.includes('TEALCA') ||
      hay.includes('DOMESA') ||
      hay.includes('LIBERTY') ||
      hay.includes('AGENCIA') ||
      hay.includes('ENCOMIENDA') ||
      hay.includes('COURIER')
    ) {
      return 'ALL';
    }
    return null;
  });

  readonly isCourierAgencyMethod = computed(
    () => this.detectedCourierCode() !== null,
  );

  readonly agencyCityOptions = computed(() => {
    const counts = new Map<string, number>();
    for (const a of this.agencyCatalog()) {
      counts.set(a.city, (counts.get(a.city) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([city, count]) => ({ city, count }))
      .sort((a, b) => a.city.localeCompare(b.city, 'es'));
  });

  readonly filteredAgencyCities = computed(() => {
    const q = this.normalizeSearchText(this.citySearch());
    const list = this.agencyCityOptions();
    if (!q || q === this.normalizeSearchText(this.agencyCity())) {
      return list;
    }
    return list.filter((item) => this.normalizeSearchText(item.city).includes(q));
  });

  readonly filteredAgencies = computed(() => {
    const city = this.agencyCity();
    const rawSearch = this.agencySearch().trim();
    const selected = this.selectedAgency();
    const selectedDisplay = selected ? `${selected.code} · ${selected.name}` : '';
    const q =
      rawSearch && rawSearch !== selectedDisplay
        ? this.normalizeSearchText(rawSearch)
        : '';
    return this.agencyCatalog().filter((a) => {
      if (city && a.city !== city) return false;
      if (q) {
        const hay = this.normalizeSearchText(
          `${a.code} ${a.name} ${a.city} ${a.state} ${a.address}`,
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  });

  readonly selectedAgency = computed(() => {
    const id = this.selectedAgencyId();
    if (!id) return null;
    return this.agencyCatalog().find((a) => a.id === id) ?? null;
  });

  readonly selectedOwnerOption = computed(() => {
    const id =
      this.form.controls.ownerUserId.value || this.options()?.currentUserId;
    return this.options()?.owners.find((o) => o.id === id) ?? null;
  });

  readonly totalUnits = computed(() =>
    this.lines().reduce((acc, line) => acc + (Number(line.quantity) || 0), 0),
  );

  readonly grossSubtotalNumeric = computed(() =>
    this.lines().reduce((acc, line) => {
      const qty = Number(line.quantity) || 0;
      const price = Number(line.unitPrice) || 0;
      return acc + Math.round(qty * price * 100) / 100;
    }, 0),
  );

  readonly lineDiscountsNumeric = computed(() =>
    this.lines().reduce(
      (acc, line) => acc + Math.max(0, Number(line.lineDiscountAmount) || 0),
      0,
    ),
  );

  readonly netAfterLinesNumeric = computed(() =>
    Math.max(0, this.grossSubtotalNumeric() - this.lineDiscountsNumeric()),
  );

  readonly orderDiscountNumeric = computed(() =>
    Math.max(0, Number(this.orderDiscountAmount()) || 0),
  );

  readonly orderDiscountExceedsSubtotal = computed(
    () => this.orderDiscountNumeric() > this.netAfterLinesNumeric() + 0.0001,
  );

  readonly totalDiscountsNumeric = computed(
    () => this.lineDiscountsNumeric() + this.orderDiscountNumeric(),
  );

  readonly totalNumeric = computed(() =>
    Math.max(0, this.grossSubtotalNumeric() - this.totalDiscountsNumeric()),
  );

  readonly effectiveRateNumeric = computed(() => {
    const manual = Number(this.manualRateOverride());
    if (manual > 0) return manual;
    const snap = Number(this.appliedRateValue());
    return snap > 0 ? snap : null;
  });

  readonly baseTotalNumeric = computed(() => {
    const rate = this.effectiveRateNumeric();
    if (!rate) return null;
    return Math.round(this.totalNumeric() * rate * 100) / 100;
  });

  ngOnInit() {
    this.orderId = this.route.snapshot.paramMap.get('id');
    this.deliveryMethodSub =
      this.form.controls.deliveryMethodId.valueChanges.subscribe(() => {
        this.onDeliveryMethodChanged();
      });
    void this.initPage();
  }

  ngOnDestroy() {
    clearTimeout(this.clientTimer);
    clearTimeout(this.catalogTimer);
    clearTimeout(this.feedbackTimer);
    this.deliveryMethodSub?.unsubscribe();
  }

  async initPage() {
    this.loading.set(true);
    this.error.set('');
    try {
      const opts = await this.ordersService.getFormOptions();
      this.options.set(opts);

      if (this.orderId) {
        const order = await this.ordersService.find(this.orderId);
        this.existingOrder.set(order);
        await this.hydrateExistingOrder(order);
      } else {
        const initialCurrencyId =
          opts.defaultCurrencyId ?? opts.currencies[0]?.id ?? '';
        const initialDeliveryId = opts.deliveryMethods[0]?.id ?? '';
        this.form.patchValue({
          branchId: opts.branches[0]?.id ?? '',
          salesChannelId: opts.salesChannels[0]?.id ?? '',
          deliveryMethodId: initialDeliveryId,
          currencyId: initialCurrencyId,
          ownerUserId: opts.currentUserId,
        });
        this.selectedDeliveryMethodIdSig.set(initialDeliveryId);
        void this.ensureAgenciesLoaded();
        this.selectedCurrencyIdSig.set(initialCurrencyId);
        this.applyDefaultCurrencyRate(opts, initialCurrencyId);
        const preClientId = this.route.snapshot.queryParamMap.get('clientId');
        if (preClientId) {
          try {
            const client = await this.clientsService.find(preClientId);
            await this.selectClient(client);
          } catch {
            // Ignore invalid query param
          }
        }
      }

      await this.loadCatalogVariants('');
    } catch (error) {
      this.error.set(this.messageOf(error));
    } finally {
      this.loading.set(false);
    }
  }

  private async hydrateExistingOrder(order: OrderDetail) {
    this.form.patchValue({
      branchId: order.branchId,
      campaignId: order.campaignId ?? '',
      salesChannelId: order.salesChannelId ?? '',
      deliveryMethodId: order.deliveryMethodId ?? '',
      currencyId: order.currencyId,
      orderDate: order.orderDate,
      estimatedDeliveryDate: order.estimatedDeliveryDate ?? '',
      deliveryAddressId: order.deliveryAddressId ?? '',
      deliveryContactId: order.deliveryContactId ?? '',
      ownerUserId: order.owner.id,
      notes: order.notes ?? '',
    });
    this.selectedDeliveryMethodIdSig.set(order.deliveryMethodId ?? '');
    const snap = order.deliverySnapshot;
    if (snap) {
      this.recipientName.set(snap.recipientName ?? snap.contactName ?? order.clientName ?? '');
      this.recipientDocument.set(snap.recipientDocument ?? '');
      this.recipientPhone.set(
        snap.recipientPhone ?? snap.contactWhatsapp ?? snap.contactPhone ?? snap.clientWhatsapp ?? snap.clientPhone ?? '',
      );
      if (snap.agencyId) {
        this.manualAgencyMode.set(false);
        this.selectedAgencyId.set(snap.agencyId);
        this.agencyCity.set(snap.city ?? '');
        this.citySearch.set(snap.city ?? '');
        const label = [snap.agencyCode, snap.agencyBranch].filter(Boolean).join(' · ');
        this.agencySearch.set(label || snap.addressLabel || '');
      } else if (snap.addressType === 'AGENCY' && (snap.addressLine || snap.agencyBranch)) {
        this.manualAgencyMode.set(true);
        this.manualAgencyCode.set(snap.agencyCode ?? '');
        this.manualAgencyBranch.set(snap.agencyBranch ?? '');
        this.manualAgencyCity.set(snap.city ?? '');
        this.manualAgencyState.set(snap.state ?? '');
        this.manualAgencyAddress.set(snap.addressLine ?? '');
      }
    }
    void this.ensureAgenciesLoaded();

    try {
      const client = await this.clientsService.find(order.clientId);
      this.selectedClient.set(client);
      this.clientSearch.set(client.fullName);
      this.clientAddresses.set(client.addresses.filter((a) => a.isActive));
      this.clientContacts.set(client.contacts.filter((c) => c.isActive));
    } catch {
      this.selectedClient.set(null);
    }

    this.selectedCurrencyIdSig.set(order.currencyId);
    this.orderDiscountAmount.set(order.orderDiscountAmount || '0.00');
    if (order.exchangeRateValue) {
      this.appliedRateValue.set(order.exchangeRateValue);
      this.appliedRateDate.set(order.exchangeRateDate);
      this.appliedRateSource.set(order.exchangeRateSource);
    } else {
      const opts = this.options();
      if (opts) this.applyDefaultCurrencyRate(opts, order.currencyId);
      void this.ordersService
        .resolveRate(order.currencyId, order.orderDate)
        .then((resolved) => {
          if (resolved.exchangeRateValue) {
            this.appliedRateValue.set(resolved.exchangeRateValue);
            this.appliedRateDate.set(resolved.exchangeRateDate);
            this.appliedRateSource.set(resolved.exchangeRateSource);
          }
        })
        .catch(() => undefined);
    }
    this.manualRateOverride.set(
      order.exchangeRateSource === 'MANUAL_OVERRIDE' && order.exchangeRateValue
        ? order.exchangeRateValue
        : '',
    );

    this.lines.set(
      order.lines.map((l) => ({
        localId: `l-${++this.lineSeq}`,
        id: l.id,
        productId: l.productId,
        variantId: l.variantId,
        productCode: l.productCodeSnapshot,
        productName: l.productNameSnapshot,
        variantLabel: l.variantLabelSnapshot,
        sku: l.skuSnapshot,
        isCustomizable: l.isCustomizable,
        requiresCustomization: l.requiresCustomization,
        inventoryControl: l.inventoryControlSnapshot,
        availableQuantity: l.availableQuantity,
        stockStatus: l.stockStatus,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        lineDiscountAmount: l.lineDiscountAmount || '0.00',
        notes: l.notes ?? '',
        customizations: l.customizations ?? [],
      })),
    );
  }

  // ===== Cliente =====

  onClientSearch(value: string) {
    this.clientSearch.set(value);
    clearTimeout(this.clientTimer);
    if (!value.trim()) {
      this.clientResults.set([]);
      return;
    }
    this.clientTimer = setTimeout(async () => {
      try {
        const page = await this.clientsService.list({
          page: 1,
          pageSize: 10,
          search: value.trim(),
          status: 'active',
          sort: 'name',
        });
        this.clientResults.set(page.items);
      } catch {
        this.clientResults.set([]);
      }
    }, 220);
  }

  async selectClient(client: Client) {
    this.selectedClient.set(client);
    this.clientSearch.set(client.fullName);
    this.clientResults.set([]);
    if (!this.recipientName().trim()) {
      this.recipientName.set(client.fullName);
    }
    if (!this.recipientDocument().trim() && client.documentDisplay) {
      this.recipientDocument.set(client.documentDisplay);
    }
    if (!this.recipientPhone().trim()) {
      this.recipientPhone.set(client.whatsapp || client.phone || '');
    }
    try {
      const opts = await this.clientsService.getDeliveryOptions(client.id);
      this.clientAddresses.set(opts.addresses);
      this.clientContacts.set(opts.contacts);
      this.form.patchValue({
        deliveryAddressId: opts.defaultSnapshot.addressId ?? '',
        deliveryContactId: opts.defaultSnapshot.contactId ?? '',
      });
    } catch {
      this.clientAddresses.set([]);
      this.clientContacts.set([]);
    }
  }

  clearClient() {
    this.selectedClient.set(null);
    this.clientSearch.set('');
    this.clientAddresses.set([]);
    this.clientContacts.set([]);
    this.recipientName.set('');
    this.recipientDocument.set('');
    this.recipientPhone.set('');
    this.form.patchValue({ deliveryAddressId: '', deliveryContactId: '' });
  }

  onDeliveryMethodChanged() {
    const id = this.form.controls.deliveryMethodId.value;
    this.selectedDeliveryMethodIdSig.set(id);
    if (this.isCourierAgencyMethod()) {
      const c = this.selectedClient();
      if (c) {
        if (!this.recipientName().trim()) this.recipientName.set(c.fullName);
        if (!this.recipientDocument().trim() && c.documentDisplay) {
          this.recipientDocument.set(c.documentDisplay);
        }
        if (!this.recipientPhone().trim()) {
          this.recipientPhone.set(c.whatsapp || c.phone || '');
        }
      }
      void this.ensureAgenciesLoaded();
    }
  }

  async ensureAgenciesLoaded() {
    const code = this.detectedCourierCode();
    if (!code) return;
    if (this.loadedCourierCode === code && this.agencyCatalog().length > 0) {
      this.syncAgencyInputsFromSelection();
      return;
    }
    this.loadingAgencies.set(true);
    try {
      const res = await this.ordersService.listCourierAgencies(
        code === 'ALL' ? {} : { courier: code },
      );
      this.agencyCatalog.set(res.agencies);
      this.loadedCourierCode = code;
      this.syncAgencyInputsFromSelection();
    } catch {
      this.agencyCatalog.set([]);
    } finally {
      this.loadingAgencies.set(false);
    }
  }

  private normalizeSearchText(value: string): string {
    return value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  }

  private syncAgencyInputsFromSelection() {
    const current = this.selectedAgency();
    if (!current) return;
    if (!this.agencyCity()) {
      this.agencyCity.set(current.city);
      this.citySearch.set(current.city);
    }
    if (!this.agencySearch()) {
      this.agencySearch.set(`${current.code} · ${current.name}`);
    }
  }

  onCitySearchInput(value: string) {
    this.citySearch.set(value);
    this.cityDropdownOpen.set(true);
    if (!value.trim()) {
      this.agencyCity.set('');
    }
  }

  selectAgencyCity(city: string) {
    this.agencyCity.set(city);
    this.citySearch.set(city);
    this.cityDropdownOpen.set(false);
    const current = this.selectedAgency();
    if (current && city && current.city !== city) {
      this.selectedAgencyId.set('');
      this.agencySearch.set('');
    }
  }

  clearAgencyCity() {
    this.agencyCity.set('');
    this.citySearch.set('');
    this.cityDropdownOpen.set(true);
  }

  onAgencySearchInput(value: string) {
    this.agencySearch.set(value);
    this.agencyDropdownOpen.set(true);
    const current = this.selectedAgency();
    if (current && value !== `${current.code} · ${current.name}`) {
      this.selectedAgencyId.set('');
    }
  }

  selectAgencyOption(agency: CourierAgencyItem) {
    this.selectedAgencyId.set(agency.id);
    this.agencySearch.set(`${agency.code} · ${agency.name}`);
    this.agencyDropdownOpen.set(false);
    if (!this.agencyCity() || this.agencyCity() !== agency.city) {
      this.agencyCity.set(agency.city);
      this.citySearch.set(agency.city);
    }
  }

  clearSelectedAgency() {
    this.selectedAgencyId.set('');
    this.agencySearch.set('');
    this.agencyDropdownOpen.set(true);
  }

  async downloadShippingLabel() {
    if (this.labelDownloading()) return;
    let targetOrder = this.existingOrder();
    if (!this.isReadOnly()) {
      const saved = await this.saveOrder(false, true);
      if (!saved) return;
      targetOrder = saved;
    }
    if (!targetOrder) return;
    this.labelDownloading.set(true);
    try {
      const blob = await this.ordersService.downloadShippingLabelPdf(targetOrder.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `etiqueta-envio-${targetOrder.orderNumber}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.notify(`Etiqueta de envío ${targetOrder.orderNumber} generada.`);
    } catch (err) {
      this.notify(this.messageOf(err));
    } finally {
      this.labelDownloading.set(false);
    }
  }

  async onQuickClientCreated(client: Client) {
    this.quickClientOpen.set(false);
    await this.selectClient(client);
    this.notify(`Cliente "${client.fullName}" creado y seleccionado.`);
  }

  // ===== Catálogo y líneas =====

  onCatalogSearch(value: string) {
    this.catalogSearch.set(value);
    clearTimeout(this.catalogTimer);
    this.catalogTimer = setTimeout(() => {
      void this.loadCatalogVariants(value);
    }, 240);
  }

  async loadCatalogVariants(search: string) {
    this.loadingCatalog.set(true);
    try {
      const list = await this.ordersService.searchCatalogVariants(search, 25);
      this.catalogResults.set(list);
    } catch {
      this.catalogResults.set([]);
    } finally {
      this.loadingCatalog.set(false);
    }
  }

  addVariantLine(variant: OrderCatalogVariantOption) {
    this.lines.update((current) => [
      ...current,
      {
        localId: `l-${++this.lineSeq}`,
        id: null,
        productId: variant.productId,
        variantId: variant.variantId,
        productCode: variant.productCode,
        productName: variant.productName,
        variantLabel: variant.variantLabel,
        sku: variant.sku,
        isCustomizable: variant.customizable,
        requiresCustomization: variant.customizable,
        inventoryControl: variant.inventoryControl,
        availableQuantity: variant.availableQuantity,
        stockStatus: variant.stockStatus,
        quantity: '1',
        unitPrice: '0.00',
        lineDiscountAmount: '0.00',
        notes: '',
        customizations: [],
      },
    ]);
  }

  async onCurrencyOrDateChanged() {
    const currencyId = this.form.controls.currencyId.value;
    this.selectedCurrencyIdSig.set(currencyId);
    this.manualRateOverride.set('');
    const opts = this.options();
    if (!currencyId) return;
    if (opts) this.applyDefaultCurrencyRate(opts, currencyId);
    try {
      const resolved = await this.ordersService.resolveRate(
        currencyId,
        this.form.controls.orderDate.value || undefined,
      );
      this.appliedRateValue.set(resolved.exchangeRateValue);
      this.appliedRateDate.set(resolved.exchangeRateDate);
      this.appliedRateSource.set(resolved.exchangeRateSource);
    } catch {
      // Keep fallback
    }
  }

  private applyDefaultCurrencyRate(opts: OrderFormOptions, currencyId: string) {
    const found = opts.currencies.find((c) => c.id === currencyId);
    this.appliedRateValue.set(found?.latestRateToBase ?? null);
    this.appliedRateDate.set(found?.latestRateDate ?? null);
    this.appliedRateSource.set(found?.latestRateSource ?? null);
  }

  async openCustomizations(line: EditableLine) {
    if (!line.requiresCustomization) return;
    if (!this.existingOrder() || !line.id) {
      const saved = await this.saveOrder(false, true);
      if (!saved) return;
      const persisted = this.lines().find(
        (l) =>
          l.productId === line.productId &&
          l.variantId === line.variantId &&
          l.id,
      );
      if (persisted) {
        this.customizationLine.set(persisted);
      }
      return;
    }
    this.customizationLine.set(line);
  }

  onLineCustomizationsSaved(updated: OrderLineCustomization[]) {
    const target = this.customizationLine();
    if (!target) return;
    this.lines.update((list) =>
      list.map((l) =>
        l.id === target.id ? { ...l, customizations: updated } : l,
      ),
    );
    this.customizationLine.update((c) =>
      c ? { ...c, customizations: updated } : null,
    );
    this.notify('Personalizaciones actualizadas en la línea.');
  }

  attachmentsCountOf(line: EditableLine): number {
    return line.customizations.reduce(
      (acc, c) => acc + (c.attachments?.length ?? 0),
      0,
    );
  }

  updateLine(localId: string, patch: Partial<EditableLine>) {
    this.lines.update((current) =>
      current.map((line) =>
        line.localId === localId ? { ...line, ...patch } : line,
      ),
    );
  }

  removeLine(localId: string) {
    this.lines.update((current) =>
      current.filter((line) => line.localId !== localId),
    );
  }

  onOrderDiscountInput(rawValue: string) {
    const parsed = Number(rawValue);
    const maxAllowed = this.netAfterLinesNumeric();
    if (Number.isFinite(parsed) && parsed > maxAllowed) {
      this.orderDiscountAmount.set(maxAllowed.toFixed(2));
      this.formError.set(
        `El descuento general no puede superar el subtotal neto (${this.formatAmount(maxAllowed)} ${this.selectedCurrencyCode()}).`,
      );
      return;
    }
    this.formError.set('');
    this.orderDiscountAmount.set(rawValue);
  }

  onLineDiscountInput(line: EditableLine, rawValue: string) {
    const gross =
      Math.round((Number(line.quantity) || 0) * (Number(line.unitPrice) || 0) * 100) /
      100;
    const parsed = Number(rawValue);
    if (Number.isFinite(parsed) && parsed > gross) {
      this.updateLine(line.localId, { lineDiscountAmount: gross.toFixed(2) });
      this.formError.set(
        `El descuento de "${line.productName}" no puede superar su subtotal (${this.formatAmount(gross)} ${this.selectedCurrencyCode()}).`,
      );
      return;
    }
    this.formError.set('');
    this.updateLine(line.localId, { lineDiscountAmount: rawValue });
  }

  lineGross(line: EditableLine): number {
    return (
      Math.round((Number(line.quantity) || 0) * (Number(line.unitPrice) || 0) * 100) /
      100
    );
  }

  lineSubtotal(line: EditableLine): string {
    const qty = Number(line.quantity) || 0;
    const price = Number(line.unitPrice) || 0;
    const disc = Math.max(0, Number(line.lineDiscountAmount) || 0);
    const net = Math.max(0, Math.round(qty * price * 100) / 100 - disc);
    return this.formatAmount(net);
  }

  formatAmount(value: number): string {
    return value.toLocaleString('es-VE', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  formatRate(value: string | null): string {
    if (!value) return 'Sin tasa';
    const num = Number(value);
    if (!Number.isFinite(num)) return value;
    return this.formatAmount(num);
  }

  stockLabel(item: {
    stockStatus: string;
    availableQuantity: string | null;
  }): string {
    if (item.stockStatus === 'NOT_APPLICABLE') return 'Sin control de stock';
    if (item.stockStatus === 'OUT_OF_STOCK') return 'Sin stock (0)';
    return `${item.availableQuantity} disp.`;
  }

  // ===== Guardar / Confirmar =====

  async saveOrder(confirm: boolean, silent = false): Promise<OrderDetail | null> {
    if (this.saving() || this.isReadOnly()) return null;
    this.form.markAllAsTouched();
    this.formError.set('');

    const client = this.selectedClient();
    if (!client) {
      this.formError.set('Debes seleccionar o crear un cliente para el pedido.');
      return null;
    }
    if (this.form.invalid) {
      this.formError.set('Completa los campos obligatorios del pedido.');
      return null;
    }

    const raw = this.form.getRawValue();
    const lines = this.lines();
    if (this.orderDiscountExceedsSubtotal()) {
      this.formError.set(
        `El descuento general no puede superar el subtotal neto (${this.formatAmount(this.netAfterLinesNumeric())} ${this.selectedCurrencyCode()}).`,
      );
      return null;
    }
    const mustCompleteConfirmationFields =
      confirm || this.existingOrder()?.status === 'CONFIRMED';

    if (mustCompleteConfirmationFields) {
      if (!raw.salesChannelId) {
        this.formError.set(
          'Para confirmar el pedido debes seleccionar un canal de venta.',
        );
        return null;
      }
      if (!raw.deliveryMethodId) {
        this.formError.set(
          'Para confirmar el pedido debes seleccionar una modalidad de entrega.',
        );
        return null;
      }
      if (!lines.length) {
        this.formError.set(
          'Agrega al menos un producto antes de confirmar el pedido.',
        );
        return null;
      }
    }

    const lineInputs = lines.map((l) => ({
      id: l.id ?? undefined,
      productId: l.productId,
      variantId: l.variantId,
      quantity: String(l.quantity).trim(),
      unitPrice: String(l.unitPrice).trim(),
      lineDiscountAmount: String(l.lineDiscountAmount || '0.00').trim(),
      requiresCustomization: l.requiresCustomization,
      notes: l.notes.trim() || null,
    }));

    const manualRate = this.manualRateOverride().trim();
    const orderDiscount = this.orderDiscountAmount().trim() || '0.00';

    const agencyPayload = this.isCourierAgencyMethod()
      ? this.manualAgencyMode()
        ? {
            deliveryAddressId: null,
            courierAgencyId: null,
            courierAgencyName:
              this.detectedCourierCode() === 'ALL'
                ? this.selectedDeliveryMethod()?.name || 'AGENCIA'
                : this.detectedCourierCode(),
            courierAgencyCode: this.manualAgencyCode().trim() || null,
            courierAgencyBranch: this.manualAgencyBranch().trim() || null,
            courierAgencyCity: this.manualAgencyCity().trim() || null,
            courierAgencyState: this.manualAgencyState().trim() || null,
            courierAgencyAddress: this.manualAgencyAddress().trim() || null,
            recipientName: this.recipientName().trim() || null,
            recipientDocument: this.recipientDocument().trim() || null,
            recipientPhone: this.recipientPhone().trim() || null,
          }
        : {
            deliveryAddressId: null,
            courierAgencyId: this.selectedAgencyId() || null,
            recipientName: this.recipientName().trim() || null,
            recipientDocument: this.recipientDocument().trim() || null,
            recipientPhone: this.recipientPhone().trim() || null,
          }
      : {
          deliveryAddressId: raw.deliveryAddressId || null,
        };

    this.saving.set(true);
    try {
      const existing = this.existingOrder();
      let saved: OrderDetail;
      if (!existing) {
        saved = await this.ordersService.create({
          clientId: client.id,
          branchId: raw.branchId,
          campaignId: raw.campaignId || null,
          salesChannelId: raw.salesChannelId || null,
          deliveryMethodId: raw.deliveryMethodId || null,
          currencyId: raw.currencyId,
          orderDate: raw.orderDate,
          estimatedDeliveryDate: raw.estimatedDeliveryDate || null,
          deliveryContactId: raw.deliveryContactId || null,
          ...agencyPayload,
          ownerUserId: this.canReassign()
            ? raw.ownerUserId || null
            : undefined,
          notes: raw.notes.trim() || null,
          orderDiscountAmount: orderDiscount,
          exchangeRateValue: manualRate || null,
          lines: lineInputs,
          confirm,
        });
        this.existingOrder.set(saved);
        this.orderId = saved.id;
        await this.hydrateExistingOrder(saved);
        if (!silent) {
          this.notify(
            confirm
              ? `Pedido ${saved.orderNumber} confirmado.`
              : `Borrador ${saved.orderNumber} guardado.`,
          );
        }
        void this.router.navigate([ordersRoute, saved.id, 'editar'], {
          replaceUrl: true,
        });
      } else {
        saved = await this.ordersService.update(existing.id, {
          clientId: client.id,
          branchId: raw.branchId,
          campaignId: raw.campaignId || null,
          salesChannelId: raw.salesChannelId || null,
          deliveryMethodId: raw.deliveryMethodId || null,
          currencyId: raw.currencyId,
          orderDate: raw.orderDate,
          estimatedDeliveryDate: raw.estimatedDeliveryDate || null,
          deliveryContactId: raw.deliveryContactId || null,
          ...agencyPayload,
          notes: raw.notes.trim() || null,
          orderDiscountAmount: orderDiscount,
          exchangeRateValue: manualRate || undefined,
          lines: lineInputs,
        });
        if (confirm && saved.status === 'DRAFT') {
          saved = await this.ordersService.confirm(saved.id);
        }
        this.existingOrder.set(saved);
        await this.hydrateExistingOrder(saved);
        if (!silent) {
          this.notify(
            confirm
              ? `Pedido ${saved.orderNumber} confirmado.`
              : `Cambios guardados en ${saved.orderNumber}.`,
          );
        }
      }
      return saved;
    } catch (error) {
      this.formError.set(this.messageOf(error));
      return null;
    } finally {
      this.saving.set(false);
    }
  }

  // ===== Reasignar responsable =====

  openReassign() {
    const order = this.existingOrder();
    if (!order || !this.canReassign()) return;
    this.reassignOwnerId.set(order.owner.id);
    this.reassignReason.set('');
    this.reassignError.set('');
    this.reassignOpen.set(true);
  }

  async submitReassign() {
    const order = this.existingOrder();
    const targetOwner = this.reassignOwnerId();
    if (!order || !targetOwner || this.saving()) return;
    this.saving.set(true);
    this.reassignError.set('');
    try {
      const updated = await this.ordersService.reassignOwner(
        order.id,
        targetOwner,
        this.reassignReason().trim() || null,
      );
      this.existingOrder.set(updated);
      this.form.patchValue({ ownerUserId: updated.owner.id });
      this.reassignOpen.set(false);
      this.notify(
        `Responsable actualizado a ${updated.owner.fullName}.`,
      );
    } catch (error) {
      this.reassignError.set(this.messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  formatDateTime(iso: string): string {
    try {
      return new Date(iso).toLocaleString('es-VE', {
        dateStyle: 'medium',
        timeStyle: 'short',
      });
    } catch {
      return iso;
    }
  }

  async reloadOrder() {
    const id = this.existingOrder()?.id ?? this.orderId;
    if (!id) return;
    try {
      const fresh = await this.ordersService.find(id);
      this.existingOrder.set(fresh);
      await this.hydrateExistingOrder(fresh);
    } catch (error) {
      this.formError.set(this.messageOf(error));
    }
  }

  async changeProductionStatus(nextStatus: OrderProductionStatus) {
    const order = this.existingOrder();
    if (!order || this.saving() || order.productionStatus === nextStatus) return;
    this.saving.set(true);
    try {
      const updated = await this.ordersService.updateProductionStatus(order.id, nextStatus);
      this.existingOrder.set(updated);
      this.notify(`Estado de producción actualizado a ${this.productionLabel(nextStatus)}.`);
    } catch (error) {
      this.formError.set(this.messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  openCancelDrawer() {
    const opts = this.options();
    this.cancelReasonId.set(opts?.cancellationReasons[0]?.id ?? '');
    this.cancelObservations.set('');
    this.cancelError.set('');
    this.cancelOpen.set(true);
  }

  async submitCancel() {
    const order = this.existingOrder();
    if (!order || this.saving()) return;
    const reasonId = this.cancelReasonId();
    if (!reasonId) {
      this.cancelError.set('Selecciona un motivo de cancelación.');
      return;
    }
    const reason = this.selectedCancelReason();
    const obs = this.cancelObservations().trim();
    if (reason?.requiresObservations && !obs) {
      this.cancelError.set(`El motivo "${reason.name}" requiere indicar observaciones.`);
      return;
    }
    this.saving.set(true);
    this.cancelError.set('');
    try {
      const cancelled = await this.ordersService.cancelOrder(order.id, reasonId, obs || null);
      this.existingOrder.set(cancelled);
      this.cancelOpen.set(false);
      this.notify(`Pedido ${cancelled.orderNumber} cancelado.`);
    } catch (error) {
      this.cancelError.set(this.messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  paymentLabel(status: string): string {
    switch (status) {
      case 'PAID': return 'Pagado';
      case 'PARTIAL': return 'Abonado';
      case 'REFUNDED': return 'Reembolsado';
      default: return 'Pendiente';
    }
  }

  productionLabel(status: string): string {
    switch (status) {
      case 'IN_DESIGN': return 'En diseño';
      case 'IN_PRODUCTION': return 'En producción';
      case 'READY': return 'Listo';
      case 'NOT_APPLICABLE': return 'No aplica';
      default: return 'Pendiente';
    }
  }

  statusLabel(status: string): string {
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
    }
    return 'No se pudo procesar el pedido. Verifica los datos e inténtalo nuevamente.';
  }
}
