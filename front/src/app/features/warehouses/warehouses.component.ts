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
  Warehouse,
  WarehouseBranchOption,
  WarehousePage,
  WarehouseQuery,
  WarehouseType,
  WarehousesService,
} from '../../core/services/warehouses.service';
import { settingsBreadcrumbs } from '../settings/settings-directory';

type EditorState =
  | { kind: 'form'; item?: Warehouse }
  | { kind: 'status'; item: Warehouse }
  | { kind: 'discard'; item?: Warehouse };

@Component({
  selector: 'app-warehouses',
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
  templateUrl: './warehouses.component.html',
  styleUrl: './warehouses.component.scss',
})
export class WarehousesComponent implements OnInit, OnDestroy {
  private readonly service = inject(WarehousesService);
  private readonly users = inject(TenantUsersService);
  private readonly fb = inject(FormBuilder);

  readonly breadcrumbs = settingsBreadcrumbs('inventario', {
    label: 'Almacenes',
  });
  readonly pageSizes = [5, 10, 20, 50] as const;

  readonly query = signal<WarehouseQuery>({
    page: 1,
    pageSize: 10,
    search: '',
    status: '',
    type: '',
    branchId: '',
    sort: 'name',
  });
  readonly result = signal<WarehousePage | null>(null);
  readonly branches = signal<WarehouseBranchOption[]>([]);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly canManage = signal(false);
  readonly error = signal('');
  readonly permissionError = signal('');
  readonly editor = signal<EditorState | null>(null);
  readonly formError = signal('');
  readonly codeConflict = signal('');
  readonly feedback = signal('');

  private searchTimer?: ReturnType<typeof setTimeout>;
  private feedbackTimer?: ReturnType<typeof setTimeout>;

  readonly form = this.fb.nonNullable.group({
    branchId: ['', Validators.required],
    code: ['', [Validators.required, Validators.maxLength(30)]],
    name: ['', [Validators.required, Validators.maxLength(100)]],
    type: ['PHYSICAL' as WarehouseType, Validators.required],
    isTransit: [false],
    isDefault: [false],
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
      return state.item.isActive ? 'Desactivar almacén' : 'Activar almacén';
    }
    return state.item ? 'Editar almacén' : 'Nuevo almacén';
  });

  readonly hasFilters = computed(() => {
    const q = this.query();
    return !!(q.search || q.status || q.type || q.branchId);
  });

  async ngOnInit() {
    await Promise.all([this.loadPermissions(), this.loadBranches(), this.load()]);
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

  async loadBranches() {
    try {
      this.branches.set(await this.service.listBranches());
    } catch {
      this.branches.set([]);
    }
  }

  async load() {
    this.loading.set(true);
    this.error.set('');
    try {
      this.result.set(await this.service.list(this.query()));
    } catch (err) {
      this.error.set(this.message(err, 'No se pudieron cargar los almacenes.'));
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
      status: value as WarehouseQuery['status'],
      page: 1,
    });
  }

  filterType(value: string) {
    this.changeQuery({
      type: value as WarehouseQuery['type'],
      page: 1,
    });
  }

  filterBranch(value: string) {
    this.changeQuery({ branchId: value, page: 1 });
  }

  clearFilters() {
    clearTimeout(this.searchTimer);
    this.changeQuery({
      search: '',
      status: '',
      type: '',
      branchId: '',
      page: 1,
    });
  }

  toggleSort(field: 'name' | 'code') {
    const current = this.query().sort;
    const next =
      current === field ? (`-${field}` as const) : (field as 'name' | 'code');
    this.changeQuery({ sort: next, page: 1 });
  }

  changePageSize(value: string) {
    const size = Number(value) as WarehouseQuery['pageSize'];
    this.changeQuery({ pageSize: size, page: 1 });
  }

  changeQuery(patch: Partial<WarehouseQuery>) {
    this.query.update((current) => ({ ...current, ...patch }));
    void this.load();
  }

  actions(item: Warehouse): CxMenuAction[] {
    if (!this.canManage()) return [];
    return [
      { id: 'edit', label: 'Editar' },
      {
        id: 'status',
        label: item.isActive ? 'Desactivar' : 'Activar',
        destructive: item.isActive,
      },
    ];
  }

  selectAction(actionId: string, item: Warehouse) {
    if (actionId === 'edit') {
      this.openForm(item);
    } else if (actionId === 'status') {
      this.formError.set('');
      this.editor.set({ kind: 'status', item });
    }
  }

  openForm(item?: Warehouse) {
    this.formError.set('');
    this.codeConflict.set('');
    const defaultBranchId =
      item?.branchId ?? this.branches()[0]?.id ?? '';
    this.form.reset({
      branchId: defaultBranchId,
      code: item?.code ?? '',
      name: item?.name ?? '',
      type: item?.type ?? 'PHYSICAL',
      isTransit: item?.isTransit ?? false,
      isDefault: item?.isDefault ?? false,
      description: item?.description ?? '',
    });
    this.form.markAsPristine();
    this.editor.set({ kind: 'form', item });
  }

  onTypeChange() {
    if (this.form.controls.type.value === 'PHYSICAL') {
      this.form.controls.isTransit.setValue(false);
    }
  }

  onTransitChange() {
    if (this.form.controls.isTransit.value) {
      this.form.controls.isDefault.setValue(false);
    }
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

  resumeForm(item?: Warehouse) {
    this.editor.set({ kind: 'form', item });
  }

  discardChanges() {
    this.form.markAsPristine();
    this.editor.set(null);
  }

  fieldError(name: 'branchId' | 'code' | 'name' | 'description'): string {
    if (name === 'code' && this.codeConflict()) {
      return this.codeConflict();
    }
    const control = this.form.controls[name];
    if (!control.touched || control.valid) return '';
    if (control.errors?.['required']) {
      return name === 'branchId'
        ? 'Selecciona una sucursal.'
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
          state.item.isActive ? 'Almacén desactivado.' : 'Almacén activado.',
        );
        await this.load();
      } catch (err) {
        this.formError.set(
          this.message(err, 'No se pudo actualizar el estado del almacén.'),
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
      await this.service.save(state.item?.id, {
        branchId: raw.branchId,
        code: raw.code.trim().toUpperCase(),
        name: raw.name.trim(),
        description: raw.description.trim() || null,
        type: raw.type,
        isTransit: raw.type === 'VIRTUAL' ? raw.isTransit : false,
        isDefault: raw.isTransit ? false : raw.isDefault,
      });
      this.form.markAsPristine();
      this.editor.set(null);
      this.showFeedback(
        state.item ? 'Almacén actualizado.' : 'Almacén creado.',
      );
      await this.load();
    } catch (err) {
      const msg = this.message(err, 'No se pudo guardar el almacén.');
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
