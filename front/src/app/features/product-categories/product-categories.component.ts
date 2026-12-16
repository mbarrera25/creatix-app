import { HttpErrorResponse } from '@angular/common/http';
import { settingsBreadcrumbs } from '../settings/settings-directory';
import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  CxActionMenu, CxBadge, CxBreadcrumb, CxCard, CxDrawer, CxEmptyState, CxInput, CxMenuAction, CxPageHeader,
  CxPagination, CxStatCard, CxTable, CxTableToolbar,
} from '@creatix/components';
import { AuthService } from '../../core/services/auth.service';
import { CategoryIcon, ProductCategoriesService, ProductCategory } from '../../core/services/product-categories.service';
import { TenantUsersService } from '../../core/services/tenant-users.service';

interface CategoryGroup {
  parent: ProductCategory;
  children: ProductCategory[];
  childCount: number;
}

type CategoryDrawer = { kind: 'form'; item: ProductCategory | null } | { kind: 'status'; item: ProductCategory };
type StatusFilter = '' | 'active' | 'inactive';

const pageSize = 10;
const managePermission = 'CATALOGS_MANAGE';
const categoryIcons: Record<CategoryIcon, string> = {
  folder: 'M3 6h7l2 3h9v10H3z',
  layers: 'm12 3 9 5-9 5-9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5',
  box: 'm3 7 9-5 9 5v10l-9 5-9-5Zm0 0 9 5 9-5m-9 5v10',
  tag: 'M20 13l-7 7L3 10V3h7zM7 7h.01',
};
const normalize = (text: string) => text.trim().replace(/\s+/g, ' ').toLocaleLowerCase('es');

