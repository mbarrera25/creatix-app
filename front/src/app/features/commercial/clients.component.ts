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
  Client,
  ClientPage,
  ClientQuery,
  ClientsService,
  clientsRoute,
} from '../../core/services/clients.service';
import { TenantUsersService } from '../../core/services/tenant-users.service';
import { homeBreadcrumb } from '../../shared/home-breadcrumb';
import { ClientFormDrawerComponent } from './client-form-drawer.component';
import { CommercialNavComponent } from './commercial-nav.component';

@Component({
  selector: 'app-clients',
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
    CommercialNavComponent,
    ClientFormDrawerComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './clients.component.html',
  styleUrl: './clients.component.scss',
})
export class ClientsComponent implements OnInit, OnDestroy {
  private readonly service = inject(ClientsService);
  private readonly users = inject(TenantUsersService);
  private readonly router = inject(Router);

  readonly breadcrumbs = [homeBreadcrumb, { label: 'Clientes' }];
  readonly clientsPath = clientsRoute;
  readonly pageSizes = [10, 20, 50] as const;

  readonly query = signal<ClientQuery>({
    page: 1,
    pageSize: 10,
    search: '',
    status: '',
    sort: 'name',
  });
  readonly result = signal<ClientPage | null>(null);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly canManage = signal(false);
  readonly error = signal('');
  readonly permissionError = signal('');
  readonly feedback = signal('');

  readonly drawerOpen = signal(false);
  readonly editingClient = signal<Client | null>(null);
  readonly statusTarget = signal<Client | null>(null);
  readonly statusError = signal('');

  private searchTimer?: ReturnType<typeof setTimeout>;
  private feedbackTimer?: ReturnType<typeof setTimeout>;

  readonly summary = computed(() => {
    const page = this.result();
    if (!page || !page.total) return 'Sin resultados';
    const start = (page.page - 1) * page.pageSize + 1;
    const end = Math.min(page.page * page.pageSize, page.total);
    return `Mostrando ${start}–${end} de ${page.total} clientes`;
  });

  readonly hasFilters = computed(() => {
    const q = this.query();
    return q.search.trim().length > 0 || q.status !== '';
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
        'No se pudieron validar los permisos comerciales de tu cuenta.',
      );
    }
  }

  async load() {
    this.loading.set(true);
    this.error.set('');
    try {
      const data = await this.service.list(this.query());
      this.result.set(data);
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
    const status = value === 'active' || value === 'inactive' ? value : '';
    this.changeQuery({ status, page: 1 });
  }

  changePageSize(value: string) {
    const parsed = Number(value);
    const pageSize: 10 | 20 | 50 =
      parsed === 20 || parsed === 50 ? parsed : 10;
    this.changeQuery({ pageSize, page: 1 });
  }

  toggleSort(field: 'name' | 'recent') {
    const current = this.query().sort;
    const next = current === field ? (`-${field}` as const) : field;
    this.changeQuery({ sort: next, page: 1 });
  }

  clearFilters() {
    clearTimeout(this.searchTimer);
    this.changeQuery({ search: '', status: '', page: 1 });
  }

  changeQuery(patch: Partial<ClientQuery>) {
    this.query.update((current) => ({ ...current, ...patch }));
    void this.load();
  }

  openCreate() {
    this.editingClient.set(null);
    this.drawerOpen.set(true);
  }

  openEdit(item: Client) {
    this.editingClient.set(item);
    this.drawerOpen.set(true);
  }

  onClientSaved(saved: Client) {
    const wasEdit = !!this.editingClient();
    this.drawerOpen.set(false);
    this.editingClient.set(null);
    this.notify(
      wasEdit
        ? `Cliente "${saved.fullName}" actualizado.`
        : `Cliente "${saved.fullName}" registrado.`,
    );
    void this.load();
  }

  actions(item: Client): CxMenuAction[] {
    const list: CxMenuAction[] = [{ id: 'view', label: 'Ver ficha' }];
    if (this.canManage()) {
      list.push(
        { id: 'edit', label: 'Editar cliente' },
        {
          id: 'status',
          label: item.isActive ? 'Desactivar' : 'Activar',
          destructive: item.isActive,
        },
      );
    }
    return list;
  }

  selectAction(actionId: string, item: Client) {
    if (actionId === 'view') {
      void this.router.navigate([clientsRoute, item.id]);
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

  async confirmStatusToggle() {
    const target = this.statusTarget();
    if (!target || this.saving()) return;
    this.saving.set(true);
    this.statusError.set('');
    try {
      const updated = await this.service.setStatus(target.id, !target.isActive);
      this.statusTarget.set(null);
      this.notify(
        updated.isActive
          ? `Cliente "${updated.fullName}" activado.`
          : `Cliente "${updated.fullName}" desactivado.`,
      );
      await this.load();
    } catch (error) {
      this.statusError.set(this.messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  pendingSummary(item: Client): string {
    if (!item.pendingBalancesByCurrency.length) return 'Sin saldo';
    return item.pendingBalancesByCurrency
      .map((entry) => `${entry.amount} ${entry.currencyCode}`)
      .join(' · ');
  }

  private notify(message: string) {
    this.feedback.set(message);
    clearTimeout(this.feedbackTimer);
    this.feedbackTimer = setTimeout(() => this.feedback.set(''), 4000);
  }

  private messageOf(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      const msg = error.error?.message;
      if (typeof msg === 'string' && msg) return msg;
      if (error.status === 403) {
        return 'No tienes permisos para consultar clientes de esta empresa.';
      }
    }
    return 'No se pudieron cargar los clientes. Inténtalo nuevamente.';
  }
}
