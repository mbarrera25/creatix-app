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
import { ActivatedRoute, Router } from '@angular/router';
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
  InventoryMovementDetail,
  InventoryMovementsService,
  InventoryVariantOption,
} from '../../core/services/inventory-movements.service';
import {
  InventoryAdjustmentItem,
  InventoryAdjustmentMode,
  InventoryAdjustmentPage,
  InventoryAdjustmentQuery,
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
  | { kind: 'form'; idempotencyKey: string }
  | { kind: 'detail'; item: InventoryMovementDetail }
  | { kind: 'reverse'; item: InventoryAdjustmentItem; idempotencyKey: string }
  | { kind: 'discard'; idempotencyKey: string };

const MODE_LABELS: Record<InventoryAdjustmentMode, string> = {
  DELTA: 'Diferencia directa',
  COUNTED: 'Saldo contado',
  PERIODIC_REVIEW: 'Revisión periódica',
};

@Component({
  selector: 'app-inventory-adjustments',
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
  templateUrl: './inventory-adjustments.component.html',
  styleUrl: './inventory-adjustments.component.scss',
})
export class InventoryAdjustmentsComponent implements OnInit, OnDestroy {
  private readonly service = inject(InventoryOperationsService);
  private readonly movementsService = inject(InventoryMovementsService);
  private readonly locationsService = inject(WarehouseLocationsService);
  private readonly users = inject(TenantUsersService);
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly breadcrumbs: CxBreadcrumbItem[] = [
    homeBreadcrumb,
    { label: 'Inventario', route: inventoryStockRoute },
    { label: 'Ajustes' },
  ];
  readonly pageSizes = [5, 10, 20, 50] as const;

  readonly query = signal<InventoryAdjustmentQuery>({
    page: 1,
    pageSize: 10,
    search: '',
    warehouseId: '',
    adjustmentMode: '',
    sort: '-createdAt',
  });
  readonly result = signal<InventoryAdjustmentPage | null>(null);
  readonly warehouses = signal<Warehouse[]>([]);
  readonly formLocations = signal<WarehouseLocation[]>([]);
  readonly variants = signal<InventoryVariantOption[]>([]);
  readonly currentBalance = signal<InventoryBalanceRow | null>(null);
  readonly loadingBalance = signal(false);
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
    variantId: ['', Validators.required],
    warehouseId: ['', Validators.required],
    locationId: [''],
    mode: ['COUNTED' as 'DELTA' | 'COUNTED', Validators.required],
    direction: ['IN' as 'IN' | 'OUT'],
    quantity: [''],
    countedQuantity: [''],
    unitKey: [''],
    reason: ['', [Validators.required, Validators.maxLength(255)]],
    notes: ['', Validators.maxLength(255)],
    reference: ['', Validators.maxLength(60)],
  });

  readonly reverseForm = this.fb.nonNullable.group({
    reason: ['', [Validators.required, Validators.maxLength(255)]],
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
    return !!(q.search || q.warehouseId || q.adjustmentMode);
  });

  readonly drawerTitle = computed(() => {
    const d = this.drawer();
    if (!d) return '';
    switch (d.kind) {
      case 'form':
        return 'Nuevo ajuste de inventario';
      case 'detail':
        return `Ajuste ${d.item.number}`;
      case 'reverse':
        return `Revertir ${d.item.number}`;
      case 'discard':
        return 'Descartar cambios';
    }
  });

  async ngOnInit() {
    await Promise.all([
      this.loadPermissions(),
      this.loadCatalogs(),
      this.load(),
    ]);

    const params = this.route.snapshot.queryParamMap;
    const variantId = params.get('variantId');
    const warehouseId = params.get('warehouseId');
    const locationId = params.get('locationId');
    if (variantId && this.canManage()) {
      await this.openForm({
        variantId,
        warehouseId: warehouseId ?? undefined,
        locationId: locationId ?? undefined,
      });
    }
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
      this.result.set(await this.service.listAdjustments(this.query()));
    } catch (err) {
      this.error.set(this.message(err, 'No se pudieron consultar los ajustes.'));
    } finally {
      this.loading.set(false);
    }
  }

  search(value: string) {
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      this.changeQuery({ search: value.trim(), page: 1 });
    }, 300);
  }

  filterWarehouse(value: string) {
    this.changeQuery({ warehouseId: value, page: 1 });
  }

  filterMode(value: string) {
    this.changeQuery({
      adjustmentMode: value as '' | InventoryAdjustmentMode,
      page: 1,
    });
  }

  clearFilters() {
    clearTimeout(this.searchTimer);
    this.changeQuery({
      search: '',
      warehouseId: '',
      adjustmentMode: '',
      page: 1,
    });
  }

  changePageSize(value: string) {
    this.changeQuery({
      pageSize: Number(value) as InventoryAdjustmentQuery['pageSize'],
      page: 1,
    });
  }

  changeQuery(patch: Partial<InventoryAdjustmentQuery>) {
    this.query.update((c) => ({ ...c, ...patch }));
    void this.load();
  }

  modeLabel(mode: InventoryAdjustmentMode | null): string {
    return mode ? (MODE_LABELS[mode] ?? mode) : 'Ajuste';
  }

  actions(item: InventoryAdjustmentItem): CxMenuAction[] {
    const list: CxMenuAction[] = [
      { id: 'detail', label: 'Ver detalle' },
      { id: 'kardex', label: 'Ver Kardex' },
    ];
    if (this.canManage() && !item.reversedById) {
      list.push({
        id: 'reverse',
        label: 'Revertir ajuste',
        destructive: true,
      });
    }
    return list;
  }

  selectAction(actionId: string, item: InventoryAdjustmentItem) {
    if (actionId === 'detail') void this.openDetail(item.id);
    if (actionId === 'kardex') {
      void this.router.navigate([inventoryKardexRoute], {
        queryParams: {
          variantId: item.variantId,
          warehouseId: item.warehouseId,
          locationId: item.locationId,
        },
      });
    }
    if (actionId === 'reverse') {
      this.formError.set('');
      this.reverseForm.reset({ reason: '' });
      this.drawer.set({
        kind: 'reverse',
        item,
        idempotencyKey: this.newIdempotencyKey('rev-adj'),
      });
    }
  }

  async openForm(prefill?: {
    variantId?: string;
    warehouseId?: string;
    locationId?: string;
  }) {
    this.formError.set('');
    const defaultWh =
      (prefill?.warehouseId &&
        this.physicalWarehouses().find((w) => w.id === prefill.warehouseId)) ||
      this.physicalWarehouses().find((w) => w.isDefault) ||
      this.physicalWarehouses()[0];
    const defaultVar =
      (prefill?.variantId &&
        this.variants().find((v) => v.variantId === prefill.variantId)) ||
      this.variants()[0];

    this.form.reset({
      variantId: defaultVar?.variantId ?? '',
      warehouseId: defaultWh?.id ?? '',
      locationId: prefill?.locationId ?? '',
      mode: 'COUNTED',
      direction: 'IN',
      quantity: '',
      countedQuantity: '',
      unitKey: defaultVar ? `base:${defaultVar.baseUnitId}` : '',
      reason: '',
      notes: '',
      reference: '',
    });

    if (defaultWh?.id) {
      await this.loadFormLocations(defaultWh.id);
    }
    this.form.markAsPristine();
    this.drawer.set({
      kind: 'form',
      idempotencyKey: this.newIdempotencyKey('adj'),
    });
    await this.refreshCurrentBalance();
  }

  async onFormWarehouseChange() {
    this.form.controls.locationId.setValue('');
    await this.loadFormLocations(this.form.controls.warehouseId.value);
    await this.refreshCurrentBalance();
  }

  async onFormVariantChange() {
    const variant = this.selectedVariant();
    this.form.controls.unitKey.setValue(
      variant ? `base:${variant.baseUnitId}` : '',
    );
    await this.refreshCurrentBalance();
  }

  async onFormLocationChange() {
    await this.refreshCurrentBalance();
  }

  async refreshCurrentBalance() {
    const whId = this.form.controls.warehouseId.value;
    const variantId = this.form.controls.variantId.value;
    const locId = this.form.controls.locationId.value;
    if (!whId || !variantId) {
      this.currentBalance.set(null);
      return;
    }
    this.loadingBalance.set(true);
    try {
      this.currentBalance.set(
        await this.service.getBalanceIdentity(whId, variantId, locId || null),
      );
    } catch {
      this.currentBalance.set(null);
    } finally {
      this.loadingBalance.set(false);
    }
  }

  selectedVariant(): InventoryVariantOption | undefined {
    return this.variants().find(
      (v) => v.variantId === this.form.controls.variantId.value,
    );
  }

  unitOptions() {
    const variant = this.selectedVariant();
    if (!variant) return [];
    return [
      {
        key: `base:${variant.baseUnitId}`,
        label: `${variant.baseUnitSymbol} · ${variant.baseUnitName} (base ×1)`,
      },
      ...variant.equivalences.map((eq) => ({
        key: `eq:${eq.id}`,
        label: `${eq.unitSymbol} · ${eq.unitName} (×${eq.factor} ${variant.baseUnitSymbol})`,
      })),
    ];
  }

  impactPreview(): string | null {
    const bal = this.currentBalance();
    const variant = this.selectedVariant();
    if (!bal || !variant) return null;
    const current = Number(bal.physicalQuantity);
    const mode = this.form.controls.mode.value;
    const unitKey = this.form.controls.unitKey.value;
    let factor = 1;
    if (unitKey.startsWith('eq:')) {
      const eq = variant.equivalences.find((e) => `eq:${e.id}` === unitKey);
      if (eq) factor = Number(eq.factor);
    }

    if (mode === 'DELTA') {
      const raw = Number(this.form.controls.quantity.value);
      if (!Number.isFinite(raw) || raw <= 0) return null;
      const delta =
        (this.form.controls.direction.value === 'IN' ? 1 : -1) * raw * factor;
      const next = current + delta;
      return `Antes: ${bal.physicalQuantity} ${bal.baseUnitSymbol} · Diferencia: ${delta > 0 ? '+' : ''}${delta} ${bal.baseUnitSymbol} · Después: ${next} ${bal.baseUnitSymbol}`;
    }

    const rawCounted = this.form.controls.countedQuantity.value.trim();
    if (rawCounted === '') return null;
    const counted = Number(rawCounted);
    if (!Number.isFinite(counted) || counted < 0) return null;
    const countedBase = counted * factor;
    const diff = countedBase - current;
    if (diff === 0) {
      return 'Sin diferencia respecto al saldo actual (no generará movimiento).';
    }
    return `Antes: ${bal.physicalQuantity} ${bal.baseUnitSymbol} · Diferencia: ${diff > 0 ? '+' : ''}${diff} ${bal.baseUnitSymbol} · Después: ${countedBase} ${bal.baseUnitSymbol}`;
  }

  async submitForm() {
    const state = this.drawer();
    if (state?.kind !== 'form') return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.formError.set('Completa los campos obligatorios del ajuste.');
      return;
    }

    const v = this.form.getRawValue();
    const variant = this.selectedVariant();
    const bal = this.currentBalance();

    let unitId: string | null = variant?.baseUnitId ?? null;
    let unitEquivalenceId: string | null = null;
    if (v.unitKey.startsWith('eq:')) {
      unitEquivalenceId = v.unitKey.slice(3);
      unitId =
        variant?.equivalences.find((e) => e.id === unitEquivalenceId)?.unitId ??
        null;
    }

    this.saving.set(true);
    this.formError.set('');
    try {
      const saved = await this.service.createAdjustment(
        {
          warehouseId: v.warehouseId,
          locationId: v.locationId || null,
          variantId: v.variantId,
          mode: v.mode,
          ...(v.mode === 'DELTA'
            ? { direction: v.direction, quantity: v.quantity.trim() }
            : { countedQuantity: v.countedQuantity.trim() }),
          unitId,
          unitEquivalenceId,
          expectedVersion: bal ? bal.version : undefined,
          reason: v.reason.trim(),
          notes: v.notes.trim() || null,
          reference: v.reference.trim() || null,
        },
        state.idempotencyKey,
      );
      this.drawer.set(null);
      this.notify(`Ajuste ${saved.number} confirmado.`);
      await this.load();
    } catch (err) {
      this.formError.set(this.message(err, 'No se pudo registrar el ajuste.'));
      await this.refreshCurrentBalance();
    } finally {
      this.saving.set(false);
    }
  }

  async openDetail(id: string) {
    this.saving.set(true);
    this.formError.set('');
    try {
      const item = await this.service.findAdjustment(id);
      this.drawer.set({ kind: 'detail', item });
    } catch (err) {
      this.notify(this.message(err, 'No se pudo cargar el detalle.'));
    } finally {
      this.saving.set(false);
    }
  }

  async submitReverse() {
    const state = this.drawer();
    if (state?.kind !== 'reverse') return;
    if (this.reverseForm.invalid) {
      this.reverseForm.markAllAsTouched();
      this.formError.set('El motivo de reversión es obligatorio.');
      return;
    }
    this.saving.set(true);
    this.formError.set('');
    try {
      const rev = await this.service.reverseAdjustment(
        state.item.id,
        this.reverseForm.controls.reason.value.trim(),
        state.idempotencyKey,
      );
      this.drawer.set(null);
      this.notify(`Reversión ${rev.number} registrada.`);
      await this.load();
    } catch (err) {
      this.formError.set(this.message(err, 'No se pudo revertir el ajuste.'));
    } finally {
      this.saving.set(false);
    }
  }

  requestClose() {
    const state = this.drawer();
    if (state?.kind === 'form' && this.form.dirty) {
      this.drawer.set({ kind: 'discard', idempotencyKey: state.idempotencyKey });
      return;
    }
    this.drawer.set(null);
  }

  resumeForm(idempotencyKey: string) {
    this.drawer.set({ kind: 'form', idempotencyKey });
  }

  discardChanges() {
    this.form.markAsPristine();
    this.drawer.set(null);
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

  private notify(msg: string) {
    this.feedback.set(msg);
    clearTimeout(this.feedbackTimer);
    this.feedbackTimer = setTimeout(() => this.feedback.set(''), 4000);
  }

  private newIdempotencyKey(prefix: string): string {
    return typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? `${prefix}-${crypto.randomUUID()}`
      : `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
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
