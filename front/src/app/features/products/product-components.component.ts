import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import {
  CxActionMenu, CxBadge, CxButton, CxCard, CxDrawer, CxEmptyState, CxMenuAction, CxPagination, CxStatCard,
  CxTable, CxTableToolbar,
} from '@creatix/components';
import { CatalogRecordPage } from '../../core/services/catalog-records-api';
import { ComponentPage, ComponentUnit, KitComponent, ProductComponentsService } from '../../core/services/product-components.service';
import { ProductConfigurationQuery } from '../../core/services/product-configuration.service';
import { ProductVariant, ProductVariantsService } from '../../core/services/product-variants.service';
import { Product, ProductsService } from '../../core/services/products.service';
import { TenantUsersService } from '../../core/services/tenant-users.service';
import { ProductDetailComponent } from './product-detail.component';

type Drawer = { kind: 'create' } | { kind: 'edit'; item: KitComponent } | { kind: 'status'; item: KitComponent };
const initialQuery: ProductConfigurationQuery = { page: 1, pageSize: 10, search: '', status: '', sort: 'name' };

@Component({
  selector: 'app-product-components',
  imports: [CxActionMenu, CxBadge, CxButton, CxCard, CxDrawer, CxEmptyState, CxPagination, CxStatCard, CxTable, CxTableToolbar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './product-components.component.html',
  styleUrl: './product-components.component.scss',
})
export class ProductComponentsComponent {
  private readonly api = inject(ProductComponentsService);
  private readonly products = inject(ProductsService);
  private readonly variantsApi = inject(ProductVariantsService);
  private readonly users = inject(TenantUsersService);
  private readonly product = inject(ProductDetailComponent).product;
  readonly kit = computed(() => this.product()?.type === 'KIT');
  readonly activeKit = computed(() => this.kit() && !!this.product()?.isActive);

  readonly query = signal(initialQuery);
  readonly result = signal<ComponentPage | null>(null);
  readonly drawer = signal<Drawer | null>(null);
  readonly canManage = signal(false);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly formError = signal('');
  readonly feedback = signal('');
  readonly candidateSearch = signal('');
  readonly candidates = signal<CatalogRecordPage<Product> | null>(null);
  readonly candidatesLoading = signal(false);
  readonly candidatesError = signal('');
  readonly selected = signal<{ id: string; label: string } | null>(null);
  readonly variant = signal<ProductVariant | null>(null);
  readonly variants = signal<Awaited<ReturnType<ProductVariantsService['variants']>> | null>(null);
  readonly variantsLoading = signal(false);
  readonly variantsError = signal('');
  readonly selectedOutsidePage = computed(() => {
    const selected = this.selected();
    return selected && !this.candidates()?.items.some(({ id }) => id === selected.id) ? selected : null;
  });
  readonly variantOutsidePage = computed(() => {
    const selected = this.variant();
    return selected && !this.variants()?.items.some(({ id }) => id === selected.id) ? selected : null;
  });
  readonly units = signal<ComponentUnit[] | null>(null);
  readonly unitsLoading = signal(false);
  readonly unitId = signal('');
  readonly quantity = signal('');
  readonly normalizedQuantity = computed(() => this.quantity().trim().replace(',', '.'));
  readonly chosenUnit = computed(() => this.units()?.find(({ id }) => id === this.unitId()));
  readonly dirty = computed(() => {
    const state = this.drawer();
    if (state?.kind === 'edit') return this.quantity() !== this.decimal(state.item.quantity) || this.unitId() !== state.item.unitId;
    return state?.kind === 'create' && (!!this.selected() || !!this.quantity());
  });
  readonly ready = computed(() => {
    const quantity = this.normalizedQuantity();
    const unit = this.chosenUnit();
    return !!unit && this.dirty() && !this.variantsLoading() && !this.variantsError()
      && /^\d{1,18}(?:\.\d{1,12})?$/.test(quantity) && /[1-9]/.test(quantity)
      && (unit.allowsFractional || !/\.[0-9]*[1-9]/.test(quantity));
  });
  readonly title = computed(() => {
    const state = this.drawer();
    if (state?.kind === 'create') return 'Agregar componente';
    if (state?.kind === 'edit') return 'Editar componente';
    if (state?.kind === 'status') return state.item.isActive ? 'Desactivar componente' : 'Activar componente';
    return '';
  });

  private scope = 0;
  private request = 0;
  private editor = 0;
  private candidateRequest = 0;
  private targetRequest = 0;
  private variantRequest = 0;
  private searchTimer?: ReturnType<typeof setTimeout>;
  private candidateTimer?: ReturnType<typeof setTimeout>;
  private toastTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      ++this.scope;
      clearTimeout(this.searchTimer);
      clearTimeout(this.candidateTimer);
      clearTimeout(this.toastTimer);
    });
    effect(() => {
      const id = this.product()?.id;
      untracked(() => {
        const scope = ++this.scope;
        this.drawer.set(null);
        this.result.set(null);
        this.query.set(initialQuery);
        this.canManage.set(false);
        this.saving.set(false);
        this.feedback.set('');
        if (!id) return;
        void this.users.permissions().then((access) => {
          if (this.current(scope, id)) this.canManage.set(access.permissions.includes('CATALOGS_MANAGE'));
        }).catch(() => {
          if (this.current(scope, id)) this.feedback.set('No se pudieron verificar los permisos de edición.');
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
    const id = this.product()?.id;
    if (!id) return;
    const scope = this.scope;
    const request = ++this.request;
    const current = () => this.current(scope, id) && request === this.request;
    this.loading.set(true);
    this.error.set('');
    try {
      const result = await this.api.components(id, this.query());
      if (current()) {
        this.result.set(result);
        this.query.update((query) => ({ ...query, page: result.page }));
      }
    } catch (error) {
      if (current()) this.error.set(this.message(error, 'No se pudieron cargar los componentes.'));
    } finally {
      if (current()) this.loading.set(false);
    }
  }

  actions(item: KitComponent): CxMenuAction[] {
    if (!this.canManage()) return [];
    return [
      ...(this.activeKit() ? [{ id: 'edit', label: 'Editar', icon: 'm4 16-1 5 5-1L20 8l-4-4L4 16Z' }] : []),
      ...(item.isActive || this.activeKit() ? [{
        id: 'status', label: item.isActive ? 'Desactivar' : 'Activar', destructive: item.isActive,
        icon: item.isActive ? 'M5 5l14 14' : 'm5 12 4 4L19 6',
      }] : []),
    ];
  }

  act(action: string, item: KitComponent) {
    if (action === 'edit') this.open({ kind: 'edit', item });
    if (action === 'status') this.open({ kind: 'status', item });
  }

  open(state: Drawer) {
    if (!this.canManage() || this.saving() || (state.kind !== 'status' && !this.activeKit())) return;
    clearTimeout(this.candidateTimer);
    ++this.editor;
    this.drawer.set(state);
    this.formError.set('');
    this.candidateSearch.set('');
    this.candidates.set(null);
    this.selected.set(null);
    this.variant.set(null);
    this.variants.set(null);
    this.variantsLoading.set(false);
    this.variantsError.set('');
    this.units.set(null);
    this.unitsLoading.set(false);
    this.unitId.set(state.kind === 'edit' ? state.item.unitId : '');
    this.quantity.set(state.kind === 'edit' ? this.decimal(state.item.quantity) : '');
    if (state.kind === 'create') void this.loadCandidates(1);
    if (state.kind === 'edit') void this.loadUnits(state.item.componentProductId);
  }

  searchCandidates(value: string) {
    this.candidateSearch.set(value);
    ++this.candidateRequest;
    this.candidatesLoading.set(true);
    clearTimeout(this.candidateTimer);
    this.candidateTimer = setTimeout(() => void this.loadCandidates(1), 180);
  }

  async loadCandidates(page: number) {
    clearTimeout(this.candidateTimer);
    const id = this.product()?.id;
    if (!id) return;
    const scope = this.scope;
    const editor = this.editor;
    const request = ++this.candidateRequest;
    const current = () => this.currentEditor(scope, id, editor) && request === this.candidateRequest;
    this.candidatesLoading.set(true);
    this.candidatesError.set('');
    try {
      const result = await this.products.list({
        page, pageSize: 10, search: this.candidateSearch(), status: 'active', sort: 'name',
      });
      if (current()) this.candidates.set({ ...result, items: result.items.filter((item) => item.id !== id) });
    } catch (error) {
      if (current()) this.candidatesError.set(this.message(error, 'No se pudieron consultar los productos.'));
    } finally {
      if (current()) this.candidatesLoading.set(false);
    }
  }

  selectTarget(id: string) {
    const item = this.candidates()?.items.find((candidate) => candidate.id === id);
    ++this.targetRequest;
    ++this.variantRequest;
    this.formError.set('');
    this.variant.set(null);
    this.variants.set(null);
    this.variantsLoading.set(false);
    this.variantsError.set('');
    this.units.set(null);
    this.unitsLoading.set(false);
    this.unitId.set('');
    this.selected.set(item ? { id, label: item.name + ' · ' + item.code } : null);
    if (item) {
      void this.loadUnits(id);
      void this.loadVariants(1);
    }
  }

  selectVariant(id: string) {
    this.variant.set(this.variants()?.items.find((item) => item.id === id) ?? null);
  }

  async loadVariants(page: number) {
    const id = this.product()?.id;
    const componentId = this.selected()?.id;
    if (!id || !componentId) return;
    const scope = this.scope;
    const editor = this.editor;
    const request = ++this.variantRequest;
    const current = () => this.currentEditor(scope, id, editor) && request === this.variantRequest;
    this.variantsLoading.set(true);
    this.variantsError.set('');
    try {
      const result = await this.variantsApi.variants(componentId, { ...initialQuery, page, status: 'active' });
      if (current()) this.variants.set(result);
    } catch (error) {
      if (current()) this.variantsError.set(this.message(error, 'No se pudieron consultar las variantes.'));
    } finally {
      if (current()) this.variantsLoading.set(false);
    }
  }

  async loadUnits(componentId: string) {
    const id = this.product()?.id;
    if (!id) return;
    const scope = this.scope;
    const editor = this.editor;
    const request = ++this.targetRequest;
    const current = () => this.currentEditor(scope, id, editor) && request === this.targetRequest;
    this.unitsLoading.set(true);
    this.formError.set('');
    try {
      const units = await this.api.units(id, componentId);
      if (current()) {
        this.units.set(units);
        if (this.drawer()?.kind === 'create') this.unitId.set(units[0]?.id ?? '');
      }
    } catch (error) {
      if (current()) this.formError.set(this.message(error, 'No se pudieron consultar las unidades.'));
    } finally {
      if (current()) this.unitsLoading.set(false);
    }
  }

  close() {
    if (this.saving()) return;
    if (this.dirty() && !window.confirm('¿Descartar los cambios sin guardar?')) return;
    this.drawer.set(null);
    ++this.editor;
    clearTimeout(this.candidateTimer);
  }

  async submit() {
    const state = this.drawer();
    const id = this.product()?.id;
    const componentProductId = this.selected()?.id;
    if (!id || !state || !this.canManage() || this.saving()) return;
    if (state.kind !== 'status' && !this.ready()) return;
    const scope = this.scope;
    const amounts = { unitId: this.unitId(), quantity: this.normalizedQuantity() };
    this.saving.set(true);
    this.formError.set('');
    try {
      if (state.kind === 'status') await this.api.changeStatus(id, state.item);
      if (state.kind === 'edit') await this.api.edit(id, state.item.id, amounts);
      if (state.kind === 'create' && componentProductId) {
        await this.api.create(id, { componentProductId, componentVariantId: this.variant()?.id ?? null }, amounts);
      }
      if (!this.current(scope, id)) return;
      this.drawer.set(null);
      this.feedback.set('Cambios guardados.');
      clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => this.feedback.set(''), 3500);
      await this.load();
    } catch (error) {
      if (this.current(scope, id)) this.formError.set(this.message(error, 'No se pudieron guardar los cambios.'));
    } finally {
      if (this.current(scope, id)) this.saving.set(false);
    }
  }

  decimal(value: string) { return value.includes('.') ? value.replace(/0+$/, '').replace(/\.$/, '') : value; }

  private current(scope: number, id: string) {
    return scope === this.scope && id === this.product()?.id;
  }

  private currentEditor(scope: number, id: string, editor: number) {
    return this.current(scope, id) && editor === this.editor && !!this.drawer();
  }

  private message(error: unknown, fallback: string) {
    const message: unknown = error instanceof HttpErrorResponse && error.status < 500 ? error.error?.message : null;
    return typeof message === 'string' ? message : fallback;
  }
}
