import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, effect, inject, signal, untracked } from '@angular/core';
import {
  CxActionMenu, CxBadge, CxButton, CxCard, CxDrawer, CxEmptyState, CxMenuAction, CxPagination, CxTable, CxTableToolbar,
} from '@creatix/components';
import { RouterLink } from '@angular/router';
import { TenantUsersService } from '../../core/services/tenant-users.service';
import { ProductConfigurationQuery } from '../../core/services/product-configuration.service';
import { ProductVariant, ProductVariantsService, VariantAxis } from '../../core/services/product-variants.service';
import { ProductDetailComponent } from './product-detail.component';

type Drawer = { kind: 'create' | 'generate' } | { kind: 'view' | 'status'; item: ProductVariant };
const initialQuery: ProductConfigurationQuery = { page: 1, pageSize: 10, search: '', status: '', sort: 'name' };

@Component({
  selector: 'app-product-variants',
  imports: [CxActionMenu, CxBadge, CxButton, CxCard, CxDrawer, CxEmptyState, CxPagination, CxTable, CxTableToolbar, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './product-variants.component.html',
  styleUrl: './product-variants.component.scss',
})
export class ProductVariantsComponent {
  private readonly api = inject(ProductVariantsService);
  private readonly users = inject(TenantUsersService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly product = inject(ProductDetailComponent).product;

  readonly query = signal(initialQuery);
  readonly result = signal<Awaited<ReturnType<ProductVariantsService['variants']>> | null>(null);
  readonly drawer = signal<Drawer | null>(null);
  readonly axes = signal<VariantAxis[] | null>(null);
  readonly preview = signal<Awaited<ReturnType<ProductVariantsService['preview']>> | null>(null);
  readonly selections = signal<Record<string, string>>({});
  readonly checked = signal<ReadonlySet<number>>(new Set());
  readonly canManage = signal(false);
  readonly loading = signal(true);
  readonly optionsLoading = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly formError = signal('');
  readonly feedback = signal('');
  readonly ready = computed(() => {
    const axes = this.axes();
    return !!axes?.length && axes.length <= 24 && axes.every((axis) => !!this.selections()[axis.id]);
  });
  readonly title = computed(() => {
    const state = this.drawer();
    if (state?.kind === 'generate') return 'Generar variantes';
    if (state?.kind === 'create') return 'Nueva variante';
    if (state?.kind === 'status') return (state.item.isActive ? 'Desactivar ' : 'Activar ') + state.item.label;
    return state?.kind === 'view' ? state.item.label : '';
  });
  private scope = 0;
  private request = 0;
  private editorRequest = 0;
  private searchTimer?: ReturnType<typeof setTimeout>;
  private toastTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      ++this.scope;
      clearTimeout(this.searchTimer);
      clearTimeout(this.toastTimer);
    });
    effect(() => {
      const productId = this.product()?.id;
      untracked(() => {
        const scope = ++this.scope;
        this.drawer.set(null);
        this.result.set(null);
        this.query.set(initialQuery);
        this.canManage.set(false);
        this.saving.set(false);
        if (!productId) return;
        void this.users.permissions().then((access) => {
          if (this.current(scope, productId)) this.canManage.set(access.permissions.includes('CATALOGS_MANAGE'));
        }).catch(() => {
          if (this.current(scope, productId)) this.error.set('No se pudieron verificar los permisos.');
        });
        void this.load();
      });
    });
  }

  search(search: string) {
    this.query.update((query) => ({ ...query, search, page: 1 }));
    ++this.request;
    this.loading.set(true);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => void this.load(), 180);
  }

  changeQuery(query: Partial<ProductConfigurationQuery>) {
    this.query.update((previous) => ({ ...previous, ...query }));
    void this.load();
  }

  async load() {
    clearTimeout(this.searchTimer);
    const productId = this.product()?.id;
    if (!productId) return;
    const scope = this.scope;
    const request = ++this.request;
    const current = () => this.current(scope, productId) && request === this.request;
    this.loading.set(true);
    this.error.set('');
    try {
      const result = await this.api.variants(productId, this.query());
      if (current()) {
        this.result.set(result);
        this.query.update((query) => ({ ...query, page: result.page }));
      }
    } catch (error) {
      if (current()) this.error.set(this.message(error, 'No se pudieron cargar las variantes.'));
    } finally {
      if (current()) this.loading.set(false);
    }
  }

  actions(item: ProductVariant): CxMenuAction[] {
    return [
      { id: 'view', label: 'Ver variante', icon: 'M3 12s3-6 9-6 9 6 9 6-3 6-9 6-9-6-9-6Z M12 12h.01' },
      ...(!item.isDefault && this.canManage() ? [{
        id: 'status', label: item.isActive ? 'Desactivar' : 'Activar', destructive: item.isActive,
        icon: item.isActive ? 'M5 5l14 14' : 'm5 12 4 4L19 6',
      }] : []),
    ];
  }

  act(action: string, item: ProductVariant) {
    if (this.loading() || this.saving()) return;
    this.formError.set('');
    if (action === 'view') this.drawer.set({ kind: 'view', item });
    if (action === 'status' && this.canManage()) this.drawer.set({ kind: 'status', item });
  }

  async open(kind: 'create' | 'generate') {
    const productId = this.product()?.id;
    if (!productId || !this.canManage() || this.saving()) return;
    const scope = this.scope;
    const request = ++this.editorRequest;
    const current = () => this.current(scope, productId) && request === this.editorRequest;
    this.drawer.set({ kind });
    this.selections.set({});
    this.checked.set(new Set());
    this.axes.set(null);
    this.preview.set(null);
    this.formError.set('');
    this.optionsLoading.set(true);
    try {
      if (kind === 'create') {
        const axes = await this.api.axes(productId);
        if (current()) this.axes.set(axes);
      } else {
        const preview = await this.api.preview(productId);
        if (current()) this.preview.set(preview);
      }
      if (current()) {
        afterNextRender(() => {
          const drawer = this.host.nativeElement.querySelector('[role=dialog]');
          if (drawer && drawer.ownerDocument.activeElement === drawer) {
            drawer.querySelector<HTMLElement>('[data-drawer-focus]')?.focus();
          }
        }, { injector: this.injector });
      }
    } catch (error) {
      if (current()) this.formError.set(this.message(error, 'No se pudieron cargar las opciones.'));
    } finally {
      if (current()) this.optionsLoading.set(false);
    }
  }

  select(axisId: string, selectionId: string) {
    this.selections.update((previous) => ({ ...previous, [axisId]: selectionId }));
  }

  check(index: number, checked: boolean) {
    this.checked.update((previous) => {
      const next = new Set(previous);
      if (checked) next.add(index);
      else next.delete(index);
      return next;
    });
  }

  close() {
    if (this.saving()) return;
    const dirty = this.drawer()?.kind === 'create' && Object.values(this.selections()).some(Boolean)
      || this.drawer()?.kind === 'generate' && this.checked().size > 0;
    if (dirty && !window.confirm('¿Descartar las selecciones sin guardar?')) return;
    this.drawer.set(null);
    ++this.editorRequest;
  }

  async submit() {
    const state = this.drawer();
    const productId = this.product()?.id;
    if (!state || state.kind === 'view' || !productId || !this.canManage() || this.saving()) return;
    if (state.kind === 'create' && !this.ready() || state.kind === 'generate' && !this.checked().size) return;
    const scope = this.scope;
    this.saving.set(true);
    this.formError.set('');
    try {
      if (state.kind === 'status') {
        await this.api.changeStatus(productId, state.item);
      } else if (state.kind === 'generate') {
        const combinations = this.preview()?.combinations.filter((_, index) => this.checked().has(index)) ?? [];
        await this.api.createBatch(productId, combinations);
      } else {
        await this.api.create(productId, Object.values(this.selections()));
      }
      if (!this.current(scope, productId)) return;
      this.drawer.set(null);
      this.feedback.set('Cambios guardados.');
      clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => this.feedback.set(''), 3500);
      await this.load();
    } catch (error) {
      if (this.current(scope, productId)) this.formError.set(this.message(error, 'No se pudieron guardar los cambios.'));
    } finally {
      if (this.current(scope, productId)) this.saving.set(false);
    }
  }

  private current(scope: number, productId: string) {
    return scope === this.scope && productId === this.product()?.id;
  }

  private message(error: unknown, fallback: string) {
    if (!(error instanceof HttpErrorResponse)) return fallback;
    const message: unknown = error.error?.message;
    return typeof message === 'string' && error.status < 500 ? message : fallback;
  }
}
