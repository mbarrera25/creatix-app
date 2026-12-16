import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked,
} from '@angular/core';
import {
  CxActionMenu, CxBadge, CxButton, CxCard, CxDrawer, CxEmptyState, CxMenuAction,
  CxPagination, CxTable, CxTableToolbar,
} from '@creatix/components';
import {
  ProductImageFields, ProductImageRow, ProductImagesQuery, ProductImagesService,
} from '../../core/services/product-images.service';
import { ProductVariant, ProductVariantsService } from '../../core/services/product-variants.service';
import { TenantUsersService } from '../../core/services/tenant-users.service';
import { ProductDetailComponent } from './product-detail.component';
import { ProductImagePreviewComponent } from './product-image-preview.component';

type Editor = { kind: 'create' }
  | { kind: 'edit'; item: ProductImageRow }
  | { kind: 'view'; item: ProductImageRow }
  | { kind: 'remove'; item: ProductImageRow };
const initialQuery: ProductImagesQuery = { page: 1, pageSize: 10, search: '', scope: '', kind: '', sort: 'order' };
const defaults: ProductImageFields = { name: '', displayOrder: 1, isPrimary: false, variantId: null };
const editAction = { id: 'edit', label: 'Editar imagen', icon: 'm13 6 5 5M4 20l5-1L20 8l-5-5L4 14l0 6Z' };
const removeAction = { id: 'remove', label: 'Quitar imagen', icon: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13', destructive: true };
const viewAction = { id: 'view', label: 'Ver imagen', icon: 'M3 12s3-6 9-6 9 6 9 6-3 6-9 6-9-6-9-6Z M12 12h.01' };

@Component({
  selector: 'app-product-images',
  imports: [
    CxActionMenu, CxBadge, CxButton, CxCard, CxDrawer, CxEmptyState,
    CxPagination, CxTable, CxTableToolbar, ProductImagePreviewComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './product-images.component.html',
  styleUrl: './product-images.component.scss',
})
export class ProductImagesComponent {
  private readonly api = inject(ProductImagesService);
  private readonly variants = inject(ProductVariantsService);
  private readonly users = inject(TenantUsersService);
  readonly product = inject(ProductDetailComponent).product;
  readonly canManage = signal(false);
  readonly query = signal(initialQuery);
  readonly result = signal<Awaited<ReturnType<ProductImagesService['images']>> | null>(null);
  readonly cover = signal<Awaited<ReturnType<ProductImagesService['cover']>> | null>(null);
  readonly editor = signal<Editor | null>(null);
  readonly fields = signal(defaults);
  readonly variantScope = signal(false);
  readonly selectedVariant = signal<{ id: string; label: string } | null>(null);
  readonly file = signal<File | null>(null);
  readonly variantList = signal<ProductVariant[]>([]);
  readonly variantTerm = signal('');
  readonly variantPage = signal(1);
  readonly variantPages = signal(1);
  readonly loadingVariants = signal(false);
  readonly variantError = signal('');
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly formError = signal('');
  readonly feedback = signal('');
  readonly actions = computed<CxMenuAction[]>(() => this.canManage() ? [viewAction, editAction, removeAction] : [viewAction]);
  readonly valid = computed(() => {
    const fields = this.fields();
    return !!fields.name.trim() && Number.isInteger(fields.displayOrder)
      && fields.displayOrder >= 1 && fields.displayOrder <= 9999
      && (!this.variantScope() || !!fields.variantId)
      && (this.editor()?.kind !== 'create' || !!this.file());
  });
  readonly title = computed(() => {
    const state = this.editor();
    if (state?.kind === 'create') return 'Agregar imagen';
    if (state?.kind === 'edit') return 'Editar imagen';
    if (state?.kind === 'remove') return 'Quitar imagen';
    return state?.item.name ?? '';
  });
  private scope = 0;
  private request = 0;
  private coverRequest = 0;
  private variantRequest = 0;
  private listTimer?: ReturnType<typeof setTimeout>;
  private variantsTimer?: ReturnType<typeof setTimeout>;
  private toastTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      ++this.scope;
      clearTimeout(this.listTimer);
      clearTimeout(this.variantsTimer);
      clearTimeout(this.toastTimer);
    });
    effect(() => {
      const productId = this.product()?.id;
      untracked(() => {
        const scope = ++this.scope;
        this.editor.set(null);
        this.result.set(null);
        this.cover.set(null);
        this.query.set(initialQuery);
        this.canManage.set(false);
        this.saving.set(false);
        this.feedback.set('');
        if (!productId) return;
        void this.users.permissions().then((access) => {
          if (this.current(scope, productId)) this.canManage.set(access.permissions.includes('CATALOGS_MANAGE'));
        }).catch(() => {
          if (this.current(scope, productId)) this.canManage.set(false);
        });
        void this.load();
        void this.loadCover();
      });
    });
  }

  changeQuery(query: Partial<ProductImagesQuery>) {
    this.query.update((old) => ({ ...old, ...query }));
    void this.load();
  }

  search(search: string) {
    this.query.update((query) => ({ ...query, search, page: 1 }));
    ++this.request;
    this.loading.set(true);
    clearTimeout(this.listTimer);
    this.listTimer = setTimeout(() => void this.load(), 180);
  }

  async load() {
    clearTimeout(this.listTimer);
    const id = this.product()?.id;
    if (!id) return;
    const scope = this.scope;
    const request = ++this.request;
    const current = () => this.current(scope, id) && request === this.request;
    this.loading.set(true);
    this.error.set('');
    try {
      const result = await this.api.images(id, this.query());
      if (current()) {
        this.result.set(result);
        this.query.update((query) => ({ ...query, page: result.page }));
      }
    } catch (error) {
      if (current()) this.error.set(this.message(error, 'No se pudieron cargar las imágenes.'));
    } finally {
      if (current()) this.loading.set(false);
    }
  }

  open(kind: 'create' | 'edit' | 'view' | 'remove', item?: ProductImageRow) {
    if (this.saving() || (kind !== 'view' && !this.canManage())) return;
    if (kind === 'create' && !this.product()?.isActive) return;
    if (kind !== 'create' && !item) return;
    this.formError.set('');
    this.file.set(null);
    this.fields.set(item ? {
      name: item.name, displayOrder: item.displayOrder, isPrimary: item.isPrimary, variantId: item.variantId,
    } : defaults);
    this.variantScope.set(!!item?.variantId);
    this.selectedVariant.set(item?.variantId ? { id: item.variantId, label: item.variantLabel ?? 'Variante asociada' } : null);
    this.variantList.set([]);
    this.variantTerm.set('');
    this.variantError.set('');
    this.editor.set(kind === 'create' ? { kind } : { kind, item: item! });
    if (kind === 'edit' && this.variantScope()) void this.loadVariants(1);
  }

  close() {
    if (this.saving()) return;
    const state = this.editor();
    if (state?.kind === 'create' || state?.kind === 'edit') {
      const previous = state.kind === 'edit' ? state.item : defaults;
      const fields = this.fields();
      const dirty = this.file() || fields.name !== previous.name || fields.displayOrder !== previous.displayOrder
        || fields.isPrimary !== previous.isPrimary || fields.variantId !== previous.variantId
        || this.variantScope() !== !!previous.variantId;
      if (dirty && !window.confirm('¿Descartar los cambios sin guardar?')) return;
    }
    this.resetEditor();
  }

  setVariantScope(selected: boolean) {
    this.variantScope.set(selected);
    this.chooseVariant('');
    if (selected) void this.loadVariants(1);
  }

  chooseVariant(id: string) {
    const selected = this.variantList().find((variant) => variant.id === id)
      ?? (this.selectedVariant()?.id === id ? this.selectedVariant() : null);
    this.selectedVariant.set(selected ?? null);
    this.updateFields({ variantId: selected?.id ?? null });
  }

  selectAction(action: string, item: ProductImageRow) {
    if (action === 'edit' || action === 'view' || action === 'remove') this.open(action, item);
  }

  updateFields(fields: Partial<ProductImageFields>) {
    this.fields.update((current) => ({ ...current, ...fields }));
  }

  chooseFile(input: HTMLInputElement) {
    const file = input.files?.item(0) ?? null;
    this.formError.set('');
    if (file && file.size > 5 * 1024 * 1024) {
      this.formError.set('La imagen supera el máximo de 5 MiB.');
      input.value = '';
      this.file.set(null);
      return;
    }
    this.file.set(file);
  }

  searchVariants(term: string) {
    this.variantTerm.set(term);
    ++this.variantRequest;
    this.loadingVariants.set(true);
    clearTimeout(this.variantsTimer);
    this.variantsTimer = setTimeout(() => void this.loadVariants(1), 180);
  }

  async loadVariants(page: number) {
    clearTimeout(this.variantsTimer);
    const id = this.product()?.id;
    if (!id) return;
    const scope = this.scope;
    const request = ++this.variantRequest;
    const current = () => this.current(scope, id) && request === this.variantRequest;
    this.variantError.set('');
    this.loadingVariants.set(true);
    try {
      const result = await this.variants.variants(id, {
        page, pageSize: 10, status: 'active', search: this.variantTerm(), sort: 'name',
      });
      if (current()) {
        this.variantList.set(result.items);
        this.variantPage.set(result.page);
        this.variantPages.set(result.totalPages);
      }
    } catch (error) {
      if (current()) this.variantError.set(this.message(error, 'No se pudieron cargar las variantes.'));
    } finally {
      if (current()) this.loadingVariants.set(false);
    }
  }

  async submit() {
    const id = this.product()?.id;
    const state = this.editor();
    if (!id || !state || state.kind === 'view' || !this.canManage() || this.saving()) return;
    if (state.kind !== 'remove' && !this.valid()) return;
    const scope = this.scope;
    this.saving.set(true);
    this.formError.set('');
    try {
      if (state.kind === 'create') await this.api.upload(id, this.fields(), this.file()!);
      else if (state.kind === 'edit') await this.api.update(id, state.item.id, this.fields());
      else await this.api.remove(id, state.item.id);
      if (!this.current(scope, id)) return;
      this.resetEditor();
      this.feedback.set(state.kind === 'remove' ? 'Imagen quitada.' : 'Imagen guardada.');
      clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => this.feedback.set(''), 3500);
      await Promise.all([this.load(), this.loadCover()]);
    } catch (error) {
      if (this.current(scope, id)) this.formError.set(this.message(error, 'No se pudo completar la operación.'));
    } finally {
      if (this.current(scope, id)) this.saving.set(false);
    }
  }

  private async loadCover() {
    const id = this.product()?.id;
    if (!id) return;
    const scope = this.scope;
    const request = ++this.coverRequest;
    try {
      const cover = await this.api.cover(id);
      if (this.current(scope, id) && request === this.coverRequest) this.cover.set(cover);
    } catch {
      if (this.current(scope, id) && request === this.coverRequest) this.cover.set(null);
    }
  }

  private resetEditor() {
    ++this.variantRequest;
    clearTimeout(this.variantsTimer);
    this.editor.set(null);
    this.file.set(null);
  }

  private current(scope: number, productId: string) {
    return this.scope === scope && this.product()?.id === productId;
  }

  private message(error: unknown, fallback: string) {
    if (!(error instanceof HttpErrorResponse)) return fallback;
    if (error.status === 413) return 'La imagen supera el máximo de 5 MiB.';
    const message = error.error?.message;
    return typeof message === 'string' ? message : fallback;
  }
}
