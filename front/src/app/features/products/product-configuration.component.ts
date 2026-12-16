import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import {
  CxActionMenu, CxBadge, CxButton, CxCard, CxDrawer, CxEmptyState, CxMenuAction,
  CxPagination, CxTable, CxTableToolbar,
} from '@creatix/components';
import { AuthService } from '../../core/services/auth.service';
import {
  AttributePurpose, ConfigurationSection, EquivalenceKind, ProductConfiguration, ProductConfigurationOptions,
  ProductConfigurationQuery, ProductConfigurationService, Reference, UnitEquivalence, UnitUse,
} from '../../core/services/product-configuration.service';
import { TenantUsersService } from '../../core/services/tenant-users.service';
import { ProductDetailComponent } from './product-detail.component';

const definitions = {
  attributes: {
    title: 'Atributos',
    create: 'Agregar atributo',
    empty: 'Este producto todavía no tiene atributos configurados.',
    columns: ['Atributo', 'Valores permitidos', 'Finalidad'],
  },
  customizations: {
    title: 'Personalización',
    create: 'Agregar asociación',
    empty: 'Este producto todavía no tiene asociaciones de personalización.',
    columns: ['Ubicación', 'Técnica'],
  },
  dimensions: {
    title: 'Dimensiones',
    create: 'Configurar restricciones',
    empty: 'Agrega una asociación en Personalización para configurar sus dimensiones.',
    columns: ['Asociación', 'Ancho mínimo', 'Ancho máximo', 'Alto mínimo', 'Alto máximo', 'Unidad', 'Notas'],
  },
  units: {
    title: 'Unidades',
    create: 'Agregar equivalencia',
    empty: 'Este producto todavía no tiene unidades alternativas.',
    columns: ['Unidad alternativa', 'Unidad base', 'Factor', 'Uso', 'Fracciones'],
  },
} satisfies Record<ConfigurationSection, object>;

const purposes = { DESCRIPTIVE: 'Descriptivo', VARIANT: 'Genera variantes' };
const uses = { PURCHASE: 'Compra', SALE: 'Venta', CONSUMPTION: 'Consumo' };
const initialQuery: ProductConfigurationQuery = { page: 1, pageSize: 10, search: '', status: '', sort: 'name' };
const initialForm = {
  attributeId: '', purpose: 'DESCRIPTIVE' as AttributePurpose, freeValue: '', valueIds: [] as string[],
  locationId: '', techniqueId: '', unitId: '', use: 'PURCHASE' as UnitUse,
  kind: 'DIMENSIONAL' as EquivalenceKind, factor: '', allowsFractional: true,
  minWidth: '', maxWidth: '', minHeight: '', maxHeight: '', dimensionUnitId: '', dimensionNotes: '',
};
type Drawer = { kind: 'edit'; row?: ProductConfiguration } | { kind: 'status'; row: ProductConfiguration }
  | { kind: 'preview'; row: UnitEquivalence };

