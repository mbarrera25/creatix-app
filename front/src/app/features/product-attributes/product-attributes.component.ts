import { HttpErrorResponse } from '@angular/common/http';
import { settingsBreadcrumbs } from '../settings/settings-directory';
import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import {
  CxActionMenu, CxBadge, CxBreadcrumb, CxCard, CxDrawer, CxEmptyState, CxInput, CxMenuAction,
  CxPageHeader, CxPagination, CxStatCard, CxTable, CxTableToolbar,
} from '@creatix/components';
import { AuthService } from '../../core/services/auth.service';
import {
  ProductAttribute, ProductAttributesService, ProductAttributeType, productAttributeTypes,
} from '../../core/services/product-attributes.service';
import { productColorsRoute } from '../../core/services/product-colors.service';
import { TenantUsersService } from '../../core/services/tenant-users.service';
import { UnitOfMeasure } from '../../core/services/units-of-measure.service';
import { UnitOfMeasurePicker } from '../../shared/unit-of-measure-picker/unit-of-measure-picker';

type Editor = { kind: 'form'; item: ProductAttribute | null } | { kind: 'status' | 'detail'; item: ProductAttribute };
const pageSize = 10;
const searchText = (value: string) => value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('es');
const textOrder = new Intl.Collator('es', { sensitivity: 'base' });
const editAction = { id: 'edit', label: 'Editar', icon: 'm14 5 5 5M4 20l4-1L21 6l-4-4L4 15z' };
const valuesAction = { id: 'values', label: 'Administrar valores', icon: 'M9 6h11M9 12h11M9 18h11M4 6h1M4 12h1M4 18h1' };
const colorsAction = { id: 'colors', label: 'Consultar catálogo de colores', icon: 'M12 3a9 9 0 1 0 9 9 9 9 0 0 0-9-9Zm0 5a4 4 0 1 0 4 4 4 4 0 0 0-4-4Z' };
const detailAction = {
  id: 'detail', label: 'Ver detalle',
  icon: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
};

