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
import {
  CxActionMenu,
  CxBadge,
  CxBreadcrumb,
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
import { TenantUsersService } from '../../core/services/tenant-users.service';
import {
  WarehouseLocation,
  WarehouseLocationPage,
  WarehouseLocationQuery,
  WarehouseLocationsService,
} from '../../core/services/warehouse-locations.service';
import { Warehouse } from '../../core/services/warehouses.service';
import { settingsBreadcrumbs } from '../settings/settings-directory';

type EditorState =
  | { kind: 'form'; item?: WarehouseLocation }
  | { kind: 'status'; item: WarehouseLocation }
  | { kind: 'discard'; item?: WarehouseLocation };

@Component({
  selector: 'app-warehouse-locations',
  imports: [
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
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './warehouse-locations.component.html',
  styleUrl: './warehouse-locations.component.scss',
})
export class WarehouseLocationsComponent implements OnInit, OnDestroy {
  private readonly service = inject(WarehouseLocationsService);
  private readonly users = inject(TenantUsersService);
  private readonly fb = inject(FormBuilder);

  readonly breadcrumbs = settingsBreadcrumbs('inventario', {
    label: 'Ubicaciones',
  });
  readonly pageSizes = [5, 10, 20, 50] as const;

  readonly query = signal<WarehouseLocationQuery>({
    page: 1,
    pageSize: 10,
    search: '',
    status: '',
    warehouseId: '',
    sort: 'code',
  });
  readonly result = signal<WarehouseLocationPage | null>(null);
  readonly warehouses = signal<Warehouse[]>([]);
  readonly parentCandidates = signal<WarehouseLocation[]>([]);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly canManage = signal(false);
  readonly error = signal('');
  readonly editor = signal<EditorState | null>(null);
  readonly formError = signal('');
  readonly codeConflict = signal('');
  readonly feedback = signal('');

  private searchTimer?: ReturnType<typeof setTimeout>;
  private feedbackTimer?: ReturnType<typeof setTimeout>;

  readonly form = this.fb.nonNullable.group({
    warehouseId: ['', Validators.required],
    parentId: [''],
    code: ['', [Validators.required, Validators.maxLength(30)]],
    name: ['', [Validators.required, Validators.maxLength(100)]],
    description: ['', Validators.maxLength(255)],
  });

  readonly summary = computed(() => {
    const page = this.result();
    if (!page || !page.total) return 'Sin resultados';
    const start = (page.page - 1) * page.pageSize + 1;
    const end = Math.min(page.page * page.pageSize, page.total);
    return `Mostrando ${start}-${end} de ${page.total}`;
  });

  readonly drawerTitle = computed(() => {
    const state = this.editor();
    if (!state) return '';
    if (state.kind === 'discard') return 'Descartar cambios';
    if (state.kind === 'status') {
      return state.item.isActive ? 'Desactivar ubicación' : 'Activar ubicación';
    }
    return state.item ? 'Editar ubicación' : 'Nueva ubicación';
  });

  readonly hasFilters = computed(() => {
    const q = this.query();
    return !!(q.search || q.status || q.warehouseId);
  });

  readonly filteredParentCandidates = computed(() => {
    const state = this.editor();
    const editingId = state?.kind === 'form' ? state.item?.id : undefined;
    return this.parentCandidates().filter((loc) => loc.id !== editingId);
  });

  async ngOnInit() {
    await Promise.all([
      this.loadPermissions(),
      this.loadWarehouses(),
      this.load(),
    ]);
  }

  ngOnDestroy() {
    clearTimeout(this.searchTimer);
    clearTimeout(this.feedbackTimer);
  }

  async loadPermissions() {
    try {
      const access = await this.users.permissions();
      this.canManage.set(access.permissions.includes('CATALOGS_MANAGE'));
    } catch {
      this.canManage.set(false);
    }
  }

  async loadWarehouses() {
    try {
      this.warehouses.set(await this.service.listAllActiveWarehouses());
    } catch {
      this.warehouses.set([]);
    }
  }

  async loadParentCandidates(warehouseId: string) {
    if (!warehouseId) {
      this.parentCandidates.set([]);
      return;
    }
    try {
      this.parentCandidates.set(
        await this.service.listWarehouseLocations(warehouseId),
      );
    } catch {
      this.parentCandidates.set([]);
    }
  }

  async load() {
    this.loading.set(true);
    this.error.set('');
    try {
      this.result.set(await this.service.list(this.query()));
    } catch (err) {
      this.error.set(
        this.message(err, 'No se pudieron cargar las ubicaciones.'),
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

  filterWarehouse(value: string) {
    this.changeQuery({ warehouseId: value, page: 1 });
  }

  filterStatus(value: string) {
    this.changeQuery({
      status: value as WarehouseLocationQuery['status'],
      page: 1,
    });
  }

  clearFilters() {
    clearTimeout(this.searchTimer);
    this.changeQuery({
      search: '',
      status: '',
      warehouseId: '',
      page: 1,
    });
  }

  toggleSort(field: 'code' | 'name') {
    const current = this.query().sort;
    const next =
      current === field ? (`-${field}` as const) : (field as 'code' | 'name');
    this.changeQuery({ sort: next, page: 1 });
  }

  changePageSize(value: string) {
    const size = Number(value) as WarehouseLocationQuery['pageSize'];
    this.changeQuery({ pageSize: size, page: 1 });
  }

  changeQuery(patch: Partial<WarehouseLocationQuery>) {
    this.query.update((current) => ({ ...current, ...patch }));
    void this.load();
  }

  actions(item: WarehouseLocation): CxMenuAction[] {
    if (!this.canManage()) return [];
    const list: CxMenuAction[] = [{ id: 'edit', label: 'Editar' }];
    if (!item.isDefault) {
      list.push({
        id: 'status',
        label: item.isActive ? 'Desactivar' : 'Activar',
        separatorBefore: true,
        destructive: item.isActive,
      });
    }
    return list;
  }

  selectAction(actionId: string, item: WarehouseLocation) {
    if (actionId === 'edit') {
      void this.openForm(item);
    } else if (actionId === 'status') {
      this.formError.set('');
      this.editor.set({ kind: 'status', item });
    }
  }

  async openForm(item?: WarehouseLocation) {
    this.formError.set('');
    this.codeConflict.set('');
    const defaultWarehouseId =
      item?.warehouseId ??
      this.query().warehouseId ??
      this.warehouses()[0]?.id ??
      '';

    this.form.reset({
      warehouseId: defaultWarehouseId,
      parentId: item?.parentId ?? '',
      code: item?.code ?? '',
      name: item?.name ?? '',
      description: item?.description ?? '',
    });

    if (item) {
      this.form.controls.warehouseId.disable();
    } else {
      this.form.controls.warehouseId.enable();
    }

    if (item?.isDefault) {
      this.form.controls.code.disable();
      this.form.controls.parentId.disable();
    } else {
      this.form.controls.code.enable();
      this.form.controls.parentId.enable();
    }

    this.form.markAsPristine();
    this.editor.set({ kind: 'form', item });
    await this.loadParentCandidates(defaultWarehouseId);
  }

  async onWarehouseChange() {
    const warehouseId = this.form.controls.warehouseId.value;
    this.form.controls.parentId.setValue('');
    await this.loadParentCandidates(warehouseId);
  }

  requestClose() {
    if (this.saving()) return;
    const state = this.editor();
    if (state?.kind === 'form' && this.form.dirty) {
      this.editor.set({ kind: 'discard', item: state.item });
      return;
    }
    this.editor.set(null);
  }

  resumeForm(item?: WarehouseLocation) {
    this.editor.set({ kind: 'form', item });
  }

  discardChanges() {
    this.form.markAsPristine();
    this.editor.set(null);
  }

  fieldError(name: 'warehouseId' | 'code' | 'name' | 'description'): string {
    if (name === 'code' && this.codeConflict()) {
      return this.codeConflict();
    }
    const control = this.form.controls[name];
    if (!control.touched || control.valid) return '';
    if (control.errors?.['required']) {
      return name === 'warehouseId'
        ? 'Selecciona un almacén.'
        : 'Este campo es obligatorio.';
    }
    if (control.errors?.['maxlength']) {
      return 'Supera la longitud máxima permitida.';
    }
    return 'Valor no válido.';
  }

  async submit() {
    const state = this.editor();
    if (!state || this.saving()) return;

    if (state.kind === 'status') {
      this.saving.set(true);
      this.formError.set('');
      try {
        await this.service.setStatus(state.item.id, !state.item.isActive);
        this.editor.set(null);
        this.showFeedback(
          state.item.isActive ? 'Ubicación desactivada.' : 'Ubicación activada.',
        );
        await this.load();
      } catch (err) {
        this.formError.set(
          this.message(err, 'No se pudo actualizar el estado de la ubicación.'),
        );
      } finally {
        this.saving.set(false);
      }
      return;
    }

    if (state.kind !== 'form') return;
    this.form.markAllAsTouched();
    if (this.form.invalid) return;

    const raw = this.form.getRawValue();
    this.saving.set(true);
    this.formError.set('');
    this.codeConflict.set('');
    try {
      if (state.item) {
        await this.service.update(state.item.id, {
          parentId: raw.parentId || null,
          code: raw.code.trim().toUpperCase(),
          name: raw.name.trim(),
          description: raw.description.trim() || null,
        });
      } else {
        await this.service.create({
          warehouseId: raw.warehouseId,
          parentId: raw.parentId || null,
          code: raw.code.trim().toUpperCase(),
          name: raw.name.trim(),
          description: raw.description.trim() || null,
        });
      }
      this.form.markAsPristine();
      this.editor.set(null);
      this.showFeedback(
        state.item ? 'Ubicación actualizada.' : 'Ubicación creada.',
      );
      await this.load();
    } catch (err) {
      const msg = this.message(err, 'No se pudo guardar la ubicación.');
      if (err instanceof HttpErrorResponse && err.status === 409) {
        this.codeConflict.set(msg);
      } else {
        this.formError.set(msg);
      }
    } finally {
      this.saving.set(false);
    }
  }

  private showFeedback(message: string) {
    clearTimeout(this.feedbackTimer);
    this.feedback.set(message);
    this.feedbackTimer = setTimeout(() => this.feedback.set(''), 4000);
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