@Component({
  selector: 'app-product-configuration',
  imports: [
    ReactiveFormsModule, CxActionMenu, CxBadge, CxButton, CxCard, CxDrawer, CxEmptyState,
    CxPagination, CxTable, CxTableToolbar,
  ],
  templateUrl: './product-configuration.component.html',
  styleUrl: './product-configuration.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductConfigurationComponent {
  private readonly api = inject(ProductConfigurationService);
  private readonly auth = inject(AuthService);
  private readonly tenantUsers = inject(TenantUsersService);
  private readonly route = inject(ActivatedRoute);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  readonly product = inject(ProductDetailComponent).product;
  readonly section = this.route.snapshot.data['section'] as ConfigurationSection;
  readonly definition = definitions[this.section];
  readonly dimensionInputs = [
    { key: 'minWidth', label: 'Ancho mínimo' }, { key: 'maxWidth', label: 'Ancho máximo' },
    { key: 'minHeight', label: 'Alto mínimo' }, { key: 'maxHeight', label: 'Alto máximo' },
  ] as const;
  readonly form = this.fb.group({ ...initialForm, valueIds: this.fb.control<string[]>([]) });
  readonly selectedAttribute = toSignal(this.form.controls.attributeId.valueChanges, { initialValue: '' });
  readonly selectedKind = toSignal(this.form.controls.kind.valueChanges, { initialValue: 'DIMENSIONAL' });
  readonly drawer = signal<Drawer | null>(null);
  readonly query = signal(initialQuery);
  readonly result = signal<Awaited<ReturnType<ProductConfigurationService['listSection']>> | null>(null);
  readonly options = signal<ProductConfigurationOptions | null>(null);
  readonly values = signal<Reference[]>([]);
  readonly loadingValues = signal(false);
  readonly valuesError = signal('');
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly canManage = signal(false);
  readonly error = signal('');
  readonly optionsError = signal('');
  readonly formError = signal('');
  readonly feedback = signal('');
  readonly previewValue = signal('');
  readonly previewQuantity = this.fb.control('');
  private scope = 0;
  private request = 0;
  private editorRequest = 0;
  private valueRequest = 0;
  private searchTimer?: ReturnType<typeof setTimeout>;
  private feedbackTimer?: ReturnType<typeof setTimeout>;

  readonly attribute = computed(() => {
    const state = this.drawer();
    const row = state?.kind === 'edit' ? state.row : undefined;
    return row && 'attribute' in row ? row.attribute
      : this.options()?.attributes?.find(({ id }) => id === this.selectedAttribute());
  });
  readonly baseUnit = computed(() => {
    const state = this.drawer();
    const row = state?.kind === 'edit' ? state.row : undefined;
    return row && 'unit' in row ? row.baseUnit : this.options()?.baseUnit;
  });
  readonly heading = computed(() => {
    const state = this.drawer();
    if (state?.kind === 'status') return (state.row.isActive ? 'Desactivar ' : 'Activar ') + this.name(state.row);
    if (state?.kind === 'preview') return 'Probar equivalencia';
    if (!state?.row) return this.definition.create;
    if (this.section === 'dimensions') return 'Configurar restricciones';
    return this.section === 'attributes' ? 'Editar atributo' : this.section === 'customizations' ? 'Editar asociación' : 'Editar equivalencia';
  });
  readonly summary = computed(() => {
    const page = this.result();
    return page?.total ? `${(page.page - 1) * page.pageSize + 1}–${(page.page - 1) * page.pageSize + page.items.length} de ${page.total}` : '0 registros';
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      ++this.scope;
      clearTimeout(this.searchTimer);
      clearTimeout(this.feedbackTimer);
    });
    effect(() => {
      const productId = this.product()?.id;
      const tenantId = this.auth.tenant()?.id;
      untracked(() => {
        ++this.scope;
        ++this.editorRequest;
        this.result.set(null);
        this.query.set(initialQuery);
        this.drawer.set(null);
        this.canManage.set(false);
        this.saving.set(false);
        this.feedback.set('');
        if (!productId || !tenantId) return;
        const scope = this.scope;
        void this.tenantUsers.permissions().then((result) => {
          if (this.current(scope, productId)) this.canManage.set(result.permissions.includes('CATALOGS_MANAGE'));
        }).catch(() => {
          if (this.current(scope, productId)) this.error.set('No fue posible verificar los permisos de la empresa.');
        });
        void this.load();
      });
    });

    this.form.controls.attributeId.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      void this.loadValues();
    });
  }

  changeAttribute() {
    this.form.controls.purpose.setValue('DESCRIPTIVE');
    this.form.controls.freeValue.reset('');
    this.form.controls.valueIds.reset([]);
  }

  name(item: ProductConfiguration) {
    if ('attribute' in item) return item.attribute.name;
    if ('location' in item) return item.location.name + ' / ' + item.technique.name;
    return item.unit.name + ' / ' + uses[item.use];
  }

  cells(item: ProductConfiguration) {
    if ('attribute' in item) {
      const display = item.freeValue === 'true' && item.attribute.type === 'BOOLEAN' ? 'Sí'
        : item.freeValue === 'false' && item.attribute.type === 'BOOLEAN' ? 'No' : item.freeValue;
      return [this.referenceText(item.attribute),
        item.values.length ? item.values.map((value) => this.referenceText(value)).join(', ') : display || '—',
        purposes[item.purpose]];
    }
    if ('location' in item) {
      if (this.section === 'dimensions') {
        return [this.referenceText(item.location) + ' / ' + this.referenceText(item.technique),
          ...this.dimensionInputs.map(({ key }) => item[key] === null ? '—' : this.decimal(item[key])),
          item.dimensionUnit ? this.referenceText(item.dimensionUnit) : '—', item.dimensionNotes || '—'];
      }
      return [this.referenceText(item.location), this.referenceText(item.technique)];
    }
    return [this.referenceText(item.unit), this.referenceText(item.baseUnit), this.decimal(item.factor), uses[item.use],
      item.allowsFractional ? 'Sí' : 'No'];
  }

  referenceText(item: Reference) {
    return item.name + (item.isActive ? '' : ' (inactivo)');
  }

  search(search: string) {
    this.query.update((query) => ({ ...query, search, page: 1 }));
    this.loading.set(true);
    ++this.request;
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
    const current = () => this.current(scope, productId) && this.request === request;
    this.loading.set(true);
    this.error.set('');
    try {
      const result = await this.api.listSection(productId, this.section, this.query());
      if (current()) {
        this.result.set(result);
        this.query.update((query) => ({ ...query, page: result.page }));
      }
    } catch (error) {
      if (current()) this.error.set(this.message(error, 'No se pudo cargar esta sección.'));
    } finally {
      if (current()) this.loading.set(false);
    }
  }

  actions(item: ProductConfiguration): CxMenuAction[] {
    const actions: CxMenuAction[] = [];
    if (this.section === 'dimensions') {
      return this.canManage() && item.isActive ? [{
        id: 'edit', label: 'Configurar restricciones', icon: 'm14 5 5 5M4 20l4-1L21 6l-4-4L4 15z',
      }] : actions;
    }
    if (this.canManage()) {
      actions.push({ id: 'edit', label: 'Editar', icon: 'm14 5 5 5M4 20l4-1L21 6l-4-4L4 15z' });
      actions.push({ id: 'status', label: item.isActive ? 'Desactivar' : 'Activar', destructive: item.isActive,
        icon: item.isActive ? 'M5 5l14 14' : 'm5 12 4 4L19 6' });
    }
    if ('unit' in item && item.isActive && item.unit.isActive && item.baseUnit.isActive && this.product()?.isActive) {
      actions.unshift({ id: 'preview', label: 'Probar equivalencia', icon: 'M4 7h16m-4-4 4 4-4 4M20 17H4m4-4-4 4 4 4' });
    }
    return actions;
  }

  act(action: string, item: ProductConfiguration) {
    if (this.saving() || this.loading()) return;
    if (action === 'preview' && 'unit' in item) {
      this.formError.set('');
      this.previewQuantity.reset('');
      this.previewValue.set('');
      this.drawer.set({ kind: 'preview', row: item });
    } else if (this.canManage()) {
      if (action === 'edit') this.open(item);
      if (action === 'status') {
        this.formError.set('');
        this.drawer.set({ kind: 'status', row: item });
      }
    }
  }

  open(row?: ProductConfiguration) {
    if (!this.canManage() || this.saving() || this.loading()) return;
    if (this.section === 'dimensions' && (!row || !row.isActive)) return;
    this.options.set(null);
    this.optionsError.set('');
    this.formError.set('');
    this.drawer.set({ kind: 'edit', row });
    if (row && 'attribute' in row) {
      this.form.reset({ ...initialForm, attributeId: row.attribute.id, purpose: row.purpose,
        freeValue: row.freeValue ?? '', valueIds: row.values.map(({ id }) => id) });
    } else if (row && 'location' in row) {
      this.form.reset({ ...initialForm, locationId: row.location.id, techniqueId: row.technique.id,
        minWidth: row.minWidth ? this.decimal(row.minWidth) : '', maxWidth: row.maxWidth ? this.decimal(row.maxWidth) : '',
        minHeight: row.minHeight ? this.decimal(row.minHeight) : '', maxHeight: row.maxHeight ? this.decimal(row.maxHeight) : '',
        dimensionUnitId: row.dimensionUnitId ?? '', dimensionNotes: row.dimensionNotes ?? '',
      });
    } else if (row && 'unit' in row) {
      this.form.reset({ ...initialForm, unitId: row.unit.id, use: row.use, kind: row.kind,
        factor: this.decimal(row.factor), allowsFractional: row.allowsFractional });
    } else {
      this.form.reset(initialForm);
    }
    void this.loadOptions();
  }

  async loadOptions() {
    const productId = this.product()?.id;
    if (!productId) return;
    const scope = this.scope;
    const request = ++this.editorRequest;
    this.optionsError.set('');
    try {
      const options = await this.api.sectionOptions(productId, this.section);
      if (this.current(scope, productId) && this.editorRequest === request) {
        this.options.set(options);
        afterNextRender(() => {
          const dialog = this.host.nativeElement.querySelector<HTMLElement>('[role=dialog]');
          if (dialog?.ownerDocument.activeElement === dialog) {
            dialog?.querySelector<HTMLElement>('[data-drawer-focus]')?.focus();
          }
        }, { injector: this.injector });
      }
    } catch (error) {
      if (this.current(scope, productId) && this.editorRequest === request) {
        this.optionsError.set(this.message(error, 'No se pudieron cargar las opciones.'));
      }
    }
  }

  async loadValues() {
    const productId = this.product()?.id;
    const attributeId = this.form.controls.attributeId.value;
    const request = ++this.valueRequest;
    this.values.set([]);
    this.valuesError.set('');
    this.loadingValues.set(false);
    if (!productId || !attributeId) return;
    const scope = this.scope;
    const current = () => this.current(scope, productId) && this.valueRequest === request && this.drawer()?.kind === 'edit';
    this.loadingValues.set(true);
    try {
      const options = await this.api.values(productId, attributeId);
      const state = this.drawer();
      if (!current() || state?.kind !== 'edit') return;
      const row = state.row;
      this.values.set(row && 'attribute' in row
        ? [...options, ...row.values.filter(({ id }) => !options.some((option) => option.id === id))]
        : options);
    } catch (error) {
      if (current()) this.valuesError.set(this.message(error, 'No se pudieron cargar los valores.'));
    } finally {
      if (current()) this.loadingValues.set(false);
    }
  }

  close() {
    if (this.saving()) return;
    if (this.drawer()?.kind === 'edit' && this.form.dirty && !window.confirm('¿Descartar los cambios sin guardar?')) return;
    this.drawer.set(null);
    ++this.editorRequest;
    ++this.valueRequest;
  }

  async submit() {
    const state = this.drawer();
    const productId = this.product()?.id;
    if (!state || !productId || this.saving()) return;
    if (state.kind !== 'preview' && !this.canManage()) return;
    if (state.kind === 'edit' && (!this.options() || this.loadingValues() || this.valuesError())) return;
    const scope = this.scope;
    this.saving.set(true);
    this.formError.set('');
    try {
      if (state.kind === 'preview') {
        this.previewValue.set('');
        const { baseQuantity } = await this.api.preview(productId, state.row.id, this.previewQuantity.value.trim().replace(',', '.'));
        if (this.current(scope, productId)) this.previewValue.set(baseQuantity);
        return;
      }
      if (state.kind === 'status') {
        await this.api.setSectionStatus(productId, this.section, state.row);
      } else {
        await this.api.saveSection(productId, this.section, state.row?.id, this.fields(!!state.row));
      }
      if (!this.current(scope, productId)) return;
      this.drawer.set(null);
      this.feedback.set('Cambios guardados.');
      clearTimeout(this.feedbackTimer);
      this.feedbackTimer = setTimeout(() => this.feedback.set(''), 3500);
      await this.load();
    } catch (error) {
      if (this.current(scope, productId)) this.formError.set(this.message(error, 'No se pudo completar la operación.'));
    } finally {
      if (this.current(scope, productId)) this.saving.set(false);
    }
  }

  private fields(edit: boolean) {
    const data = this.form.getRawValue();
    if (this.section === 'attributes') {
      if (!data.attributeId) throw new Error('Selecciona un atributo.');
      const type = this.attribute()?.type;
      const input = data.freeValue.trim();
      const freeValue = type === 'NUMBER' || type === 'MEASURE' ? input.replace(',', '.') : input;
      return { ...(!edit ? { attributeId: data.attributeId } : {}), purpose: data.purpose,
        valueIds: data.valueIds, freeValue: freeValue || null };
    }
    if (this.section === 'customizations') {
      if (!data.locationId || !data.techniqueId) throw new Error('Selecciona una ubicación y una técnica.');
      return { locationId: data.locationId, techniqueId: data.techniqueId };
    }
    if (this.section === 'dimensions') {
      return {
        ...Object.fromEntries(this.dimensionInputs.map(({ key }) => [key, data[key].trim().replace(',', '.') || null])),
        dimensionUnitId: data.dimensionUnitId || null,
        dimensionNotes: data.dimensionNotes.trim() || null,
      };
    }
    if (!data.unitId) throw new Error('Selecciona una unidad alternativa.');
    return {
      ...(!edit ? { unitId: data.unitId, use: data.use } : {}), kind: data.kind,
      ...(data.kind === 'COMMERCIAL' ? { factor: data.factor.trim().replace(',', '.') } : {}),
      allowsFractional: data.allowsFractional,
    };
  }

  private decimal(value: string) {
    return value.includes('.') ? value.replace(/0+$/, '').replace(/\.$/, '') : value;
  }

  private current(scope: number, productId: string) {
    return this.scope === scope && this.product()?.id === productId;
  }

  private message(error: unknown, fallback: string) {
    if (error instanceof HttpErrorResponse) {
      const message: unknown = error.error?.message;
      if (typeof message === 'string' && error.status < 500) return message;
      if (error.status === 400) return 'Revisa los campos y el formato de los valores.';
      return fallback;
    }
    return error instanceof Error ? error.message : fallback;
  }
}
