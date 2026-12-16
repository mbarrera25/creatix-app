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
import { inventoryBalancesRoute } from '../../core/services/inventory-balances.service';
import {
  InventoryMovementDetail,
  InventoryMovementPage,
  InventoryMovementQuery,
  InventoryMovementSummary,
  InventoryMovementType,
  InventoryMovementsService,
  InventoryVariantOption,
  inventoryMovementsRoute,
} from '../../core/services/inventory-movements.service';
import { TenantUsersService } from '../../core/services/tenant-users.service';
import {
  WarehouseLocation,
  WarehouseLocationsService,
} from '../../core/services/warehouse-locations.service';
import { Warehouse } from '../../core/services/warehouses.service';
import { homeBreadcrumb } from '../../shared/home-breadcrumb';
import { InventoryNavComponent } from './inventory-nav.component';

type DrawerState =
  | { kind: 'form'; item?: InventoryMovementDetail }
  | { kind: 'detail'; item: InventoryMovementDetail }
  | { kind: 'confirm'; item: InventoryMovementSummary; idempotencyKey: string }
  | { kind: 'reverse'; item: InventoryMovementSummary; idempotencyKey: string }
  | { kind: 'delete'; item: InventoryMovementSummary }
  | { kind: 'discard'; item?: InventoryMovementDetail };

const TYPE_LABELS: Record<InventoryMovementType, string> = {
  ENTRY: 'Entrada',
  EXIT: 'Salida',
  REVERSAL: 'Reversión',
  OPENING: 'Apertura',
  ADJUSTMENT: 'Ajuste',
  TRANSFER_OUT: 'Transf. salida',
  TRANSFER_IN: 'Transf. entrada',
  COUNT: 'Conteo físico',
  CONSUMPTION: 'Consumo',
};

