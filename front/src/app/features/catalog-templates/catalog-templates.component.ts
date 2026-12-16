import { DatePipe, KeyValuePipe } from '@angular/common';
import { settingsBreadcrumbs } from '../settings/settings-directory';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import {
  CxActionMenu, CxBadge, CxBreadcrumb, CxButton, CxCard, CxDrawer, CxEmptyState, CxPageHeader,
  CxPagination, CxStatCard, CxTable, CxTableToolbar,
} from '@creatix/components';
import { AuthService } from '../../core/services/auth.service';
import {
  ApplicationDetail, ApplicationPage, ApplicationRow, CatalogTemplatesApi, HistoryQuery, TemplateCard,
  TemplateCatalog, TemplateDetail, TemplateList, TemplatePreview, catalogLabels, results,
} from '../../core/services/catalog-templates.service';
import { TenantUsersService } from '../../core/services/tenant-users.service';

const initialQuery: HistoryQuery = { page: 1, pageSize: 10, search: '', status: '', from: '', to: '' };
type Drawer = { kind: 'template'; card: TemplateCard; detail?: TemplateDetail } |
  { kind: 'application'; row: ApplicationRow; detail?: ApplicationDetail };

@Component({
  selector: 'app-catalog-templates',
  imports: [
    DatePipe, KeyValuePipe, CxActionMenu, CxBadge, CxBreadcrumb, CxButton, CxCard, CxDrawer, CxEmptyState, CxPageHeader,
    CxPagination, CxStatCard, CxTable, CxTableToolbar,
  ],
  templateUrl: './catalog-templates.component.html',
  styleUrl: './catalog-templates.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CatalogTemplatesComponent {
  private readonly auth = inject(AuthService);
  private readonly api = inject(CatalogTemplatesApi);
  private readonly users = inject(TenantUsersService);
  private readonly tenantId = computed(() => this.auth.tenant()?.id);
  private scope = 0;
  private listRequest = 0;
  private historyRequest = 0;
  private drawerRequest = 0;
  private previewRequest = 0;
  private searchTimer?: ReturnType<typeof setTimeout>;
  private toastTimer?: ReturnType<typeof setTimeout>;

  readonly templates = signal<TemplateList | null>(null);
  readonly history = signal<ApplicationPage | null>(null);
  readonly query = signal(initialQuery);
  readonly listError = signal('');
  readonly historyError = signal('');
  readonly historyLoading = signal(false);
  readonly canManage = signal(false);
  readonly permissionError = signal('');
  readonly drawer = signal<Drawer | null>(null);
  readonly drawerError = signal('');
  readonly selected = signal<TemplateCatalog[]>([]);
  readonly preview = signal<TemplatePreview | null>(null);
  readonly planByKey = computed(() => new Map(this.preview()?.items.map((item) => [item.stableItemKey, item])));
  readonly previewLoading = signal(false);
  readonly confirm = signal(false);
  readonly saving = signal(false);
  readonly feedback = signal('');
  readonly canApply = computed(() => this.canManage() && this.selected().length > 0 &&
    this.preview()?.pendingDependencies.length === 0 && !this.previewLoading() && !this.saving());
  readonly historySummary = computed(() => {
    const history = this.history();
    if (!history?.total) return '0 aplicaciones';
    const start = (history.page - 1) * history.pageSize + 1;
    return `${start}–${start + history.items.length - 1} de ${history.total} aplicaciones`;
  });
  readonly groups = computed(() => {
    const drawer = this.drawer();
    if (drawer?.kind !== 'template' || !drawer.detail) return [];
    const detail = drawer.detail;
    return detail.catalogTypes.map((type) => ({ type, items: detail.items.filter((item) => item.catalogType === type) }));
  });

  readonly catalogLabels = catalogLabels;
  readonly resultLabels = results;
  readonly resultOptions = Object.entries(results);
  readonly actions = [{ id: 'detail', label: 'Ver detalle' }];
  readonly pageSizes = [5, 10, 20, 50];
  readonly states = {
    NOT_APPLIED: 'No aplicada', PARTIAL: 'Aplicada parcialmente', COMPLETE: 'Completa', UPDATE_AVAILABLE: 'Actualización disponible',
  };
  readonly itemStates = {
    NEW: 'Nuevo', EXISTING: 'Existente', PROVISIONED: 'Aprovisionado', CONFLICT: 'Conflicto',
    DEPENDENCY: 'Dependencia pendiente', CREATED: 'Creado', ROLLED_BACK: 'Sin crear',
  };
  readonly types: Partial<Record<string, string>> = {
    TEXT: 'Texto', SELECT: 'Selección', COLOR: 'Color', MEASURE: 'Medida',
    CANCELLATION: 'Cancelación', RETURN: 'Devolución', SOLID: 'Sólido',
  };
  readonly icons: Partial<Record<string, string>> = { TEXTIL: '▧', SUBLIMACION: '◈', PAPELERIA: '▤', ARTESANAL: '✧', GENERAL: '◇' };
  readonly breadcrumbs = settingsBreadcrumbs('plantillas', { label: 'Inicialización de catálogos empresariales' });

  constructor() {
    effect(() => {
      const tenant = this.tenantId();
      untracked(() => this.reset(tenant));
    });
    inject(DestroyRef).onDestroy(() => {
      this.scope++;
      clearTimeout(this.searchTimer);
      clearTimeout(this.toastTimer);
    });
  }

  private reset(tenant?: string) {
    const scope = ++this.scope;
    clearTimeout(this.searchTimer);
    clearTimeout(this.toastTimer);
    this.saving.set(false);
    this.confirm.set(false);
    this.close();
    this.feedback.set('');
    this.templates.set(null);
    this.history.set(null);
    this.historyError.set('');
    this.historyLoading.set(false);
    this.query.set(initialQuery);
    this.canManage.set(false);
    this.permissionError.set('');
    if (!tenant) {
      this.listError.set('Selecciona una empresa activa.');
      return;
    }
    void this.loadTemplates();
    void this.loadHistory();
    void this.users.permissions().then(({ permissions }) => {
      if (this.current(scope, tenant)) this.canManage.set(permissions.includes('CATALOGS_MANAGE'));
    }).catch(() => {
      if (this.current(scope, tenant)) this.permissionError.set('No fue posible verificar los permisos.');
    });
  }

  private current(scope: number, tenant?: string) {
    return scope === this.scope && tenant === this.tenantId();
  }

  async loadTemplates() {
    const scope = this.scope;
    const tenant = this.tenantId();
    if (!tenant) return;
    const request = ++this.listRequest;
    this.listError.set('');
    try {
      const list = await this.api.list();
      if (this.current(scope, tenant) && request === this.listRequest) this.templates.set(list);
    } catch (error) {
      if (this.current(scope, tenant) && request === this.listRequest) this.listError.set(this.message(error));
    }
  }

  async loadHistory() {
    const scope = this.scope;
    const tenant = this.tenantId();
    if (!tenant) return;
    const request = ++this.historyRequest;
    const current = () => this.current(scope, tenant) && request === this.historyRequest;
    this.historyLoading.set(true);
    this.historyError.set('');
    try {
      const page = await this.api.history(this.query());
      if (current()) this.history.set(page);
    } catch (error) {
      if (current()) this.historyError.set(this.message(error));
    } finally {
      if (current()) this.historyLoading.set(false);
    }
  }

  filter(changes: Partial<HistoryQuery>, delay = false) {
    clearTimeout(this.searchTimer);
    this.query.update((query) => ({ ...query, page: 1, ...changes }));
    if (delay) {
      this.historyRequest++;
      this.searchTimer = setTimeout(() => void this.loadHistory(), 250);
    } else {
      void this.loadHistory();
    }
  }

  clearFilters() {
    const { search, status, from, to } = initialQuery;
    this.filter({ search, status, from, to });
  }

  async openTemplate(card: TemplateCard) {
    const scope = this.scope;
    const tenant = this.tenantId();
    const request = ++this.drawerRequest;
    this.previewRequest++;
    this.selected.set([]);
    this.drawer.set({ kind: 'template', card });
    this.drawerError.set('');
    this.preview.set(null);
    try {
      const detail = await this.api.detail(card.id);
      if (!this.current(scope, tenant) || request !== this.drawerRequest) return;
      this.drawer.set({ kind: 'template', card: detail, detail });
      this.selected.set(detail.catalogTypes);
      await this.refreshPreview();
    } catch (error) {
      if (this.current(scope, tenant) && request === this.drawerRequest) this.drawerError.set(this.message(error));
    }
  }

  async openApplication(row: ApplicationRow) {
    const scope = this.scope;
    const tenant = this.tenantId();
    const request = ++this.drawerRequest;
    this.drawer.set({ kind: 'application', row });
    this.drawerError.set('');
    try {
      const detail = await this.api.application(row.id);
      if (this.current(scope, tenant) && request === this.drawerRequest) this.drawer.set({ kind: 'application', row, detail });
    } catch (error) {
      if (this.current(scope, tenant) && request === this.drawerRequest) this.drawerError.set(this.message(error));
    }
  }

  toggle(type: TemplateCatalog, checked: boolean) {
    this.selected.update((selection) => checked ? [...selection, type] : selection.filter((value) => value !== type));
    void this.refreshPreview();
  }

  toggleAll() {
    this.selected.set(this.selected().length === this.groups().length ? [] : this.groups().map(({ type }) => type));
    void this.refreshPreview();
  }

  async refreshPreview() {
    const drawer = this.drawer();
    if (drawer?.kind !== 'template' || !drawer.detail) return;
    const scope = this.scope;
    const tenant = this.tenantId();
    const request = ++this.previewRequest;
    const current = () => this.current(scope, tenant) && request === this.previewRequest;
    this.preview.set(null);
    this.drawerError.set('');
    const selection = this.selected();
    this.previewLoading.set(selection.length > 0);
    if (!selection.length) return;
    try {
      const preview = await this.api.preview(drawer.detail, selection);
      if (current()) this.preview.set(preview);
    } catch (error) {
      if (current()) this.drawerError.set(this.message(error));
    } finally {
      if (current()) this.previewLoading.set(false);
    }
  }

  async apply() {
    const drawer = this.drawer();
    if (!this.canApply() || !this.confirm() || drawer?.kind !== 'template') return;
    const scope = this.scope;
    const tenant = this.tenantId();
    this.saving.set(true);
    this.drawerError.set('');
    try {
      const result = await this.api.apply(drawer.card, this.selected());
      if (!this.current(scope, tenant)) return;
      this.saving.set(false);
      this.confirm.set(false);
      this.close();
      this.showFeedback(`${results[result.status]}. ${result.createdItems} creados, ${result.skippedItems} omitidos, ${result.conflictingItems} conflictos.`,
      );
      this.filter({ page: 1 });
      void this.loadTemplates();
      if (result.status === 'FAILED') {
        this.drawer.set({ kind: 'application', row: result, detail: result });
      }
    } catch (error) {
      if (!this.current(scope, tenant)) return;
      this.confirm.set(false);
      this.preview.set(null);
      this.drawerError.set(this.message(error));
    } finally {
      if (this.current(scope, tenant)) this.saving.set(false);
    }
  }

  close() {
    if (this.saving()) return;
    if (this.confirm()) {
      this.confirm.set(false);
      return;
    }
    this.drawerRequest++;
    this.previewRequest++;
    this.drawer.set(null);
    this.selected.set([]);
    this.preview.set(null);
    this.previewLoading.set(false);
  }

  private showFeedback(message: string) {
    clearTimeout(this.toastTimer);
    this.feedback.set(message);
    this.toastTimer = setTimeout(() => this.feedback.set(''), 5500);
  }

  private message(error: unknown) {
    const message = error instanceof HttpErrorResponse ? error.error?.message : undefined;
    return typeof message === 'string' ? message : 'No fue posible completar la solicitud. Vuelve a intentarlo.';
  }
}