@Component({
  selector: 'app-product-categories',
  imports: [
    ReactiveFormsModule, NgTemplateOutlet, CxActionMenu, CxBadge, CxBreadcrumb, CxCard, CxDrawer, CxEmptyState, CxInput,
    CxPageHeader, CxPagination, CxStatCard, CxTable, CxTableToolbar,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './product-categories.component.html',
  styleUrl: './product-categories.component.scss',
})
export class ProductCategoriesComponent {
  private readonly auth = inject(AuthService);
  private readonly api = inject(ProductCategoriesService);
  private readonly users = inject(TenantUsersService);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly data = signal<ProductCategory[]>([]);
  private readonly permissions = signal<string[]>([]);
  private readonly tenantId = computed(() => this.auth.tenant()?.id);
  private scope = 0;
  private feedbackTimer?: ReturnType<typeof setTimeout>;

  readonly breadcrumbs = settingsBreadcrumbs('productos', { label: 'Categorías' });
  readonly icons = categoryIcons;
  readonly loading = signal(true);
  readonly error = signal('');
  readonly feedback = signal('');
  readonly drawer = signal<CategoryDrawer | null>(null);
  readonly formError = signal('');
  readonly saving = signal(false);
  readonly search = signal('');
  readonly filter = signal<StatusFilter>('');
  readonly collapsed = signal<ReadonlySet<string>>(new Set());
  readonly page = signal(1);
  readonly canManage = computed(() => this.permissions().includes(managePermission));
  readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(80)]],
    code: ['', [Validators.required, Validators.maxLength(20)]],
    parentId: [''],
    description: ['', Validators.maxLength(500)],
    icon: this.fb.control<CategoryIcon | ''>(''),
    sortOrder: [0, [Validators.required, Validators.min(0), Validators.max(999), Validators.pattern(/^\d+$/)]],
    isActive: ['true'],
  });

  private readonly groups = computed(() => {
    const categories = this.data();
    const childrenByParent = new Map<string, ProductCategory[]>();
    for (const category of categories) {
      if (category.parentId) {
        const children = childrenByParent.get(category.parentId) ?? [];
        children.push(category);
        childrenByParent.set(category.parentId, children);
      }
    }
    return categories.filter((category) => !category.parentId).map((parent): CategoryGroup => {
      const children = childrenByParent.get(parent.id) ?? [];
      return { parent, children, childCount: children.length };
    });
  });

  readonly counts = computed(() => ({
    roots: this.groups().length,
    children: this.data().length - this.groups().length,
    active: this.data().filter((item) => item.isActive).length,
    total: this.data().length,
  }));
  readonly filteredGroups = computed(() => {
    const query = normalize(this.search());
    const status = this.filter();
    const statusMatches = (item: ProductCategory) => !status || item.isActive === (status === 'active');
    const textMatches = (item: ProductCategory) => !query || normalize(`${item.name} ${item.code}`).includes(query);

    return this.groups().flatMap((group) => {
      const parentTextMatches = textMatches(group.parent);
      const children = group.children.filter((child) => statusMatches(child) &&
        (textMatches(child) || Boolean(query && parentTextMatches)));
      return (parentTextMatches && statusMatches(group.parent)) || children.length ? [{ ...group, children }] : [];
    });
  });
  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.filteredGroups().length / pageSize)));
  readonly visibleGroups = computed(() => this.filteredGroups().slice((this.page() - 1) * pageSize, this.page() * pageSize));
  readonly visibleCount = computed(() => this.visibleGroups().reduce((count, group) =>
    count + 1 + (this.collapsed().has(group.parent.id) ? 0 : group.children.length), 0));
  readonly expandable = computed(() => this.filteredGroups().filter((group) => group.children.length));
  readonly hasCollapsed = computed(() => this.expandable().some((group) => this.collapsed().has(group.parent.id)));
  readonly parentLocked = computed(() => {
    const entry = this.drawer();
    return entry?.kind === 'form' && this.groups().some((group) => group.parent.id === entry.item?.id && group.childCount);
  });
  readonly parentOptions = computed(() => {
    const entry = this.drawer();
    const item = entry?.kind === 'form' ? entry.item : null;
    return this.groups().map((group) => group.parent)
      .filter((parent) => parent.id !== item?.id && (parent.isActive || parent.id === item?.parentId));
  });
  readonly drawerTitle = signal('');

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      ++this.scope;
      clearTimeout(this.feedbackTimer);
    });
    effect(() => {
      const tenantId = this.tenantId();
      untracked(() => void this.loadTenant(tenantId));
    });
  }

  changeSearch(value: string) {
    this.search.set(value);
    this.resetView();
  }

  changeFilter(value: string) {
    this.filter.set(value === 'active' || value === 'inactive' ? value : '');
    this.resetView();
  }

  toggleGroup(id: string) {
    const collapsed = new Set(this.collapsed());
    if (collapsed.has(id)) collapsed.delete(id);
    else collapsed.add(id);
    this.collapsed.set(collapsed);
  }

  toggleAll() {
    this.collapsed.set(this.hasCollapsed() ? new Set() : new Set(this.expandable().map((group) => group.parent.id)));
  }

  menuActions(item: ProductCategory): CxMenuAction[] {
    return [
      { id: 'edit', label: 'Editar', icon: 'm14 5 5 5M4 20l4-1L21 6l-4-4L4 15z' },
      { id: 'add', label: 'Agregar subcategoría', icon: 'M12 5v14M5 12h14', hidden: !!item.parentId || !item.isActive },
      {
        id: 'status', label: item.isActive ? 'Desactivar' : 'Activar', destructive: item.isActive,
        separatorBefore: true, icon: item.isActive ? 'M5 5l14 14m-7-16a9 9 0 1 0 0 18 9 9 0 0 0 0-18' : 'm5 12 4 4L19 6',
      },
    ];
  }

  selectAction(action: string, item: ProductCategory) {
    if (!this.canManage()) return;
    if (action === 'edit') this.openForm(item);
    if (action === 'add') this.openForm(null, item.id);
    if (action === 'status') {
      this.openDrawer({ kind: 'status', item }, item.isActive ? 'Desactivar categoría' : 'Activar categoría');
    }
  }

  openForm(item: ProductCategory | null = null, parentId?: string) {
    if (!this.canManage()) return;
    this.form.reset({
      name: item?.name ?? '',
      code: item?.code ?? '',
      parentId: item?.parentId ?? parentId ?? '',
      description: item?.description ?? '',
      icon: item?.icon ?? '',
      sortOrder: item?.sortOrder ?? 0,
      isActive: String(item?.isActive ?? true),
    });
    if (this.groups().some((group) => group.parent.id === item?.id && group.childCount)) {
      this.form.controls.parentId.disable();
    } else {
      this.form.controls.parentId.enable();
    }
    this.openDrawer({ kind: 'form', item }, item ? 'Editar categoría' : parentId ? 'Nueva subcategoría' : 'Nueva categoría');
  }

  iconPath(icon: CategoryIcon | null) {
    return this.icons[icon ?? 'folder'] ?? this.icons.folder;
  }

  closeDrawer() {
    if (!this.saving()) this.drawer.set(null);
  }

  async submit() {
    const entry = this.drawer();
    if (!entry || !this.canManage() || this.saving()) return;
    const fields = this.form.getRawValue();
    if (entry.kind === 'form' && (this.form.invalid || !fields.name.trim() || !fields.code.trim())) {
      this.formError.set('Completa el nombre y el código e indica un orden entre 0 y 999.');
      return;
    }

    const scope = this.scope;
    const tenantId = this.tenantId();
    this.saving.set(true);
    this.formError.set('');
    try {
      if (entry.kind === 'status') {
        await this.api.setStatus(entry.item.id, !entry.item.isActive);
      } else {
        await this.api.save(entry.item?.id ?? null, {
          ...fields,
          parentId: fields.parentId || null,
          icon: fields.icon || null,
          isActive: fields.isActive === 'true',
        });
      }
    } catch (error) {
      if (this.isCurrent(scope, tenantId)) {
        this.formError.set(this.message(error, 'No fue posible guardar la categoría.'));
        this.saving.set(false);
      }
      return;
    }
    if (!this.isCurrent(scope, tenantId)) return;
    this.drawer.set(null);
    this.feedback.set(entry.kind === 'status'
      ? entry.item.isActive ? 'Categoría desactivada.' : 'Categoría activada.'
      : 'Categoría guardada.');
    clearTimeout(this.feedbackTimer);
    this.feedbackTimer = setTimeout(() => this.feedback.set(''), 4000);
    try {
      const items = await this.api.list();
      if (this.isCurrent(scope, tenantId)) {
        this.data.set(items);
        this.page.update((page) => Math.min(page, this.totalPages()));
      }
    } catch (error) {
      if (this.isCurrent(scope, tenantId)) this.error.set(this.message(error, 'No fue posible actualizar el listado.'));
    } finally {
      if (this.isCurrent(scope, tenantId)) this.saving.set(false);
    }
  }

  retry() {
    void this.loadTenant(this.tenantId());
  }

  private resetView() {
    this.collapsed.set(new Set());
    this.page.set(1);
  }

  private openDrawer(entry: CategoryDrawer, title: string) {
    this.formError.set('');
    this.feedback.set('');
    this.drawerTitle.set(title);
    this.drawer.set(entry);
  }

  private async loadTenant(tenantId: string | undefined) {
    const scope = ++this.scope;
    this.loading.set(true);
    this.error.set('');
    this.feedback.set('');
    this.permissions.set([]);
    this.data.set([]);
    this.drawer.set(null);
    this.saving.set(false);
    this.search.set('');
    this.filter.set('');
    this.resetView();
    try {
      if (!tenantId) {
        this.error.set('Selecciona una empresa activa para consultar su catálogo.');
        return;
      }
      const [items, access] = await Promise.all([this.api.list(), this.users.permissions()]);
      if (this.isCurrent(scope, tenantId)) {
        this.data.set(items);
        this.permissions.set(access.permissions);
      }
    } catch (error) {
      if (this.isCurrent(scope, tenantId)) this.error.set(this.message(error, 'No fue posible cargar las categorías.'));
    } finally {
      if (this.isCurrent(scope, tenantId)) this.loading.set(false);
    }
  }

  private isCurrent(scope: number, tenantId: string | undefined) {
    return scope === this.scope && tenantId === this.tenantId();
  }

  private message(error: unknown, fallback: string): string {
    if (!(error instanceof HttpErrorResponse)) return fallback;
    if (error.status === 401) return 'Tu sesión expiró. Vuelve a iniciar sesión.';
    if (error.status === 403) return 'Tu rol no tiene permiso para realizar esta operación de catálogos.';
    const message: unknown = error.error?.message;
    if (typeof message === 'string' && error.status < 500) return message;
    if (Array.isArray(message) && error.status === 400) return 'Revisa los datos del formulario.';
    return fallback;
  }
}