@Component({
  selector: 'app-inventory-movements',
  imports: [
    DatePipe,
    ReactiveFormsModule,
    CxBreadcrumb,
    InventoryNavComponent,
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
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './inventory-movements.component.html',
  styleUrl: './inventory-movements.component.scss',
})
export class InventoryMovementsComponent implements OnInit, OnDestroy {
  private readonly service = inject(InventoryMovementsService);
  private readonly locationsService = inject(WarehouseLocationsService);
  private readonly users = inject(TenantUsersService);
  private readonly fb = inject(FormBuilder);

  readonly breadcrumbs: CxBreadcrumbItem[] = [
    homeBreadcrumb,
    { label: 'Inventario', route: inventoryMovementsRoute },
    { label: 'Movimientos' },
  ];
  readonly movementsRoute = inventoryMovementsRoute;
  readonly balancesRoute = inventoryBalancesRoute;
  readonly pageSizes = [5, 10, 20, 50] as const;

  readonly query = signal<InventoryMovementQuery>({
    page: 1,
    pageSize: 10,
    search: '',
    status: '',
    type: '',
    warehouseId: '',
    sort: '-createdAt',
  });
  readonly result = signal<InventoryMovementPage | null>(null);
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
    type: ['ENTRY' as 'ENTRY' | 'EXIT', Validators.required],
    warehouseId: ['', Validators.required],
    locationId: [''],
    reference: ['', Validators.maxLength(60)],
    reason: ['', [Validators.required, Validators.maxLength(255)]],
    lines: this.fb.array<FormGroup>([]),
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
    return !!(q.search || q.status || q.type || q.warehouseId);
  });

  readonly drawerTitle = computed(() => {
    const state = this.drawer();
    if (!state) return '';
    switch (state.kind) {
      case 'form':
        return state.item
          ? `Editar borrador ${state.item.number}`
          : 'Nuevo movimiento';
      case 'detail':
        return `Movimiento ${state.item.number}`;
      case 'confirm':
        return `Confirmar ${state.item.number}`;
      case 'reverse':
        return `Revertir ${state.item.number}`;
      case 'delete':
        return `Eliminar ${state.item.number}`;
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
      this.loadWarehouses(),
      this.loadVariants(),
      this.load(),
    ]);
  }

  ngOnDestroy() {
    clearTimeout(this.searchTimer);
    clearTimeout(this.feedbackTimer);
  }

  typeLabel(type: InventoryMovementType): string {
    return TYPE_LABELS[type] ?? type;
  }

  async loadPermissions() {
    try {
      const access = await this.users.permissions();
      this.canManage.set(access.permissions.includes('OPERATIONS_MANAGE'));
    } catch {
      this.canManage.set(false);
    }
  }

  async loadWarehouses() {
    try {
      this.warehouses.set(await this.locationsService.listAllActiveWarehouses());
    } catch {
      this.warehouses.set([]);
    }
  }

  async loadVariants() {
    try {
      this.variants.set(await this.service.listVariants());
    } catch {
      this.variants.set([]);
    }
  }

  async loadFormLocations(warehouseId: string) {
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

  async load() {
    this.loading.set(true);
    this.error.set('');
    try {
      this.result.set(await this.service.list(this.query()));
    } catch (err) {
      this.error.set(
        this.message(err, 'No se pudieron cargar los movimientos.'),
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
      status: value as InventoryMovementQuery['status'],
      page: 1,
    });
  }

  filterType(value: string) {
    this.changeQuery({
      type: value as InventoryMovementQuery['type'],
      page: 1,
    });
  }

  filterWarehouse(value: string) {
    this.changeQuery({ warehouseId: value, page: 1 });
  }

  clearFilters() {
    clearTimeout(this.searchTimer);
    this.changeQuery({
      search: '',
      status: '',
      type: '',
      warehouseId: '',
      page: 1,
    });
  }

  changePageSize(value: string) {
    const size = Number(value) as InventoryMovementQuery['pageSize'];
    this.changeQuery({ pageSize: size, page: 1 });
  }

  changeQuery(patch: Partial<InventoryMovementQuery>) {
    this.query.update((current) => ({ ...current, ...patch }));
    void this.load();
  }

  actions(item: InventoryMovementSummary): CxMenuAction[] {
    const list: CxMenuAction[] = [{ id: 'detail', label: 'Ver detalle' }];
    if (!this.canManage()) return list;

    if (item.status === 'DRAFT' && item.sourceType === 'MANUAL') {
      list.push({ id: 'edit', label: 'Editar borrador' });
      list.push({ id: 'confirm', label: 'Confirmar movimiento', separatorBefore: true });
      list.push({ id: 'delete', label: 'Eliminar borrador', destructive: true });
    } else if (
      item.status === 'CONFIRMED' &&
      item.type !== 'REVERSAL' &&
      !item.reversedById
    ) {
      list.push({
        id: 'reverse',
        label: 'Revertir movimiento',
        separatorBefore: true,
        destructive: true,
      });
    }
    return list;
  }

  selectAction(actionId: string, item: InventoryMovementSummary) {
    if (actionId === 'detail') {
      void this.openDetail(item.id);
    } else if (actionId === 'edit') {
      void this.openEdit(item.id);
    } else if (actionId === 'confirm') {
      this.openConfirm(item);
    } else if (actionId === 'reverse') {
      this.openReverse(item);
    } else if (actionId === 'delete') {
      this.formError.set('');
      this.drawer.set({ kind: 'delete', item });
    }
  }

  async openDetail(id: string) {
    this.formError.set('');
    try {
      const detail = await this.service.find(id);
      this.drawer.set({ kind: 'detail', item: detail });
    } catch (err) {
      this.showFeedback(this.message(err, 'No se pudo cargar el detalle.'));
    }
  }

  async openEdit(id: string) {
    this.formError.set('');
    try {
      const detail = await this.service.find(id);
      await this.openForm(detail);
    } catch (err) {
      this.showFeedback(this.message(err, 'No se pudo abrir el borrador.'));
    }
  }

  openConfirm(item: InventoryMovementSummary) {
    this.formError.set('');
    this.drawer.set({
      kind: 'confirm',
      item,
      idempotencyKey: this.generateKey('confirm', item.id),
    });
  }

  openReverse(item: InventoryMovementSummary) {
    this.formError.set('');
    this.reverseForm.reset({ reason: '' });
    this.drawer.set({
      kind: 'reverse',
      item,
      idempotencyKey: this.generateKey('reverse', item.id),
    });
  }

  async openForm(item?: InventoryMovementDetail) {
    this.formError.set('');
    const defaultWh =
      item?.warehouseId ??
      this.physicalWarehouses().find((w) => w.isDefault)?.id ??
      this.physicalWarehouses()[0]?.id ??
      '';

    this.linesArray.clear();
    if (item?.lines.length) {
      for (const line of item.lines) {
        this.linesArray.push(
          this.createLineGroup({
            variantId: line.variantId,
            unitKey: line.unitEquivalenceId
              ? `eq:${line.unitEquivalenceId}`
              : `base:${line.unitId}`,
            quantity: line.quantity,
            notes: line.notes ?? '',
          }),
        );
      }
    } else {
      this.addLine();
    }

    this.form.patchValue({
      type: item?.type === 'EXIT' ? 'EXIT' : 'ENTRY',
      warehouseId: defaultWh,
      locationId: item?.locationId ?? '',
      reference: item?.reference ?? '',
      reason: item?.reason ?? '',
    });
    this.form.markAsPristine();
    this.drawer.set({ kind: 'form', item });
    await this.loadFormLocations(defaultWh);

    if (!item && this.formLocations().length) {
      const defLoc = this.formLocations().find((l) => l.isDefault);
      if (defLoc) {
        this.form.controls.locationId.setValue(defLoc.id, { emitEvent: false });
      }
    }
  }

  async onFormWarehouseChange() {
    const whId = this.form.controls.warehouseId.value;
    await this.loadFormLocations(whId);
    const defLoc = this.formLocations().find((l) => l.isDefault);
    this.form.controls.locationId.setValue(defLoc?.id ?? '');
  }

  addLine() {
    const first = this.variants()[0];
    this.linesArray.push(
      this.createLineGroup({
        variantId: first?.variantId ?? '',
        unitKey: first ? `base:${first.baseUnitId}` : '',
        quantity: '',
        notes: '',
      }),
    );
  }

  removeLine(index: number) {
    if (this.linesArray.length <= 1) return;
    this.linesArray.removeAt(index);
    this.form.markAsDirty();
  }

  onLineVariantChange(index: number) {
    const group = this.linesArray.at(index);
    const variant = this.variantFor(group.controls['variantId'].value);
    group.controls['unitKey'].setValue(
      variant ? `base:${variant.baseUnitId}` : '',
    );
  }

  variantFor(variantId: string): InventoryVariantOption | undefined {
    return this.variants().find((v) => v.variantId === variantId);
  }

  unitOptionsFor(variantId: string) {
    const variant = this.variantFor(variantId);
    if (!variant) return [];
    return [
      {
        key: `base:${variant.baseUnitId}`,
        label: `${variant.baseUnitName} (${variant.baseUnitSymbol}) · Base (x1)`,
        factor: '1',
        baseSymbol: variant.baseUnitSymbol,
      },
      ...variant.equivalences.map((eq) => ({
        key: `eq:${eq.id}`,
        label: `${eq.unitName} (${eq.unitSymbol}) · x${eq.factor} ${variant.baseUnitSymbol}`,
        factor: eq.factor,
        baseSymbol: variant.baseUnitSymbol,
      })),
    ];
  }

  linePreview(index: number): string {
    const group = this.linesArray.at(index);
    const variantId = group.controls['variantId'].value as string;
    const unitKey = group.controls['unitKey'].value as string;
    const qtyText = String(group.controls['quantity'].value ?? '').trim();
    const opt = this.unitOptionsFor(variantId).find((u) => u.key === unitKey);
    if (!opt || !qtyText || !/^\d+(?:\.\d+)?$/.test(qtyText)) return '';
    return `Factor histórico: x${opt.factor} (${opt.baseSymbol})`;
  }

  requestClose() {
    if (this.saving()) return;
    const state = this.drawer();
    if (state?.kind === 'form' && this.form.dirty) {
      this.drawer.set({ kind: 'discard', item: state.item });
      return;
    }
    this.drawer.set(null);
  }

  resumeForm(item?: InventoryMovementDetail) {
    this.drawer.set({ kind: 'form', item });
  }

  discardChanges() {
    this.form.markAsPristine();
    this.drawer.set(null);
  }

  async submitForm() {
    const state = this.drawer();
    if (state?.kind !== 'form' || this.saving()) return;

    this.form.markAllAsTouched();
    if (this.form.invalid || !this.linesArray.length) {
      this.formError.set('Completa los campos obligatorios y las líneas.');
      return;
    }

    const raw = this.form.getRawValue();
    const linesPayload = this.linesArray.controls.map((group) => {
      const variantId = group.controls['variantId'].value as string;
      const unitKey = group.controls['unitKey'].value as string;
      const quantity = String(group.controls['quantity'].value ?? '').trim();
      const notes = String(group.controls['notes'].value ?? '').trim() || null;

      let unitId: string | null = null;
      let unitEquivalenceId: string | null = null;
      if (unitKey.startsWith('eq:')) {
        unitEquivalenceId = unitKey.slice(3);
      } else if (unitKey.startsWith('base:')) {
        unitId = unitKey.slice(5);
      }
      return { variantId, quantity, unitId, unitEquivalenceId, notes };
    });

    this.saving.set(true);
    this.formError.set('');
    try {
      const payload = {
        type: raw.type,
        warehouseId: raw.warehouseId,
        locationId: raw.locationId || null,
        reference: raw.reference.trim() || null,
        reason: raw.reason.trim(),
        lines: linesPayload,
      };
      const saved = state.item
        ? await this.service.updateDraft(state.item.id, payload)
        : await this.service.createDraft(payload);

      this.form.markAsPristine();
      this.drawer.set({ kind: 'detail', item: saved });
      this.showFeedback(
        state.item
          ? `Borrador ${saved.number} actualizado.`
          : `Borrador ${saved.number} guardado (sin afectar existencias).`,
      );
      await this.load();
    } catch (err) {
      this.formError.set(
        this.message(err, 'No se pudo guardar el borrador de movimiento.'),
      );
    } finally {
      this.saving.set(false);
    }
  }

  async submitConfirm() {
    const state = this.drawer();
    if (state?.kind !== 'confirm' || this.saving()) return;
    this.saving.set(true);
    this.formError.set('');
    try {
      const confirmed = await this.service.confirmDraft(
        state.item.id,
        state.idempotencyKey,
      );
      this.drawer.set({ kind: 'detail', item: confirmed });
      this.showFeedback(
        `Movimiento ${confirmed.number} confirmado y saldos actualizados.`,
      );
      await this.load();
    } catch (err) {
      this.formError.set(
        this.message(err, 'No se pudo confirmar el movimiento.'),
      );
    } finally {
      this.saving.set(false);
    }
  }

  async submitReverse() {
    const state = this.drawer();
    if (state?.kind !== 'reverse' || this.saving()) return;
    this.reverseForm.markAllAsTouched();
    if (this.reverseForm.invalid) return;

    this.saving.set(true);
    this.formError.set('');
    try {
      const reversal = await this.service.reverse(
        state.item.id,
        this.reverseForm.controls.reason.value.trim(),
        state.idempotencyKey,
      );
      this.drawer.set({ kind: 'detail', item: reversal });
      this.showFeedback(
        `Reversión ${reversal.number} confirmada para ${state.item.number}.`,
      );
      await this.load();
    } catch (err) {
      this.formError.set(
        this.message(err, 'No se pudo registrar la reversión.'),
      );
    } finally {
      this.saving.set(false);
    }
  }

  async submitDelete() {
    const state = this.drawer();
    if (state?.kind !== 'delete' || this.saving()) return;
    this.saving.set(true);
    this.formError.set('');
    try {
      await this.service.deleteDraft(state.item.id);
      this.drawer.set(null);
      this.showFeedback(`Borrador ${state.item.number} eliminado.`);
      await this.load();
    } catch (err) {
      this.formError.set(
        this.message(err, 'No se pudo eliminar el borrador.'),
      );
    } finally {
      this.saving.set(false);
    }
  }

  private createLineGroup(initial: {
    variantId: string;
    unitKey: string;
    quantity: string;
    notes: string;
  }): FormGroup {
    return this.fb.nonNullable.group({
      variantId: [initial.variantId, Validators.required],
      unitKey: [initial.unitKey, Validators.required],
      quantity: [
        initial.quantity,
        [Validators.required, Validators.pattern(/^\d{1,18}(?:\.\d{1,12})?$/)],
      ],
      notes: [initial.notes, Validators.maxLength(255)],
    });
  }

  private generateKey(prefix: string, id: string): string {
    const rand =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    return `${prefix}:${id}:${rand}`;
  }

  private showFeedback(message: string) {
    clearTimeout(this.feedbackTimer);
    this.feedback.set(message);
    this.feedbackTimer = setTimeout(() => this.feedback.set(''), 4500);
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
