import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import {
  CxActionMenu, CxBadge, CxButton, CxCard, CxDrawer, CxEmptyState, CxMenuAction, CxPagination,
  CxStatCard, CxTable, CxTableToolbar,
} from '@creatix/components';
import { ProductConfigurationQuery } from '../../core/services/product-configuration.service';
import {
  ProductIdentifier, ProductIdentifierPage, ProductIdentifiersService, SkuPattern, SkuPreview,
} from '../../core/services/product-identifiers.service';
import { TenantUsersService } from '../../core/services/tenant-users.service';
import { ProductDetailComponent } from './product-detail.component';

type Drawer = { kind: 'edit'; item: ProductIdentifier } | { kind: 'generate' };
const initialQuery: ProductConfigurationQuery = { page: 1, pageSize: 10, search: '', status: '', sort: 'name' };
const initialPattern: SkuPattern = { prefix: '', format: 'VALUES' };
const editActions: CxMenuAction[] = [{
  id: 'edit', label: 'Editar identificadores', icon: 'm15 5 4 4M4 20l5-.9L21 7l-4-4L5 15Z',
}];

@Component({
  selector: 'app-product-identifiers',
  imports: [
    CxActionMenu, CxBadge, CxButton, CxCard, CxDrawer, CxEmptyState, CxPagination, CxStatCard,
    CxTable, CxTableToolbar,
  ],
  templateUrl: './product-identifiers.component.html',
  styleUrl: './product-identifiers.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductIdentifiersComponent {
  private readonly api = inject(ProductIdentifiersService);
  private readonly users = inject(TenantUsersService);
  readonly product = inject(ProductDetailComponent).product;
  readonly query = signal(initialQuery);
  readonly result = signal<ProductIdentifierPage | null>(null);
  readonly drawer = signal<Drawer | null>(null);
  readonly codes = signal({ sku: '', barcode: '' });
  readonly pattern = signal(initialPattern);
  readonly preview = signal<SkuPreview | null>(null);
  readonly checked = signal<ReadonlySet<string>>(new Set());
  readonly actions = editActions;
  readonly canManage = signal(false);
  readonly loading = signal(true);
  readonly previewLoading = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly formError = signal('');
  readonly feedback = signal('');
  readonly dirtyCodes = computed(() => {
    const state = this.drawer();
    return state?.kind === 'edit' &&
      (this.codes().sku !== (state.item.sku ?? '') || this.codes().barcode !== (state.item.barcode ?? ''));
  });
  readonly title = computed(() => {
    const state = this.drawer();
    return state?.kind === 'edit' ? 'Editar identificadores de ' + state.item.label : 'Generar SKU faltantes';
  });

  private scope = 0;
  private request = 0;
  private previewRequest = 0;
  private searchTimer?: ReturnType<typeof setTimeout>;
  private toastTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      ++this.scope;
      clearTimeout(this.searchTimer);
      clearTimeout(this.toastTimer);
    });
    effect(() => {
      const id = this.product()?.id;
      untracked(() => {
        const scope = ++this.scope;
        this.drawer.set(null);
        this.canManage.set(false);
        this.result.set(null);
        this.query.set(initialQuery);
        this.feedback.set('');
        this.saving.set(false);
        this.previewLoading.set(false);
        clearTimeout(this.toastTimer);
        clearTimeout(this.searchTimer);
        if (!id) return;
        void this.users.permissions().then(({ permissions }) => {
          if (this.current(scope, id)) this.canManage.set(permissions.includes('CATALOGS_MANAGE'));
        }).catch(() => {
          if (this.current(scope, id)) this.canManage.set(false);
        });
        void this.load();
      });
    });
  }

  changeQuery(patch: Partial<ProductConfigurationQuery>, debounce = false) {
    this.query.update((current) => ({ ...current, ...patch }));
    if (!debounce) {
      void this.load();
      return;
    }
    ++this.request;
    this.loading.set(true);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => void this.load(), 200);
  }

  async load() {
    clearTimeout(this.searchTimer);
    const id = this.product()?.id;
    if (!id) return;
    const scope = this.scope;
    const request = ++this.request;
    const current = () => this.current(scope, id) && this.request === request;
    this.loading.set(true);
    this.error.set('');
    try {
      const result = await this.api.identifiers(id, this.query());
      if (current()) {
        this.result.set(result);
        this.query.update((query) => ({ ...query, page: result.page }));
      }
    } catch (error) {
      if (current()) this.error.set(this.message(error, 'No se pudieron cargar los identificadores.'));
    } finally {
      if (current()) this.loading.set(false);
    }
  }

  edit(item: ProductIdentifier) {
    if (!this.canManage() || !this.product()?.isActive || !item.isActive || this.loading() || this.saving()) return;
    this.codes.set({ sku: item.sku ?? '', barcode: item.barcode ?? '' });
    this.formError.set('');
    this.drawer.set({ kind: 'edit', item });
  }

  openGeneration() {
    if (!this.canManage() || !this.product()?.isActive || this.loading() || this.saving()) return;
    this.setPattern(initialPattern);
    this.drawer.set({ kind: 'generate' });
  }

  setCode(key: 'sku' | 'barcode', value: string) {
    this.codes.update((fields) => ({ ...fields, [key]: value }));
  }

  setPattern(patch: Partial<SkuPattern>) {
    this.pattern.update((pattern) => ({ ...pattern, ...patch }));
    this.preview.set(null);
    this.checked.set(new Set());
    this.formError.set('');
  }

  async previewGeneration() {
    const id = this.product()?.id;
    if (!id || this.drawer()?.kind !== 'generate' || this.previewLoading() || this.saving()) return;
    const scope = this.scope;
    const request = ++this.previewRequest;
    const current = () => this.current(scope, id) && request === this.previewRequest;
    this.setPattern({});
    this.previewLoading.set(true);
    try {
      const preview = await this.api.preview(id, this.pattern());
      if (current()) this.preview.set(preview);
    } catch (error) {
      if (current()) this.formError.set(this.message(error, 'No se pudo generar la vista previa.'));
    } finally {
      if (current()) this.previewLoading.set(false);
    }
  }

  check(id: string, selected: boolean) {
    this.checked.update((previous) => {
      const next = new Set(previous);
      if (selected) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  close() {
    if (this.saving()) return;
    const dirtyGeneration = this.drawer()?.kind === 'generate' && (
      this.checked().size > 0 || !!this.pattern().prefix || this.pattern().format !== initialPattern.format
    );
    if ((this.dirtyCodes() || dirtyGeneration) && !window.confirm('¿Descartar los cambios sin guardar?')) return;
    ++this.previewRequest;
    this.previewLoading.set(false);
    this.drawer.set(null);
  }

  async save() {
    const state = this.drawer();
    const id = this.product()?.id;
    if (!state || !id || !this.canManage() || this.saving()) return;
    const fields = this.codes();
    if (state.kind === 'edit') {
      if (!this.dirtyCodes()) return;
      const clearsSku = state.item.sku && !fields.sku.trim();
      const clearsBarcode = state.item.barcode && !fields.barcode.trim();
      if ((clearsSku || clearsBarcode) && !window.confirm('¿Retirar el identificador? Su valor quedará reservado para esta variante.')) return;
    } else if (!this.checked().size || this.previewLoading()) return;
    const scope = this.scope;
    this.saving.set(true);
    this.formError.set('');
    try {
      let feedback = 'Identificadores guardados.';
      if (state.kind === 'edit') {
        await this.api.updateIdentifiers(id, state.item.variantId, fields);
      } else {
        const selections = this.preview()?.items
          .filter((row) => row.available && this.checked().has(row.variantId))
          .map(({ variantId, sku }) => ({ variantId, sku })) ?? [];
        const { applied } = await this.api.apply(id, this.pattern(), selections);
        feedback = applied === 1 ? 'SKU generado.' : `${applied} SKU generados.`;
      }
      if (!this.current(scope, id)) return;
      this.drawer.set(null);
      this.feedback.set(feedback);
      clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => this.feedback.set(''), 3500);
      await this.load();
    } catch (error) {
      if (this.current(scope, id)) this.formError.set(this.message(error, 'No se pudieron guardar los identificadores.'));
    } finally {
      if (this.current(scope, id)) this.saving.set(false);
    }
  }

  private current(scope: number, id: string) {
    return scope === this.scope && this.product()?.id === id;
  }

  private message(error: unknown, fallback: string) {
    if (!(error instanceof HttpErrorResponse) || error.status >= 500) return fallback;
    const message: unknown = error.error?.message;
    if (typeof message === 'string') return message;
    if (Array.isArray(message) && message.every((item) => typeof item === 'string')) return message.join(' ');
    return fallback;
  }
}
