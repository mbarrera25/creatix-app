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
import { Router, RouterLink } from '@angular/router';
import {
  CxActionMenu,
  CxBadge,
  CxBreadcrumb,
  CxButton,
  CxCard,
  CxDrawer,
  CxEmptyState,
  CxMenuAction,
  CxPageHeader,
  CxPagination,
  CxStatCard,
  CxTable,
  CxTableToolbar,
} from '@creatix/components';
import {
  Supplier,
  SupplierPage,
  SupplierPersonType,
  SupplierQuery,
  SuppliersService,
  suppliersRoute,
} from '../../core/services/suppliers.service';
import { TenantUsersService } from '../../core/services/tenant-users.service';
import { homeBreadcrumb } from '../../shared/home-breadcrumb';
import { PurchasingNavComponent } from './purchasing-nav.component';
import { SupplierFormDrawerComponent } from './supplier-form-drawer.component';

@Component({
  selector: 'app-suppliers',
  imports: [
    RouterLink,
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
    PurchasingNavComponent,
    SupplierFormDrawerComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './suppliers.component.html',
  styleUrl: './suppliers.component.scss',
})
export class SuppliersComponent implements OnInit, OnDestroy {
  private readonly service = inject(SuppliersService);
  private readonly users = inject(TenantUsersService);
  private readonly router = inject(Router);

  readonly breadcrumbs = [
    homeBreadcrumb,
    { label: 'Compras y gastos', route: suppliersRoute },
    { label: 'Proveedores' },
  ];
  readonly suppliersPath = suppliersRoute;
  readonly pageSizes = [5, 10, 20, 50] as const;

  readonly query = signal<SupplierQuery>({
    page: 1,
    pageSize: 10,
    search: '',
    status: 'all',
    personType: 'all',
    sort: 'name',
  });
  readonly result = signal<SupplierPage | null>(null);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly canManage = signal(false);
  readonly error = signal('');
  readonly permissionError = signal('');
  readonly feedback = signal('');

  readonly formDrawerOpen = signal(false);
  readonly editingSupplier = signal<Supplier | null>(null);
  readonly statusTarget = signal<Supplier | null>(null);
  readonly statusError = signal('');

  private searchTimer?: ReturnType<typeof setTimeout>;
  private feedbackTimer?: ReturnType<typeof setTimeout>;

  readonly summary = computed(() => {
    const page = this.result();
    if (!page || !page.total) return 'Sin resultados';
    const start = (page.page - 1) * page.pageSize + 1;
    const end = Math.min(page.page * page.pageSize, page.total);
    return `Mostrando ${start}–${end} de ${page.total} proveedores`;
  });

  readonly hasFilters = computed(() => {
    const q = this.query();
    return (
      q.search.trim().length > 0 ||
      q.status !== 'all' ||
      q.personType !== 'all' ||
      q.sort !== 'name'
    );
  });

  ngOnInit() {
    void this.loadPermissions();
    void this.load();
  }

  ngOnDestroy() {
    clearTimeout(this.searchTimer);
    clearTimeout(this.feedbackTimer);
  }

  async loadPermissions() {
    try {
      const access = await this.users.permissions();
      this.canManage.set(access.permissions.includes('OPERATIONS_MANAGE'));
    } catch {
      this.canManage.set(false);
      this.permissionError.set(
        'No se pudieron validar los permisos de tu cuenta.',
      );
    }
  }

  async load() {
    this.loading.set(true);
    this.error.set('');
    try {
      const page = await this.service.list(this.query());
      this.result.set(page);
    } catch (error) {
      this.error.set(this.messageOf(error));
    } finally {
      this.loading.set(false);
    }
  }

  search(value: string) {
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      this.changeQuery({ search: value, page: 1 });
    }, 280);
  }

  filterStatus(value: string) {
    const status: SupplierQuery['status'] =
      value === 'active' || value === 'inactive' ? value : 'all';
    this.changeQuery({ status, page: 1 });
  }

  filterPersonType(value: string) {
    const personType: SupplierQuery['personType'] =
      value === 'NATURAL' || value === 'LEGAL'
        ? (value as SupplierPersonType)
        : 'all';
    this.changeQuery({ personType, page: 1 });
  }

  changeSort(value: string) {
    const valid: SupplierQuery['sort'][] = ['name', '-name', 'recent', '-recent'];
    const sort = valid.includes(value as SupplierQuery['sort'])
      ? (value as SupplierQuery['sort'])
      : 'name';
    this.changeQuery({ sort, page: 1 });
  }

  changePageSize(value: string) {
    const parsed = Number(value);
    const pageSize: 5 | 10 | 20 | 50 =
      parsed === 5 || parsed === 20 || parsed === 50 ? parsed : 10;
    this.changeQuery({ pageSize, page: 1 });
  }

  clearFilters() {
    clearTimeout(this.searchTimer);
    this.changeQuery({
      search: '',
      status: 'all',
      personType: 'all',
      sort: 'name',
      page: 1,
    });
  }

  changeQuery(patch: Partial<SupplierQuery>) {
    this.query.update((current) => ({ ...current, ...patch }));
    void this.load();
  }

  openCreate() {
    this.editingSupplier.set(null);
    this.formDrawerOpen.set(true);
  }

  openEdit(item: Supplier) {
    this.editingSupplier.set(item);
    this.formDrawerOpen.set(true);
  }

  onSupplierSaved(saved: Supplier) {
    const wasEdit = !!this.editingSupplier();
    this.formDrawerOpen.set(false);
    this.editingSupplier.set(null);
    this.notify(
      wasEdit
        ? `Proveedor "${saved.name}" actualizado.`
        : `Proveedor "${saved.name}" registrado.`,
    );
    void this.load();
  }

  actions(item: Supplier): CxMenuAction[] {
    const list: CxMenuAction[] = [{ id: 'detail', label: 'Ver ficha y contactos' }];
    if (!this.canManage()) return list;
    list.push({ id: 'edit', label: 'Editar proveedor' });
    list.push({
      id: 'status',
      label: item.isActive ? 'Desactivar proveedor' : 'Activar proveedor',
      destructive: item.isActive,
    });
    return list;
  }

  selectAction(actionId: string, item: Supplier) {
    if (actionId === 'detail') {
      void this.router.navigate([suppliersRoute, item.id]);
      return;
    }
    if (actionId === 'edit') {
      this.openEdit(item);
      return;
    }
    if (actionId === 'status') {
      this.statusError.set('');
      this.statusTarget.set(item);
    }
  }

  async confirmStatus() {
    const target = this.statusTarget();
    if (!target || this.saving()) return;
    this.saving.set(true);
    this.statusError.set('');
    try {
      const updated = await this.service.setStatus(target.id, !target.isActive);
      this.statusTarget.set(null);
      this.notify(
        updated.isActive
          ? `Proveedor "${updated.name}" activado.`
          : `Proveedor "${updated.name}" desactivado conservando su historial.`,
      );
      await this.load();
    } catch (error) {
      this.statusError.set(this.messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  personTypeLabel(type: SupplierPersonType): string {
    return type === 'LEGAL' ? 'Jurídica' : 'Natural';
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
      if (error.status === 403) {
        return 'No tienes permisos para consultar proveedores en esta empresa.';
      }
    }
    return 'No se pudieron consultar los proveedores.';
  }
}