@Component({
  selector: 'app-product-attributes',
  imports: [
    ReactiveFormsModule, NgTemplateOutlet, CxActionMenu, CxBadge, CxBreadcrumb, CxCard, CxDrawer, CxEmptyState, CxInput,
    CxPageHeader, CxPagination, CxStatCard, CxTable, CxTableToolbar, UnitOfMeasurePicker,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './product-attributes.component.html',
  styleUrl: './product-attributes.component.scss',
})
export class ProductAttributesComponent {
  private readonly api = inject(ProductAttributesService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly users = inject(TenantUsersService);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly tenantId = computed(() => this.auth.tenant()?.id);
  private readonly items = signal<ProductAttribute[]>([]);
  private scope = 0;
  private feedbackTimer?: ReturnType<typeof setTimeout>;

  readonly breadcrumbs = settingsBreadcrumbs('productos', { label: 'Atributos' });
  readonly types = Object.entries(productAttributeTypes);
  readonly labels = productAttributeTypes;
  readonly typeSymbols: Record<ProductAttributeType, string> = {
    TEXT: 'Aa', NUMBER: '#', SELECT: '☷', COLOR: '◉', REFERENCE: '↗', BOOLEAN: '✓', MEASURE: '↔',
  };
  readonly typeHints: Record<ProductAttributeType, string> = {
    TEXT: 'Admite texto libre.',
    NUMBER: 'Admite un valor numérico.',
    SELECT: 'Utiliza valores de una lista predefinida.',
    COLOR: 'Utiliza el catálogo de colores de la empresa.',
    REFERENCE: 'Identifica una característica que hará referencia a otro catálogo.',
    BOOLEAN: 'Admite un valor afirmativo o negativo.',
    MEASURE: 'Asocia un valor numérico con una unidad de medida.',
  };
  readonly loading = signal(true);
  readonly error = signal('');
  readonly feedback = signal('');
  readonly canManage = signal(false);
  readonly saving = signal(false);
  readonly editor = signal<Editor | null>(null);
  readonly formError = signal('');
  readonly selectedUnitLabel = signal('');

  readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(80)]],
    code: ['', [Validators.required, Validators.maxLength(20)]],
    description: ['', Validators.maxLength(500)],
    type: this.fb.control<ProductAttributeType>('TEXT'),
    unitOfMeasureId: [''],
    generatesVariants: [false],
    isActive: ['true'],
  });
  readonly selectedType = toSignal(this.form.controls.type.valueChanges, { initialValue: this.form.controls.type.value });
  readonly selectedUnitId = toSignal(this.form.controls.unitOfMeasureId.valueChanges, { initialValue: '' });
  readonly generatesVariants = toSignal(this.form.controls.generatesVariants.valueChanges, { initialValue: false });
  readonly title = computed(() => {
    const editor = this.editor();
    if (!editor) return '';
    if (editor.kind === 'status') return `${editor.item.isActive ? 'Desactivar' : 'Activar'} ${editor.item.name}`;
    if (editor.kind === 'detail') return editor.item.name;
    return editor.item ? 'Editar atributo' : 'Nuevo atributo';
  });

  readonly search = signal('');
  readonly statusFilter = signal('');
  readonly typeFilter = signal('');
  readonly variantFilter = signal('');
  readonly page = signal(1);
  readonly counts = computed(() => ({
    total: this.items().length,
    active: this.items().filter((item) => item.isActive).length,
    variants: this.items().filter((item) => item.generatesVariants).length,
  }));
  readonly filtered = computed(() => {
    const query = searchText(this.search());
    const status = this.statusFilter();
    const type = this.typeFilter();
    const variant = this.variantFilter();
    return this.items().filter((item) =>
      (!query || searchText(`${item.name} ${item.code} ${item.description ?? ''}`).includes(query)) &&
      (!status || item.isActive === (status === 'active')) &&
      (!type || item.type === type) &&
      (!variant || item.generatesVariants === (variant === 'variants')));
  });
  readonly pages = computed(() => Math.max(1, Math.ceil(this.filtered().length / pageSize)));
  readonly visible = computed(() => this.filtered().slice((this.page() - 1) * pageSize, this.page() * pageSize));
  readonly hasActions = computed(() => this.visible().some((item) => this.hasRowActions(item)));
  readonly summary = computed(() => {
    const count = this.filtered().length;
    const from = (this.page() - 1) * pageSize;
    return count ? `${from + 1}–${Math.min(count, from + pageSize)} de ${count} atributos` : '0 atributos';
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      ++this.scope;
      clearTimeout(this.feedbackTimer);
    });
    effect(() => {
      const tenantId = this.tenantId();
      untracked(() => void this.load(tenantId));
    });
  }

  changeFilter(filter: 'search' | 'status' | 'type' | 'variant', value: string) {
    const controls = { search: this.search, status: this.statusFilter, type: this.typeFilter, variant: this.variantFilter };
    controls[filter].set(value);
    this.page.set(1);
  }

  actions(item: ProductAttribute): CxMenuAction[] {
    const valueActions = item.type === 'SELECT' ? [valuesAction] : item.type === 'COLOR' ? [colorsAction] : [];
    if (!this.canManage()) return valueActions;
    return [
      detailAction,
      ...valueActions,
      editAction,
      {
        id: 'status',
        label: item.isActive ? 'Desactivar' : 'Activar',
        icon: item.isActive ? 'M5 5l14 14m-7-16a9 9 0 1 0 0 18 9 9 0 0 0 0-18' : 'm5 12 4 4L19 6',
        separatorBefore: true,
        destructive: item.isActive,
      },
    ];
  }

  hasRowActions(item: ProductAttribute) {
    return this.canManage() || item.type === 'SELECT' || item.type === 'COLOR';
  }

  selectAction(action: string, item: ProductAttribute) {
    if (this.saving()) return;
    if (action === 'values' && item.type === 'SELECT') {
      void this.router.navigate(['/configuracion/catalogos/productos/atributos/valores'], { queryParams: { attributeId: item.id } });
      return;
    }
    if (action === 'colors' && item.type === 'COLOR') {
      void this.router.navigate([productColorsRoute]);
      return;
    }
    if (!this.canManage()) return;
    if (action === 'detail') this.openDetail(item);
    else if (action === 'edit') this.openForm(item);
    else if (action === 'status') this.open({ kind: 'status', item });
  }

  openDetail(item: ProductAttribute) {
    if (!this.saving()) this.open({ kind: 'detail', item });
  }

  openForm(item: ProductAttribute | null = null) {
    if (!this.canManage() || this.saving()) return;
    this.form.reset({
      name: item?.name ?? '', code: item?.code ?? '', description: item?.description ?? '',
      type: item?.type ?? 'TEXT', unitOfMeasureId: item?.unitOfMeasureId ?? '', generatesVariants: item?.generatesVariants ?? false,
      isActive: String(item?.isActive ?? true),
    });
    this.selectedUnitLabel.set(item?.unit ?? '');
    this.open({ kind: 'form', item });
  }

  selectUnit(unit: UnitOfMeasure | null) {
    this.form.controls.unitOfMeasureId.setValue(unit?.id ?? '');
    this.selectedUnitLabel.set(unit ? `${unit.name} (${unit.symbol})` : '');
  }

  close() {
    if (!this.saving()) this.editor.set(null);
  }

  retry() {
    void this.load(this.tenantId());
  }

  async submit() {
    const editor = this.editor();
    if (!editor || editor.kind === 'detail' || !this.canManage() || this.saving()) return;
    const { isActive, unitOfMeasureId, ...fields } = this.form.getRawValue();
    if (editor.kind === 'form') {
      if (fields.type === 'MEASURE' && !unitOfMeasureId) {
        this.formError.set('Indica una unidad para el tipo Medida.');
        return;
      }
      if (this.form.invalid || !fields.name.trim() || !fields.code.trim()) {
        this.formError.set('Completa el nombre y el código y revisa la longitud de los campos.');
        return;
      }
    }

    const scope = this.scope;
    const tenantId = this.tenantId();
    this.saving.set(true);
    this.formError.set('');
    try {
      const saved = editor.kind === 'status'
        ? await this.api.setStatus(editor.item.id, !editor.item.isActive)
        : await this.api.save(editor.item?.id ?? null, { ...fields, unitOfMeasureId: unitOfMeasureId || null, isActive: isActive === 'true' });
      if (!this.isCurrent(scope, tenantId)) return;
      this.items.update((items) => this.sorted([...items.filter((item) => item.id !== saved.id), saved]));
      this.page.update((page) => Math.min(page, this.pages()));
      this.editor.set(null);
      this.feedback.set(editor.kind === 'form' ? 'Atributo guardado.'
        : saved.isActive ? 'Atributo activado.' : 'Atributo desactivado.');
      clearTimeout(this.feedbackTimer);
      this.feedbackTimer = setTimeout(() => this.feedback.set(''), 3500);
    } catch (error) {
      if (this.isCurrent(scope, tenantId)) this.formError.set(this.message(error, 'No fue posible guardar el atributo.'));
    } finally {
      if (this.isCurrent(scope, tenantId)) this.saving.set(false);
    }
  }

  private open(editor: Editor) {
    this.formError.set('');
    this.feedback.set('');
    this.editor.set(editor);
  }

  private async load(tenantId: string | undefined) {
    const scope = ++this.scope;
    this.editor.set(null);
    this.items.set([]);
    this.canManage.set(false);
    this.feedback.set('');
    this.error.set('');
    this.saving.set(false);
    this.loading.set(true);
    this.search.set('');
    this.statusFilter.set('');
    this.typeFilter.set('');
    this.variantFilter.set('');
    this.page.set(1);
    try {
      if (!tenantId) {
        this.error.set('Selecciona una empresa activa para consultar sus atributos.');
        return;
      }
      const [items, access] = await Promise.all([this.api.list(), this.users.permissions()]);
      if (this.isCurrent(scope, tenantId)) {
        this.items.set(this.sorted(items));
        this.canManage.set(access.permissions.includes('CATALOGS_MANAGE'));
      }
    } catch (error) {
      if (this.isCurrent(scope, tenantId)) this.error.set(this.message(error, 'No fue posible cargar los atributos.'));
    } finally {
      if (this.isCurrent(scope, tenantId)) this.loading.set(false);
    }
  }

  private sorted(items: ProductAttribute[]) {
    return items.sort((a, b) => textOrder.compare(a.name, b.name) || a.id.localeCompare(b.id));
  }

  private isCurrent(scope: number, tenantId: string | undefined) {
    return this.scope === scope && this.tenantId() === tenantId;
  }

  private message(error: unknown, fallback: string) {
    if (!(error instanceof HttpErrorResponse)) return fallback;
    if (error.status === 401) return 'Tu sesión expiró. Vuelve a iniciar sesión.';
    if (error.status === 403) return 'Tu rol no tiene permiso para realizar esta operación de catálogos.';
    if (error.status < 500 && typeof error.error?.message === 'string') return error.error.message as string;
    return fallback;
  }
}
