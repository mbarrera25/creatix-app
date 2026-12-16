import { HttpErrorResponse } from '@angular/common/http';
import { settingsBreadcrumbs } from '../settings/settings-directory';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  CxActionMenu, CxBadge, CxBreadcrumb, CxButton, CxCard, CxDrawer, CxEmptyState, CxInput, CxMenuAction, CxPageHeader,
  CxPagination, CxSelect, CxStatCard, CxTable, CxTableToolbar,
} from '@creatix/components';
import { AuthService } from '../../core/services/auth.service';
import {
  UnitOfMeasure, UnitOfMeasureFields, UnitOfMeasurePage, UnitOfMeasureQuery,
  UnitDimension, UnitOrigin, UnitsOfMeasureService, unitDimensions,
} from '../../core/services/units-of-measure.service';
import { TenantUsersService } from '../../core/services/tenant-users.service';

type Editor = { kind: 'form'; item?: UnitOfMeasure }
  | { kind: 'status'; item: UnitOfMeasure; fields?: UnitOfMeasureFields };
const initialQuery: UnitOfMeasureQuery = { page: 1, pageSize: 10, search: '', status: '', dimension: '', origin: '' };
const factorPattern = /^(?=.*[1-9])\d{1,18}(?:[.,]\d{1,12})?$/;
const requiredText = ({ value }: AbstractControl<string>) => value.trim() ? null : { required: true };

