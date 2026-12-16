import { HttpErrorResponse } from '@angular/common/http';
import { settingsBreadcrumbs } from '../settings/settings-directory';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import {
  CxActionMenu, CxBadge, CxBreadcrumb, CxButton, CxCard, CxColorPicker, CxColorSwatch, CxDrawer,
  CxEmptyState, CxInput, CxMenuAction, CxPageHeader, CxPagination, CxSelect, CxStatCard, CxTable, CxTableToolbar,
  cxColorHexPattern,
} from '@creatix/components';
import { AuthService } from '../../core/services/auth.service';
import {
  ProductColor, ProductColorFields, ProductColorPage, ProductColorQuery, ProductColorType, ProductColorsService, productColorTypes,
} from '../../core/services/product-colors.service';
import { TenantUsersService } from '../../core/services/tenant-users.service';

type Editor = { kind: 'form'; item?: ProductColor } | { kind: 'status'; item: ProductColor; fields?: ProductColorFields };
const initialQuery: ProductColorQuery = { page: 1, pageSize: 10, search: '', type: '', status: '' };
const validHex = ({ value }: AbstractControl<string>) => cxColorHexPattern.test(value.trim()) ? null : { hex: true };

@Component({
  selector: 'app-product-colors',
  imports: [
    ReactiveFormsModule, CxActionMenu, CxBadge, CxBreadcrumb, CxButton, CxCard, CxColorPicker, CxColorSwatch,
    CxDrawer, CxEmptyState, CxInput, CxPageHeader, CxPagination, CxSelect, CxStatCard, CxTable, CxTableToolbar,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './product-colors.component.html',
  styleUrl: './product-colors.component.scss',
})
export class ProductColorsComponent {
  private readonly api = inject(ProductColorsService);
  private readonly auth = inject(AuthService);
  private readonly users = inject(TenantUsersService);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly tenantId = computed(() => this.auth.tenant()?.id);
  private scope = 0;
  private request = 0;
  private searchTimer?: ReturnType<typeof setTimeout>;
  private feedbackTimer?: ReturnType<typeof setTimeout>;

  readonly breadcrumbs = settingsBreadcrumbs('productos', { label: 'Colores' });
  readonly types = Object.entries(productColorTypes);
  readonly labels = productColorTypes;
  readonly query = signal<ProductColorQuery>(initialQuery);
  readonly result = signal<ProductColorPage | null>(null);
  readonly canManage = signal(false);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly permissionError = signal('');
  readonly feedback = signal('');
  readonly formError = signal('');
  readonly editor = signal<Editor | null>(null);

  readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(80)]],
    code: ['', [Validators.required, Validators.maxLength(20)]],
    type: this.fb.control<ProductColorType>('SOLID'),
    description: ['', Validators.maxLength(500)],
    patternName: ['', Validators.maxLength(100)],
    tones: this.fb.array([this.toneControl('#000000')]),
    isActive: ['true'],
  });
  readonly formValue = toSignal(this.form.valueChanges.pipe(map(() => this.form.getRawValue())), { initialValue: this.form.getRawValue() });
  readonly previewTones = computed(() => this.formValue().tones.map((tone) => tone.trim().toUpperCase()));
  readonly title = computed(() => {
    const editor = this.editor();
    if (!editor) return '';
    if (editor.kind === 'status') return `${editor.item.isActive ? 'Desactivar' : 'Activar'} ${editor.item.name}`;
    return editor.item ? 'Editar color' : 'Nuevo color';
  });
  readonly summary = computed(() => {
    const list = this.result();
    if (!list?.total) return '0 colores';
    if (list.total === 1) return '1 de 1 color';
    const from = (list.page - 1) * list.pageSize;
    return `${from + 1}–${from + list.items.length} de ${list.total} colores`;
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

  filterType(type: string) {
    if (!type || Object.hasOwn(productColorTypes, type)) this.changeQuery({ type: type as ProductColorQuery['type'], page: 1 });
  }

  filterStatus(status: string) {
    if (status === '' || status === 'active' || status === 'inactive') this.changeQuery({ status, page: 1 });
  }

  changePageSize(pageSize: string) {
    if (['10', '20', '50'].includes(pageSize)) this.changeQuery({ pageSize: Number(pageSize), page: 1 });
  }

  changeQuery(changes: Partial<ProductColorQuery>) {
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
        this.error.set('Selecciona una empresa activa para consultar sus colores.');
        return;
      }
      const result = await this.api.list(this.query());
      if (current()) {
        this.result.set(result);
        this.query.update((query) => ({ ...query, page: result.page }));
      }
    } catch (error) {
      if (current()) this.error.set(this.message(error, 'No fue posible cargar los colores.'));
    } finally {
      if (current()) this.loading.set(false);
    }
  }

  actions(item: ProductColor): CxMenuAction[] {
    return [
      { id: 'edit', label: 'Editar', icon: 'm14 5 5 5M4 20l4-1L21 6l-4-4L4 15z' },
      {
        id: 'status', label: item.isActive ? 'Desactivar' : 'Activar', separatorBefore: true, destructive: item.isActive,
        icon: item.isActive ? 'M5 5l14 14m-7-16a9 9 0 1 0 0 18 9 9 0 0 0 0-18' : 'm5 12 4 4L19 6',
      },
    ];
  }

  selectAction(action: string, item: ProductColor) {
    if (!this.canManage() || this.saving() || this.loading()) return;
    if (action === 'edit') this.openForm(item);
    if (action === 'status') this.open({ kind: 'status', item });
  }

  openForm(item?: ProductColor) {
    if (!this.canManage() || this.saving() || this.loading()) return;
    this.form.reset({
      name: item?.name ?? '', code: item?.code ?? '', type: item?.type ?? 'SOLID', description: item?.description ?? '',
      patternName: item?.patternName ?? '', isActive: String(item?.isActive ?? true),
    });
    this.setTones(item?.tones ?? ['#000000']);
    this.open({ kind: 'form', item });
  }

  changeType(type: string) {
    this.form.controls.patternName.reset('');
    this.setTones(type === 'PATTERN' ? [] : type === 'MULTICOLOR' ? ['#000000', '#FFFFFF'] : ['#000000']);
    this.formError.set('');
  }

  addTone() {
    const tones = this.form.controls.tones;
    if (tones.length < 6) tones.push(this.toneControl(''));
  }

  removeTone(index: number) {
    const tones = this.form.controls.tones;
    if (tones.length > 2) tones.removeAt(index);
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
    const fields = editor.kind === 'form' ? this.validFields() : editor.fields;
    if (editor.kind === 'form') {
      if (!fields) return;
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
      this.feedback.set(editor.kind === 'form' ? 'Color guardado.' : editor.item.isActive ? 'Color desactivado.' : 'Color activado.');
      clearTimeout(this.feedbackTimer);
      this.feedbackTimer = setTimeout(() => this.feedback.set(''), 3500);
      await this.load();
    } catch (error) {
      if (this.isCurrent(scope, tenantId)) this.formError.set(this.message(error, 'No fue posible guardar el color.'));
    } finally {
      if (this.isCurrent(scope, tenantId)) this.saving.set(false);
    }
  }

  private validFields(): ProductColorFields | undefined {
    const { isActive, tones, patternName, ...fields } = this.form.getRawValue();
    if (!fields.name.trim() || !fields.code.trim() || this.form.controls.name.invalid || this.form.controls.code.invalid ||
      this.form.controls.description.invalid) {
      this.formError.set('Completa el nombre y el código y revisa la longitud de los campos.');
      return;
    }
    const base = { ...fields, isActive: isActive === 'true' };
    if (fields.type === 'PATTERN') {
      if (!patternName.trim() || this.form.controls.patternName.invalid) {
        this.formError.set('Indica el nombre del estampado.');
        return;
      }
      return { ...base, tones: [], patternName };
    }
    if (this.form.controls.tones.invalid) {
      this.formError.set('Introduce códigos HEX válidos con formato #RRGGBB.');
      return;
    }
    const normalized = tones.map((tone) => tone.trim().toUpperCase());
    if (fields.type === 'MULTICOLOR' && new Set(normalized).size !== normalized.length) {
      this.formError.set('Los tonos del multicolor deben ser distintos.');
      return;
    }
    return { ...base, tones: normalized, patternName: null };
  }

  private toneControl(hex: string) { return this.fb.control(hex, validHex); }

  private setTones(tones: readonly string[]) {
    this.form.setControl('tones', this.fb.array(tones.map((tone) => this.toneControl(tone))));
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
    if (error.status < 500 && typeof message === 'string') return message;
    return fallback;
  }
}
