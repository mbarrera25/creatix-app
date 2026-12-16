import { HttpErrorResponse } from '@angular/common/http';
import { settingsBreadcrumbs } from '../settings/settings-directory';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import {
  CxActionMenu, CxBadge, CxBreadcrumb, CxCard, CxDrawer, CxEmptyState, CxInput, CxMenuAction,
  CxPageHeader, CxPagination, CxStatCard, CxTable, CxTableToolbar,
} from '@creatix/components';
import { AuthService } from '../../core/services/auth.service';
import { CatalogPage } from '../../core/services/catalog-page';
import {
  AttributeValue, AttributeValuesPage, ListedAttributeValue, ProductAttributesService,
  ValueAttribute, ValueMoveDirection, ValueStatusFilter, productAttributeTypes,
} from '../../core/services/product-attributes.service';
import { TenantUsersService } from '../../core/services/tenant-users.service';

type Editor = { kind: 'form'; item?: AttributeValue } | { kind: 'status'; item: AttributeValue };
const maxOrder = 2_147_483_647;

@Component({
  selector: 'app-product-attribute-values',
  imports: [
    ReactiveFormsModule, CxActionMenu, CxBadge, CxBreadcrumb, CxCard, CxDrawer, CxEmptyState, CxInput,
    CxPageHeader, CxPagination, CxStatCard, CxTable, CxTableToolbar,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './product-attribute-values.component.html',
  styleUrl: './product-attribute-values.component.scss',
})
export class ProductAttributeValuesComponent {
  private readonly api = inject(ProductAttributesService);
  private readonly users = inject(TenantUsersService);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly tenantId = computed(() => this.auth.tenant()?.id);
  private firstTenant = true;
  private scope = 0;
  private attributeRequest = 0;
  private valueRequest = 0;
  private requestedAttributePage = 1;
  private requestedValuePage = 1;
  private feedbackTimer?: ReturnType<typeof setTimeout>;
  private attributeSearchTimer?: ReturnType<typeof setTimeout>;
  private valueSearchTimer?: ReturnType<typeof setTimeout>;

  readonly breadcrumbs = settingsBreadcrumbs('productos',
    { label: 'Atributos', route: '/configuracion/catalogos/productos/atributos' },
    { label: 'Valores' },
  );
  readonly labels = productAttributeTypes;
  readonly maxOrder = maxOrder;
  readonly attributes = signal<CatalogPage<ValueAttribute> | null>(null);
  readonly values = signal<AttributeValuesPage | null>(null);
  readonly selectedId = signal<string | null>(null);
  readonly attributeSearch = signal('');
  readonly valueSearch = signal('');
  readonly valueStatus = signal<ValueStatusFilter>('');
  readonly attributesLoading = signal(true);
  readonly valuesLoading = signal(false);
  readonly attributesError = signal('');
  readonly valuesError = signal('');
  readonly feedback = signal('');
  readonly mutationError = signal('');
  readonly formError = signal('');
  readonly canManage = signal(false);
  readonly saving = signal(false);
  readonly editor = signal<Editor | null>(null);
  readonly canWrite = computed(() => this.canManage() && this.values()?.attribute.isActive === true);

  readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(80)]],
    code: ['', [Validators.required, Validators.maxLength(20)]],
    description: ['', Validators.maxLength(500)],
    displayOrder: this.fb.control<number | null>(1, [Validators.required, Validators.min(1), Validators.max(maxOrder)]),
    isActive: ['true'],
  });
  readonly title = computed(() => {
    const editor = this.editor();
    if (!editor) return '';
    if (editor.kind === 'status') return `${editor.item.isActive ? 'Desactivar' : 'Activar'} ${editor.item.name}`;
    return editor.item ? 'Editar valor' : 'Nuevo valor';
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      ++this.scope;
      this.clearTimers();
    });
    effect(() => {
      const tenantId = this.tenantId();
      untracked(() => this.loadTenant(tenantId));
    });
  }

  searchAttributes(search: string) {
    this.attributeSearch.set(search);
    this.attributesLoading.set(true);
    ++this.attributeRequest;
    clearTimeout(this.attributeSearchTimer);
    this.attributeSearchTimer = setTimeout(() => void this.loadAttributes(1), 180);
  }

  searchValues(search: string) {
    this.valueSearch.set(search);
    this.valuesLoading.set(true);
    ++this.valueRequest;
    clearTimeout(this.valueSearchTimer);
    this.valueSearchTimer = setTimeout(() => void this.loadValues(1), 180);
  }

  filterValues(status: string) {
    this.valueStatus.set(status === 'active' || status === 'inactive' ? status : '');
    void this.loadValues(1);
  }

  selectAttribute(id: string) {
    if (this.selectedId() === id || this.saving()) return;
    this.selectedId.set(id);
    this.values.set(null);
    this.editor.set(null);
    this.valueSearch.set('');
    this.valueStatus.set('');
    this.mutationError.set('');
    this.feedback.set('');
    void this.loadValues(1);
  }

  async loadAttributes(page: number, selectedId?: string) {
    clearTimeout(this.attributeSearchTimer);
    this.requestedAttributePage = page;
    const scope = this.scope;
    const tenantId = this.tenantId();
    const request = ++this.attributeRequest;
    const current = () => this.isCurrent(scope, tenantId) && request === this.attributeRequest;
    this.attributesLoading.set(true);
    this.attributesError.set('');
    try {
      if (!tenantId) {
        this.attributesError.set('Selecciona una empresa activa para consultar sus atributos.');
        return;
      }
      const result = await this.api.listValueAttributes(page, this.attributeSearch(), selectedId);
      if (!current()) return;
      this.attributes.set(result);
      if (!this.selectedId() && result.items.length) this.selectAttribute(result.items[0].id);
    } catch (error) {
      if (current()) this.attributesError.set(this.message(error, 'No fue posible cargar los atributos.'));
    } finally {
      if (current()) this.attributesLoading.set(false);
    }
  }

  async loadValues(page: number) {
    clearTimeout(this.valueSearchTimer);
    const id = this.selectedId();
    if (!id) return;
    this.requestedValuePage = page;
    const scope = this.scope;
    const tenantId = this.tenantId();
    const request = ++this.valueRequest;
    const current = () => this.isCurrent(scope, tenantId) && request === this.valueRequest;
    this.valuesLoading.set(true);
    this.valuesError.set('');
    try {
      const result = await this.api.listValues(id, page, this.valueSearch(), this.valueStatus());
      if (current()) this.values.set(result);
    } catch (error) {
      if (current()) this.valuesError.set(this.message(error, 'No fue posible cargar los valores.'));
    } finally {
      if (current()) this.valuesLoading.set(false);
    }
  }

  retryAttributes() {
    void this.loadAttributes(this.requestedAttributePage);
  }

  retryValues() {
    void this.loadValues(this.requestedValuePage);
  }

  pageCount(page: CatalogPage<unknown>) {
    return Math.max(1, Math.ceil(page.total / page.pageSize));
  }

  summary(page: CatalogPage<unknown>, label: 'atributo' | 'valor') {
    const start = (page.page - 1) * page.pageSize;
    if (page.total === 1) return `1 de 1 ${label}`;
    const plural = label === 'atributo' ? 'atributos' : 'valores';
    return page.total ? `${start + 1}–${start + page.items.length} de ${page.total} ${plural}` : `0 ${plural}`;
  }

  actions(item: AttributeValue): CxMenuAction[] {
    return [
      { id: 'edit', label: 'Editar', icon: 'm14 5 5 5M4 20l4-1L21 6l-4-4L4 15z' },
      {
        id: 'status', label: item.isActive ? 'Desactivar' : 'Activar', separatorBefore: true, destructive: item.isActive,
        icon: item.isActive ? 'M5 5l14 14m-7-16a9 9 0 1 0 0 18 9 9 0 0 0 0-18' : 'm5 12 4 4L19 6',
      },
    ];
  }

  selectAction(action: string, item: AttributeValue) {
    if (!this.canWrite() || this.saving() || this.valuesLoading()) return;
    if (action === 'edit') this.openForm(item);
    if (action === 'status') {
      this.formError.set('');
      this.editor.set({ kind: 'status', item });
    }
  }

  openForm(item?: AttributeValue) {
    const values = this.values();
    if (!values || !this.canWrite() || this.saving() || this.valuesLoading()) return;
    this.form.reset({
      name: item?.name ?? '', code: item?.code ?? '', description: item?.description ?? '',
      displayOrder: item?.displayOrder ?? Math.min(values.stats.maxOrder + 1, maxOrder),
      isActive: String(item?.isActive ?? true),
    });
    this.formError.set('');
    this.editor.set({ kind: 'form', item });
  }

  close() {
    if (!this.saving()) this.editor.set(null);
  }

  submit() {
    const editor = this.editor();
    const id = this.selectedId();
    if (!editor || !id || !this.canWrite() || this.saving()) return;
    const { displayOrder, isActive, ...fields } = this.form.getRawValue();
    if (editor.kind === 'form' && (this.form.invalid || displayOrder === null || !Number.isInteger(displayOrder) ||
      !fields.name.trim() || !fields.code.trim())) {
      this.formError.set('Completa el nombre y el código e indica un orden entero válido.');
      return;
    }
    this.formError.set('');
    void this.mutate(async () => {
      if (editor.kind === 'status') {
        const value = await this.api.setValueStatus(id, editor.item.id, !editor.item.isActive);
        return value.isActive ? 'Valor activado.' : 'Valor desactivado.';
      }
      if (displayOrder === null) return '';
      await this.api.saveValue(id, editor.item?.id, { ...fields, displayOrder, isActive: isActive === 'true' });
      return 'Valor guardado.';
    }, { editor: true, refreshAttributes: editor.kind === 'form' && !editor.item });
  }

  move(item: ListedAttributeValue, direction: ValueMoveDirection) {
    const id = this.selectedId();
    if (!id || !this.canWrite() || this.saving() || this.valuesLoading()) return;
    void this.mutate(async () => {
      const { moved } = await this.api.moveValue(id, item.id, direction);
      return moved ? 'Orden actualizado.' : '';
    });
  }

  private async mutate(operation: () => Promise<string>, options?: { editor: boolean; refreshAttributes: boolean }) {
    const scope = this.scope;
    const tenantId = this.tenantId();
    this.saving.set(true);
    this.mutationError.set('');
    this.feedback.set('');
    try {
      const message = await operation();
      if (!this.isCurrent(scope, tenantId)) return;
      this.editor.set(null);
      this.feedback.set(message);
      clearTimeout(this.feedbackTimer);
      this.feedbackTimer = setTimeout(() => this.feedback.set(''), 3500);
      await Promise.all([
        this.loadValues(this.values()?.page ?? 1),
        options?.refreshAttributes && this.loadAttributes(this.attributes()?.page ?? 1),
      ]);
    } catch (error) {
      if (this.isCurrent(scope, tenantId)) {
        (options?.editor ? this.formError : this.mutationError).set(this.message(error, 'No fue posible guardar el cambio.'));
      }
    } finally {
      if (this.isCurrent(scope, tenantId)) this.saving.set(false);
    }
  }

  private loadTenant(tenantId: string | undefined) {
    const scope = ++this.scope;
    this.clearTimers();
    this.attributes.set(null);
    this.values.set(null);
    this.selectedId.set(null);
    this.valuesError.set('');
    this.valuesLoading.set(false);
    this.attributeSearch.set('');
    this.valueSearch.set('');
    this.valueStatus.set('');
    this.editor.set(null);
    this.canManage.set(false);
    this.saving.set(false);
    this.feedback.set('');
    this.mutationError.set('');
    const requestedId = this.firstTenant ? this.route.snapshot.queryParamMap.get('attributeId') : null;
    const selectedId = requestedId && /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(requestedId) ? requestedId : undefined;
    if (tenantId) {
      this.firstTenant = false;
      if (selectedId) this.selectAttribute(selectedId);
      void this.users.permissions().then((access) => {
        if (this.isCurrent(scope, tenantId)) this.canManage.set(access.permissions.includes('CATALOGS_MANAGE'));
      }).catch(() => {
        if (this.isCurrent(scope, tenantId)) this.mutationError.set('No fue posible verificar los permisos. Recarga la página.');
      });
    }
    void this.loadAttributes(1, selectedId);
  }

  private clearTimers() {
    clearTimeout(this.attributeSearchTimer);
    clearTimeout(this.valueSearchTimer);
    clearTimeout(this.feedbackTimer);
  }

  private isCurrent(scope: number, tenantId: string | undefined) {
    return this.scope === scope && this.tenantId() === tenantId;
  }

  private message(error: unknown, fallback: string) {
    if (!(error instanceof HttpErrorResponse)) return fallback;
    if (error.status === 401) return 'Tu sesión expiró. Vuelve a iniciar sesión.';
    if (error.status === 403) return 'Tu rol no tiene permiso para realizar esta operación de catálogos.';
    if (error.status < 500 && typeof error.error?.message === 'string') return error.error.message;
    return fallback;
  }
}