@Component({
  selector: 'app-units-of-measure',
  imports: [
    ReactiveFormsModule, CxActionMenu, CxBadge, CxBreadcrumb, CxButton, CxCard, CxDrawer, CxEmptyState, CxInput,
    CxPageHeader, CxPagination, CxSelect, CxStatCard, CxTable, CxTableToolbar,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './units-of-measure.component.html',
  styleUrl: './units-of-measure.component.scss',
})
export class UnitsOfMeasureComponent {
  private readonly api = inject(UnitsOfMeasureService);
  private readonly auth = inject(AuthService);
  private readonly users = inject(TenantUsersService);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly tenantId = computed(() => this.auth.tenant()?.id);
  private scope = 0;
  private request = 0;
  private searchTimer?: ReturnType<typeof setTimeout>;
  private feedbackTimer?: ReturnType<typeof setTimeout>;

  readonly breadcrumbs = settingsBreadcrumbs('productos', { label: 'Unidades de medida' });
  readonly dimensions = Object.entries(unitDimensions);
  readonly dimensionLabels = unitDimensions;
  readonly query = signal(initialQuery);
  readonly result = signal<UnitOfMeasurePage | null>(null);
  readonly canManage = signal(false);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly permissionError = signal('');
  readonly feedback = signal('');
  readonly formError = signal('');
  readonly editor = signal<Editor | null>(null);
  readonly form = this.fb.group({
    name: ['', [requiredText, Validators.maxLength(80)]],
    code: ['', [requiredText, Validators.maxLength(20)]],
    symbol: ['', [requiredText, Validators.maxLength(15)]],
    dimension: this.fb.control<UnitDimension>('QUANTITY'),
    conversionFactor: ['1', [Validators.required, Validators.pattern(factorPattern)]],
    description: ['', Validators.maxLength(500)],
    isActive: ['true'],
  });
  private readonly formValue = toSignal(this.form.valueChanges);
  readonly selectedBase = computed(() => this.base(this.formValue()?.dimension ?? 'QUANTITY'));
  readonly preview = computed(() => {
    const fields = this.formValue();
    const base = this.selectedBase();
    const factor = fields?.conversionFactor ?? '';
    return base && factorPattern.test(factor)
      ? this.equivalence(fields?.symbol?.trim() || 'unidad comercial', factor, base.symbol)
      : '';
  });
  readonly title = computed(() => {
    const editor = this.editor();
    if (!editor) return '';
    if (editor.kind === 'status') return `${editor.item.isActive ? 'Desactivar' : 'Activar'} ${editor.item.name}`;
    return editor.item ? 'Editar unidad' : 'Nueva unidad';
  });
  readonly summary = computed(() => {
    const result = this.result();
    if (!result?.total) return '0 unidades';
    if (result.total === 1) return '1 de 1 unidad';
    const from = (result.page - 1) * result.pageSize;
    return `${from + 1}–${from + result.items.length} de ${result.total} unidades`;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      ++this.scope;
      clearTimeout(this.searchTimer);
      clearTimeout(this.feedbackTimer);
    });
    effect(() => {
      const tenantId = this.tenantId();
      untracked(() => this.loadTenant(tenantId));
    });
  }

  search(search: string) {
    this.query.update((query) => ({ ...query, search, page: 1 }));
    this.loading.set(true);
    ++this.request;
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => void this.load(), 180);
  }

  base(dimension: UnitDimension) {
    return this.result()?.bases.find((base) => base.dimension === dimension);
  }

  equivalence(symbol: string, factor: string, baseSymbol: string) {
    const [whole, fraction = ''] = factor.replace(',', '.').split('.');
    const decimals = fraction.replace(/0+$/, '');
    return `1 ${symbol} = ${BigInt(whole)}${decimals ? ',' + decimals : ''} ${baseSymbol}`;
  }

  filterDimension(value: string) {
    if (!value || Object.hasOwn(unitDimensions, value)) this.changeQuery({ dimension: value as '' | UnitDimension, page: 1 });
  }

  filterOrigin(value: string) {
    if (!value || value === 'STANDARD' || value === 'COMPANY') this.changeQuery({ origin: value as '' | UnitOrigin, page: 1 });
  }

  filterStatus(status: string) {
    if (status === '' || status === 'active' || status === 'inactive') this.changeQuery({ status, page: 1 });
  }

  changePageSize(value: string) {
    const pageSize = Number(value);
    if (pageSize === 10 || pageSize === 20 || pageSize === 50) this.changeQuery({ pageSize, page: 1 });
  }

  changeQuery(changes: Partial<UnitOfMeasureQuery>) {
    this.query.update((query) => ({ ...query, ...changes }));
    void this.load();
  }

  async load() {
    clearTimeout(this.searchTimer);
    const tenantId = this.tenantId();
    const scope = this.scope;
    const request = ++this.request;
    const current = () => this.isCurrent(scope, tenantId) && request === this.request;
    this.loading.set(true);
    this.error.set('');
    try {
      if (!tenantId) {
        this.error.set('Selecciona una empresa activa para consultar sus unidades.');
        return;
      }
      const result = await this.api.list(this.query());
      if (current()) {
        this.result.set(result);
        this.query.update((query) => ({ ...query, page: result.page }));
      }
    } catch (error) {
      if (current()) this.error.set(this.message(error, 'No fue posible cargar las unidades.'));
    } finally {
      if (current()) this.loading.set(false);
    }
  }

  actions(item: UnitOfMeasure): CxMenuAction[] {
    const disabled = this.saving() || this.loading();
    return [
      { id: 'edit', label: 'Editar', icon: 'm14 5 5 5M4 20l4-1L21 6l-4-4L4 15z', disabled },
      {
        id: 'status', label: item.isActive ? 'Desactivar' : 'Activar', separatorBefore: true, destructive: item.isActive, disabled,
        icon: item.isActive ? 'M5 5l14 14m-7-16a9 9 0 1 0 0 18 9 9 0 0 0 0-18' : 'm5 12 4 4L19 6',
      },
    ];
  }

  selectAction(action: string, item: UnitOfMeasure) {
    if (!this.canManage() || this.saving() || this.loading() || item.origin !== 'COMPANY') return;
    if (action === 'edit') this.openForm(item);
    if (action === 'status') this.open({ kind: 'status', item });
  }

  openForm(item?: UnitOfMeasure) {
    if (!this.canManage() || this.saving() || this.loading()) return;
    this.form.reset({
      name: item?.name ?? '', code: item?.code ?? '', symbol: item?.symbol ?? '',
      dimension: item?.dimension ?? 'QUANTITY', conversionFactor: item ? this.factorInput(item.conversionFactor) : '1',
      description: item?.description ?? '', isActive: String(item?.isActive ?? true),
    });
    this.open({ kind: 'form', item });
  }

  close() {
    if (this.saving()) return;
    const editor = this.editor();
    if (editor?.kind === 'status' && editor.fields) this.open({ kind: 'form', item: editor.item });
    else this.editor.set(null);
  }

  async submit() {
    const editor = this.editor();
    if (!editor || !this.canManage() || this.saving()) return;
    let fields = editor.kind === 'status' ? editor.fields : undefined;
    if (editor.kind === 'form') {
      if (this.form.invalid) {
        this.form.markAllAsTouched();
        this.formError.set('Completa el nombre, el código, el símbolo y un factor positivo con hasta 18 enteros y 12 decimales.');
        return;
      }
      const { description, isActive, conversionFactor, ...values } = this.form.getRawValue();
      fields = { ...values, conversionFactor: conversionFactor.replace(',', '.'), description: description.trim() || null, isActive: isActive === 'true' };
      if (editor.item && fields.isActive !== editor.item.isActive) {
        this.open({ kind: 'status', item: editor.item, fields });
        return;
      }
    }

    const scope = this.scope;
    const tenantId = this.tenantId();
    this.saving.set(true);
    this.formError.set('');
    try {
      if (fields) await this.api.save(editor.item?.id, fields);
      else if (editor.kind === 'status') await this.api.setStatus(editor.item.id, !editor.item.isActive);
      if (!this.isCurrent(scope, tenantId)) return;
      this.editor.set(null);
      this.feedback.set(editor.kind === 'form' ? 'Unidad guardada.' : editor.item.isActive ? 'Unidad desactivada.' : 'Unidad activada.');
      clearTimeout(this.feedbackTimer);
      this.feedbackTimer = setTimeout(() => this.feedback.set(''), 3500);
      await this.load();
    } catch (error) {
      if (this.isCurrent(scope, tenantId)) this.formError.set(this.message(error, 'No fue posible guardar la unidad.'));
    } finally {
      if (this.isCurrent(scope, tenantId)) this.saving.set(false);
    }
  }

  private factorInput(factor: string) {
    return factor.includes('.') ? factor.replace(/0+$/, '').replace(/\.$/, '') : factor;
  }

  private open(editor: Editor) {
    this.formError.set('');
    this.feedback.set('');
    this.editor.set(editor);
  }

  private loadTenant(tenantId: string | undefined) {
    const scope = ++this.scope;
    clearTimeout(this.feedbackTimer);
    this.query.set(initialQuery);
    this.result.set(null);
    this.editor.set(null);
    this.canManage.set(false);
    this.saving.set(false);
    this.feedback.set('');
    this.permissionError.set('');
    if (tenantId) {
      void this.users.permissions().then((access) => {
        if (this.isCurrent(scope, tenantId)) this.canManage.set(access.permissions.includes('CATALOGS_MANAGE'));
      }).catch((error) => {
        if (this.isCurrent(scope, tenantId)) this.permissionError.set(this.message(error, 'No fue posible verificar los permisos.'));
      });
    }
    void this.load();
  }

  private isCurrent(scope: number, tenantId: string | undefined) {
    return this.scope === scope && this.tenantId() === tenantId;
  }

  private message(error: unknown, fallback: string) {
    if (!(error instanceof HttpErrorResponse)) return fallback;
    if (error.status === 401) return 'Tu sesión expiró. Vuelve a iniciar sesión.';
    if (error.status === 403) return 'Tu rol no tiene permiso para realizar esta operación de catálogos.';
    const message: unknown = error.error?.message;
    return error.status < 500 && typeof message === 'string' ? message : fallback;
  }
}
