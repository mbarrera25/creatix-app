import { DatePipe } from '@angular/common';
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
import { Router } from '@angular/router';
import {
  CxActionMenu,
  CxBadge,
  CxBreadcrumb,
  CxBreadcrumbItem,
  CxButton,
  CxCard,
  CxDrawer,
  CxEmptyState,
  CxInput,
  CxMenuAction,
  CxPageHeader,
  CxPagination,
  CxSelect,
  CxStatCard,
  CxTable,
  CxTableToolbar,
} from '@creatix/components';
import { InventoryBalanceRow } from '../../core/services/inventory-balances.service';
import {
  InventoryMovementsService,
  InventoryVariantOption,
} from '../../core/services/inventory-movements.service';
import {
  InventoryConsumptionHistoryPage,
  InventoryConsumptionItem,
  InventoryConsumptionPage,
  InventoryConsumptionQuery,
  InventoryControlMode,
  InventoryOperationsService,
  inventoryAdjustmentsRoute,
  inventoryKardexRoute,
  inventoryStockRoute,
} from '../../core/services/inventory-operations.service';
import { TenantUsersService } from '../../core/services/tenant-users.service';
import {
  WarehouseLocation,
  WarehouseLocationsService,
} from '../../core/services/warehouse-locations.service';
import { Warehouse } from '../../core/services/warehouses.service';
import { homeBreadcrumb } from '../../shared/home-breadcrumb';
import { InventoryNavComponent } from './inventory-nav.component';

type DrawerState =
  | { kind: 'register'; item: InventoryConsumptionItem; idempotencyKey: string }
  | { kind: 'detail'; item: InventoryConsumptionItem };

const CONTROL_LABELS: Record<InventoryControlMode, string> = {
  EXACT: 'Exacto',
  ESTIMATED: 'Estimado',
  PERIODIC: 'Periódico',
  NONE: 'Sin control',
};

