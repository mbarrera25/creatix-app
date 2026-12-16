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
import {
  FormArray,
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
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
import {
  InventoryMovementDetail,
  InventoryMovementStatus,
  InventoryMovementSummary,
  InventoryMovementsService,
  InventoryVariantOption,
  inventoryMovementsRoute,
} from '../../core/services/inventory-movements.service';
import {
  InventoryOpeningPage,
  InventoryOpeningQuery,
  InventoryOperationsService,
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
  | { kind: 'confirm'; item: InventoryMovementSummary; idempotencyKey: string }
  | { kind: 'delete'; item: InventoryMovementSummary }
  | { kind: 'discard'; idempotencyKey: string };

@Component({
  selector: 'app-inventory-openings',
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
  templateUrl: './inventory-openings.component.html',
  styleUrl: './inventory-openings.component.scss',
})
export class InventoryOpeningsComponent implements OnInit, OnDestroy {
  private readonly service = inject(InventoryOperationsService);
  private readonly movementsService = inject(InventoryMovementsService);
  private readonly locationsService = inject(WarehouseLocationsService);
  private readonly users = inject(TenantUsersService);
  private readonly fb = inject(FormBuilder);

  readonly breadcrumbs: CxBreadcrumbItem[] = [
    homeBreadcrumb,
    { label: 'Inventario', route: inventoryMovementsRoute },
    { label: 'Movimientos', route: inventoryMovementsRoute },
    { label: 'Inventario inicial' },
  ];
  readonly pageSizes = [5, 10, 20, 50] as const;

  readonly query = signal<InventoryOpeningQuery>({
    page: 1,
    pageSize: 10,
    search: '',
    status: '',
    warehouseId: '',
    sort: '-createdAt',
  });
  readonly result = signal<InventoryOpeningPage | null>(null);
  readonly warehouses = signal<Warehouse[]>([]);
  readonly formLocations = signal<WarehouseLocation[]>([]);
  readonly variants = signal<InventoryVariantOption[]>([]);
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
    reference: ['', Validators.maxLength(60)],
    reason: ['Inventario inicial de apertura', Validators.maxLength(255)],
    confirmNow: [true],
    lines: this.fb.array<FormGroup>([]),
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
    return !!(q.search || q.status || q.warehouseId);
  });

  readonly drawerTitle = computed(() => {
    const d = this.drawer();
    if (!d) return '';
    switch (d.kind) {
      case 'form':
        return 'Nueva apertura de inventario';
      case 'detail':
        return `Apertura ${d.item.number}`;
      case 'confirm':
        return `Confirmar ${d.item.number}`;
      case 'delete':
        return `Eliminar borrador ${d.item.number}`;
      case 'discard':
        return 'Descartar cambios';
    }
  });

  get linesArray(): FormArray<FormGroup> {
    return this.form.controls.lines;
  }

  async ngOnInit() {
    await Promise.all([
      this.loadPermissions(),
      this.loadCatalogs(),
      this.load(),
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
      this.result.set(await this.service.listOpenings(this.query()));
    } catch (err) {
      this.error.set(
        this.message(err, 'No se pudieron consultar las aperturas.'),
      );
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

  filterStatus(value: string) {
    this.changeQuery({
      status: value as '' | InventoryMovementStatus,
      page: 1,
    });
  }

  filterWarehouse(value: string) {
    this.changeQuery({ warehouseId: value, page: 1 });
  }

  clearFilters() {
    clearTimeout(this.searchTimer);
    this.changeQuery({ search: '', status: '', warehouseId: '', page: 1 });
  }

  changePageSize(value: string) {
    this.changeQuery({
      pageSize: Number(value) as InventoryOpeningQuery['pageSize'],
      page: 1,
    });
  }

  changeQuery(patch: Partial<InventoryOpeningQuery>) {
    this.query.update((c) => ({ ...c, ...patch }));
    void this.load();
  }

  actions(item: InventoryMovementSummary): CxMenuAction[] {
    const list: CxMenuAction[] = [{ id: 'detail', label: 'Ver detalle' }];
    if (this.canManage() && item.status === 'DRAFT') {
      list.push(
        { id: 'confirm', label: 'Confirmar apertura' },
        { id: 'delete', label: 'Eliminar borrador', destructive: true },
      );
    }
    return list;
  }

  selectAction(actionId: string, item: InventoryMovementSummary) {
    if (actionId === 'detail') void this.openDetail(item.id);
    if (actionId === 'confirm') {
      this.formError.set('');
      this.drawer.set({
        kind: 'confirm',
        item,
        idempotencyKey: this.newIdempotencyKey(),
      });
    }
    if (actionId === 'delete') {
      this.formError.set('');
      this.drawer.set({ kind: 'delete', item });
    }
  }

  async openForm() {
    this.formError.set('');
    const defaultWh =
      this.physicalWarehouses().find((w) => w.isDefault) ??
      this.physicalWarehouses()[0];
    this.form.reset({
      warehouseId: defaultWh?.id ?? '',
      locationId: '',
      reference: '',
      reason: 'Inventario inicial de apertura',
      confirmNow: true,
    });
    this.linesArray.clear();
    this.addLine();
    if (defaultWh?.id) {
      await this.loadFormLocations(defaultWh.id);
    }
    this.form.markAsPristine();
    this.drawer.set({ kind: 'form', idempotencyKey: this.newIdempotencyKey() });
  }

  async onFormWarehouseChange() {
    this.form.controls.locationId.setValue('');
    const whId = this.form.controls.warehouseId.value;
    await this.loadFormLocations(whId);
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

  addLine() {
    const firstVar = this.variants()[0];
    this.linesArray.push(
      this.fb.nonNullable.group({
        variantId: [firstVar?.variantId ?? '', Validators.required],
        quantity: ['', Validators.required],
        unitKey: [firstVar ? `base:${firstVar.baseUnitId}` : ''],
        notes: ['', Validators.maxLength(255)],
      }),
    );
  }

  removeLine(index: number) {
    if (this.linesArray.length > 1) {
      this.linesArray.removeAt(index);
      this.form.markAsDirty();
    }
  }

  onLineVariantChange(index: number) {
    const group = this.linesArray.at(index);
    const variant = this.variants().find(
      (v) => v.variantId === group.controls['variantId'].value,
    );
    group.controls['unitKey'].setValue(
      variant ? `base:${variant.baseUnitId}` : '',
    );
  }

  unitOptionsFor(variantId: string) {
    const variant = this.variants().find((v) => v.variantId === variantId);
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

  linePreview(index: number): string | null {
    const group = this.linesArray.at(index);
    const variant = this.variants().find(
      (v) => v.variantId === group.controls['variantId'].value,
    );
    if (!variant) return null;
    const rawQty = String(group.controls['quantity'].value ?? '').trim();
    if (!rawQty || Number.isNaN(Number(rawQty)) || Number(rawQty) <= 0) {
      return null;
    }
    const unitKey = String(group.controls['unitKey'].value ?? '');
    if (unitKey.startsWith('eq:')) {
      const eq = variant.equivalences.find((e) => `eq:${e.id}` === unitKey);
      if (eq) {
        return `Conversión: ${rawQty} ${eq.unitSymbol} × ${eq.factor} = ${Number(rawQty) * Number(eq.factor)} ${variant.baseUnitSymbol}`;
      }
    }
    return `Apertura en unidad base: ${rawQty} ${variant.baseUnitSymbol}`;
  }

  hasDuplicateLines(): boolean {
    const seen = new Set<string>();
    for (const ctrl of this.linesArray.controls) {
      const vId = String(ctrl.controls['variantId'].value ?? '');
      if (!vId) continue;
      if (seen.has(vId)) return true;
      seen.add(vId);
    }
    return false;
  }

  async submitForm() {
    const state = this.drawer();
    if (state?.kind !== 'form') return;
    if (this.form.invalid || !this.linesArray.length) {
      this.form.markAllAsTouched();
      this.formError.set('Completa almacén y todas las líneas de apertura.');
      return;
    }
    if (this.hasDuplicateLines()) {
      this.formError.set(
        'Existen variantes duplicadas en la misma apertura. Combínalas en una sola línea.',
      );
      return;
    }

    const v = this.form.getRawValue();
    const lines = this.linesArray.controls.map((ctrl) => {
      const variantId = String(ctrl.controls['variantId'].value);
      const quantity = String(ctrl.controls['quantity'].value).trim();
      const unitKey = String(ctrl.controls['unitKey'].value);
      const notes = String(ctrl.controls['notes'].value ?? '').trim() || null;
      const variant = this.variants().find((x) => x.variantId === variantId);
      if (unitKey.startsWith('eq:')) {
        const eqId = unitKey.slice(3);
        const eq = variant?.equivalences.find((e) => e.id === eqId);
        return {
          variantId,
          quantity,
          unitId: eq?.unitId ?? null,
          unitEquivalenceId: eqId,
          notes,
        };
      }
      return {
        variantId,
        quantity,
        unitId: variant?.baseUnitId ?? null,
        unitEquivalenceId: null,
        notes,
      };
    });

    this.saving.set(true);
    this.formError.set('');
    try {
      const saved = await this.service.createOpening(
        {
          warehouseId: v.warehouseId,
          locationId: v.locationId || null,
          reference: v.reference.trim() || null,
          reason: v.reason.trim() || null,
          confirmNow: v.confirmNow,
          lines,
        },
        v.confirmNow ? state.idempotencyKey : undefined,
      );
      this.drawer.set(null);
      this.notify(
        saved.status === 'CONFIRMED'
          ? `Apertura ${saved.number} confirmada.`
          : `Borrador ${saved.number} guardado.`,
      );
      await this.load();
    } catch (err) {
      this.formError.set(this.message(err, 'No se pudo registrar la apertura.'));
    } finally {
      this.saving.set(false);
    }
  }

  async openDetail(id: string) {
    this.saving.set(true);
    this.formError.set('');
    try {
      const item = await this.service.findOpening(id);
      this.drawer.set({ kind: 'detail', item });
    } catch (err) {
      this.notify(this.message(err, 'No se pudo cargar el detalle.'));
    } finally {
      this.saving.set(false);
    }
  }

  async submitConfirm() {
    const state = this.drawer();
    if (state?.kind !== 'confirm') return;
    this.saving.set(true);
    this.formError.set('');
    try {
      const confirmed = await this.service.confirmOpening(
        state.item.id,
        state.idempotencyKey,
      );
      this.drawer.set(null);
      this.notify(`Apertura ${confirmed.number} confirmada.`);
      await this.load();
    } catch (err) {
      this.formError.set(
        this.message(err, 'No se pudo confirmar la apertura.'),
      );
    } finally {
      this.saving.set(false);
    }
  }

  async submitDelete() {
    const state = this.drawer();
    if (state?.kind !== 'delete') return;
    this.saving.set(true);
    this.formError.set('');
    try {
      await this.service.deleteOpening(state.item.id);
      this.drawer.set(null);
      this.notify(`Borrador ${state.item.number} eliminado.`);
      await this.load();
    } catch (err) {
      this.formError.set(this.message(err, 'No se pudo eliminar el borrador.'));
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

  private notify(msg: string) {
    this.feedback.set(msg);
    clearTimeout(this.feedbackTimer);
    this.feedbackTimer = setTimeout(() => this.feedback.set(''), 4000);
  }

  private newIdempotencyKey(): string {
    return typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? `open-${crypto.randomUUID()}`
      : `open-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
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