@Component({
  selector: 'app-inventory-consumptions',
  imports: [
    DatePipe,
    ReactiveFormsModule,
    CxBreadcrumb,
    CxPageHeader,
    CxButton,
    CxStatCard,
    CxCard,
    CxTableToolbar,
    CxTable,
    CxBadge,
    CxActionMenu,
    CxEmptyState,
    CxPagination,
    CxDrawer,
    CxInput,
    CxSelect,
    InventoryNavComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './inventory-consumptions.component.html',
  styleUrl: './inventory-consumptions.component.scss',
})
export class InventoryConsumptionsComponent implements OnInit, OnDestroy {
  private readonly service = inject(InventoryOperationsService);
  private readonly movementsService = inject(InventoryMovementsService);
  private readonly locationsService = inject(WarehouseLocationsService);
  private readonly users = inject(TenantUsersService);
  private readonly fb = inject(FormBuilder);
  private readonly router = inject(Router);

  readonly breadcrumbs: CxBreadcrumbItem[] = [
    homeBreadcrumb,
    { label: 'Inventario', route: inventoryStockRoute },
    { label: 'Ajustes', route: inventoryAdjustmentsRoute },
    { label: 'Consumos' },
  ];
  readonly pageSizes = [5, 10, 20, 50] as const;

  readonly query = signal<InventoryConsumptionQuery>({
    page: 1,
    pageSize: 10,
    search: '',
    warehouseId: '',
    inventoryControl: '',
    sort: 'product',
  });
  readonly result = signal<InventoryConsumptionPage | null>(null);
  readonly history = signal<InventoryConsumptionHistoryPage | null>(null);
  readonly showHistory = signal(false);
  readonly historyPage = signal(1);
  readonly warehouses = signal<Warehouse[]>([]);
  readonly formLocations = signal<WarehouseLocation[]>([]);
  readonly variants = signal<InventoryVariantOption[]>([]);
  readonly liveBalance = signal<InventoryBalanceRow | null>(null);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly canManage = signal(false);
  readonly error = signal('');
  readonly drawer = signal<DrawerState | null>(null);
  readonly formError = signal('');
  readonly feedback = signal('');

  private searchTimer?: ReturnType<typeof setTimeout>;
  private feedbackTimer?: ReturnType<typeof setTimeout>;

  readonly form = this.fb.nonNullable.group({
    warehouseId: ['', Validators.required],
    locationId: [''],
    quantity: [''],
    observedQuantity: [''],
    unitKey: [''],
    origin: ['', Validators.maxLength(80)],
    reason: ['', Validators.maxLength(255)],
    notes: ['', Validators.maxLength(255)],
  });

  readonly physicalWarehouses = computed(() =>
    this.warehouses().filter((w) => w.type === 'PHYSICAL' && !w.isTransit),
  );

  readonly summary = computed(() => {
    const page = this.result();
    if (!page || !page.total) return 'Sin resultados';
    const start = (page.page - 1) * page.pageSize + 1;
    const end = Math.min(page.page * page.pageSize, page.total);
    return `Mostrando ${start}-${end} de ${page.total}`;
  });

  readonly hasFilters = computed(() => {
    const q = this.query();
    return !!(q.search || q.warehouseId || q.inventoryControl);
  });

  readonly drawerTitle = computed(() => {
    const d = this.drawer();
    if (!d) return '';
    if (d.kind === 'detail') return d.item.productName;
    if (d.item.inventoryControl === 'PERIODIC') {
      return `Revisión periódica · ${d.item.productName}`;
    }
    return `Registrar consumo · ${d.item.productName}`;
  });

  async ngOnInit() {
    await Promise.all([
      this.loadPermissions(),
      this.loadCatalogs(),
      this.load(),
      this.loadHistory(),
    ]);
  }

  ngOnDestroy() {
    clearTimeout(this.searchTimer);
    clearTimeout(this.feedbackTimer);
  }

  async loadPermissions() {
    try {
      const ctx = await this.users.permissions();
      this.canManage.set(ctx.permissions.includes('OPERATIONS_MANAGE'));
    } catch {
      this.canManage.set(false);
    }
  }

  async loadCatalogs() {
    try {
      const [warehouses, variants] = await Promise.all([
        this.locationsService.listAllActiveWarehouses(),
        this.movementsService.listVariants(),
      ]);
      this.warehouses.set(warehouses);
      this.variants.set(variants);
    } catch {
      this.warehouses.set([]);
      this.variants.set([]);
    }
  }

  async load() {
    this.loading.set(true);
    this.error.set('');
    try {
      this.result.set(await this.service.listConsumptions(this.query()));
    } catch (err) {
      this.error.set(
        this.message(err, 'No se pudo consultar el listado de consumos.'),
      );
    } finally {
      this.loading.set(false);
    }
  }

  async loadHistory() {
    try {
      this.history.set(
        await this.service.listConsumptionHistory(
          this.historyPage(),
          10,
          this.query().warehouseId,
        ),
      );
    } catch {
      this.history.set(null);
    }
  }

  search(value: string) {
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      this.changeQuery({ search: value.trim(), page: 1 });
    }, 300);
  }

  filterWarehouse(value: string) {
    this.historyPage.set(1);
    this.changeQuery({ warehouseId: value, page: 1 });
    void this.loadHistory();
  }

  filterControl(value: string) {
    this.changeQuery({
      inventoryControl: value as '' | InventoryControlMode,
      page: 1,
    });
  }

  clearFilters() {
    clearTimeout(this.searchTimer);
    this.changeQuery({
      search: '',
      warehouseId: '',
      inventoryControl: '',
      page: 1,
    });
    void this.loadHistory();
  }

  changePageSize(value: string) {
    this.changeQuery({
      pageSize: Number(value) as InventoryConsumptionQuery['pageSize'],
      page: 1,
    });
  }

  changeQuery(patch: Partial<InventoryConsumptionQuery>) {
    this.query.update((c) => ({ ...c, ...patch }));
    void this.load();
  }

  controlLabel(control: InventoryControlMode): string {
    return CONTROL_LABELS[control] ?? control;
  }

  actions(item: InventoryConsumptionItem): CxMenuAction[] {
    const list: CxMenuAction[] = [{ id: 'detail', label: 'Ver detalle' }];
    if (item.controlled) {
      if (this.canManage()) {
        list.push({
          id: 'register',
          label:
            item.inventoryControl === 'PERIODIC'
              ? 'Registrar revisión periódica'
              : 'Registrar consumo',
        });
      }
      list.push({ id: 'kardex', label: 'Ver Kardex' });
    }
    return list;
  }

  selectAction(actionId: string, item: InventoryConsumptionItem) {
    if (actionId === 'detail') {
      this.drawer.set({ kind: 'detail', item });
    } else if (actionId === 'register') {
      void this.openRegister(item);
    } else if (actionId === 'kardex') {
      void this.router.navigate([inventoryKardexRoute], {
        queryParams: {
          variantId: item.variantId,
          ...(item.warehouseId ? { warehouseId: item.warehouseId } : {}),
        },
      });
    }
  }

  async openRegister(item: InventoryConsumptionItem) {
    if (!item.controlled) {
      this.drawer.set({ kind: 'detail', item });
      return;
    }
    this.formError.set('');
    const defaultWh =
      item.warehouseId ||
      this.physicalWarehouses().find((w) => w.isDefault)?.id ||
      this.physicalWarehouses()[0]?.id ||
      '';
    this.form.reset({
      warehouseId: defaultWh,
      locationId: item.locationId ?? '',
      quantity: '',
      observedQuantity: '',
      unitKey: `base:${item.baseUnitId}`,
      origin:
        item.inventoryControl === 'PERIODIC'
          ? 'Revisión periódica'
          : item.inventoryControl === 'ESTIMATED'
            ? 'Producción / consumo estimado'
            : 'Consumo manual real',
      reason: '',
      notes: '',
    });
    if (defaultWh) {
      await this.loadFormLocations(defaultWh);
    }
    this.drawer.set({
      kind: 'register',
      item,
      idempotencyKey: this.newIdempotencyKey(),
    });
    await this.refreshLiveBalance(item.variantId);
  }

  async onFormWarehouseChange() {
    this.form.controls.locationId.setValue('');
    const whId = this.form.controls.warehouseId.value;
    await this.loadFormLocations(whId);
    const d = this.drawer();
    if (d?.kind === 'register') {
      await this.refreshLiveBalance(d.item.variantId);
    }
  }

  async onFormLocationChange() {
    const d = this.drawer();
    if (d?.kind === 'register') {
      await this.refreshLiveBalance(d.item.variantId);
    }
  }

  unitOptionsFor(variantId: string, item: InventoryConsumptionItem) {
    const variant = this.variants().find((v) => v.variantId === variantId);
    const base = {
      key: `base:${item.baseUnitId}`,
      label: `${item.baseUnitSymbol} (unidad base ×1)`,
    };
    if (!variant) return [base];
    return [
      base,
      ...variant.equivalences.map((eq) => ({
        key: `eq:${eq.id}`,
        label: `${eq.unitSymbol} · ${eq.unitName} (×${eq.factor} ${item.baseUnitSymbol})`,
      })),
    ];
  }

  periodicDiffPreview(): string | null {
    const d = this.drawer();
    const bal = this.liveBalance();
    if (d?.kind !== 'register' || d.item.inventoryControl !== 'PERIODIC' || !bal) {
      return null;
    }
    const raw = this.form.controls.observedQuantity.value.trim();
    if (raw === '') return null;
    const obs = Number(raw);
    if (!Number.isFinite(obs) || obs < 0) return null;
    const diff = obs - Number(bal.physicalQuantity);
    if (diff === 0) return 'El saldo observado coincide con el actual; no se generará ajuste.';
    return `Se generará un ajuste periódico por ${diff > 0 ? '+' : ''}${diff} ${bal.baseUnitSymbol} (saldo final: ${obs} ${bal.baseUnitSymbol}).`;
  }

  async submitRegister() {
    const state = this.drawer();
    if (state?.kind !== 'register') return;
    const item = state.item;
    if (!item.controlled) return;

    const v = this.form.getRawValue();
    if (!v.warehouseId) {
      this.formError.set('Selecciona un almacén físico.');
      return;
    }

    const variant = this.variants().find((x) => x.variantId === item.variantId);
    let unitId: string | null = item.baseUnitId;
    let unitEquivalenceId: string | null = null;
    if (v.unitKey.startsWith('eq:')) {
      unitEquivalenceId = v.unitKey.slice(3);
      unitId =
        variant?.equivalences.find((e) => e.id === unitEquivalenceId)?.unitId ??
        null;
    }

    const bal = this.liveBalance();

    this.saving.set(true);
    this.formError.set('');
    try {
      const saved = await this.service.registerConsumption(
        {
          variantId: item.variantId,
          warehouseId: v.warehouseId,
          locationId: v.locationId || null,
          ...(item.inventoryControl === 'PERIODIC'
            ? {
                observedQuantity: v.observedQuantity.trim(),
                expectedVersion: bal ? bal.version : undefined,
              }
            : { quantity: v.quantity.trim() }),
          unitId,
          unitEquivalenceId,
          origin: v.origin.trim() || null,
          reason: v.reason.trim() || null,
          notes: v.notes.trim() || null,
        },
        state.idempotencyKey,
      );
      this.drawer.set(null);
      this.notify(
        item.inventoryControl === 'PERIODIC'
          ? `Ajuste periódico ${saved.number} confirmado.`
          : `Consumo ${saved.number} confirmado.`,
      );
      await Promise.all([this.load(), this.loadHistory()]);
    } catch (err) {
      this.formError.set(
        this.message(err, 'No se pudo registrar el consumo o revisión.'),
      );
      await this.refreshLiveBalance(item.variantId);
    } finally {
      this.saving.set(false);
    }
  }

  private async loadFormLocations(warehouseId: string) {
    if (!warehouseId) {
      this.formLocations.set([]);
      return;
    }
    try {
      this.formLocations.set(
        await this.locationsService.listWarehouseLocations(warehouseId),
      );
    } catch {
      this.formLocations.set([]);
    }
  }

  private async refreshLiveBalance(variantId: string) {
    const whId = this.form.controls.warehouseId.value;
    const locId = this.form.controls.locationId.value;
    if (!whId) {
      this.liveBalance.set(null);
      return;
    }
    try {
      this.liveBalance.set(
        await this.service.getBalanceIdentity(whId, variantId, locId || null),
      );
    } catch {
      this.liveBalance.set(null);
    }
  }

  private notify(msg: string) {
    this.feedback.set(msg);
    clearTimeout(this.feedbackTimer);
    this.feedbackTimer = setTimeout(() => this.feedback.set(''), 4000);
  }

  private newIdempotencyKey(): string {
    return typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? `con-${crypto.randomUUID()}`
      : `con-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }

  private message(err: unknown, fallback: string): string {
    if (err instanceof HttpErrorResponse) {
      const msg = err.error?.message;
      if (Array.isArray(msg)) return msg.join(' ');
      if (typeof msg === 'string' && msg.trim()) return msg;
    }
    return fallback;
  }
}
