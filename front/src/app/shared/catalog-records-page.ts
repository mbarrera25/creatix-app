import { HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { AbstractControl, FormBuilder, Validators } from '@angular/forms';
import { CxMenuAction } from '@creatix/components';
import { AuthService } from '../core/services/auth.service';
import {
  CatalogRecord, CatalogRecordFields, CatalogRecordPage, CatalogRecordQuery,
  CatalogRecordsApi,
} from '../core/services/catalog-records-api';
import { TenantUsersService } from '../core/services/tenant-users.service';

type Editor<Record extends CatalogRecord> = { kind: 'form'; item?: Record }
  | { kind: 'status'; item: Record; fields?: CatalogRecordFields };
const initialQuery: CatalogRecordQuery = { page: 1, pageSize: 10, search: '', status: '' };
const requiredText = ({ value }: AbstractControl<string>) => value.trim() ? null : { required: true };

export class CatalogRecordsPage<Record extends CatalogRecord = CatalogRecord> {
  private readonly auth = inject(AuthService);
  private readonly users = inject(TenantUsersService);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly tenantId = computed(() => this.auth.tenant()?.id);
  private scope = 0;
  private request = 0;
  private searchTimer?: ReturnType<typeof setTimeout>;
  private feedbackTimer?: ReturnType<typeof setTimeout>;

  readonly query = signal(initialQuery);
  readonly result = signal<CatalogRecordPage<Record> | null>(null);
  readonly canManage = signal(false);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly permissionError = signal('');
  readonly feedback = signal('');
  readonly formError = signal('');
  readonly conflict = signal<{ field: 'name' | 'code'; message: string } | null>(null);
  readonly editor = signal<Editor<Record> | null>(null);
  readonly form;
  readonly title = computed(() => {
    const editor = this.editor();
    if (!editor) return '';
    if (editor.kind === 'status') return `${editor.item.isActive ? 'Desactivar' : 'Activar'} ${editor.item.name}`;
    return editor.item ? `Editar ${this.labels.singular}` : this.createLabel;
  });
  readonly summary = computed(() => {
    const result = this.result();
    if (!result?.total) return `0 ${this.labels.plural}`;
    if (result.total === 1) return `1 de 1 ${this.labels.singular}`;
    const from = (result.page - 1) * result.pageSize;
    return `${from + 1}–${from + result.items.length} de ${result.total} ${this.labels.plural}`;
  });

  constructor(
    private readonly api: CatalogRecordsApi<Record>,
    readonly labels: { singular: string; plural: string; capitalized: string; masculine?: boolean },
    readonly limits: { name: number; code: number; description: number },
    readonly pageSizes: readonly CatalogRecordQuery['pageSize'][] = [10, 20, 50],
  ) {
    this.form = this.fb.group({
      name: ['', [requiredText, Validators.maxLength(limits.name)]],
      code: ['', [requiredText, Validators.maxLength(limits.code)]],
      description: ['', Validators.maxLength(limits.description)],
      isActive: ['true'],
    });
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

  get createLabel() {
    return `${this.labels.masculine ? 'Nuevo' : 'Nueva'} ${this.labels.singular}`;
  }

  get activeLabel() {
    return this.labels.masculine ? 'Activo' : 'Activa';
  }

  search(search: string) {
    this.query.update((query) => ({ ...query, search, page: 1 }));
    this.loading.set(true);
    ++this.request;
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => void this.load(), 180);
  }

  filterStatus(status: string) {
    if (status === '' || status === 'active' || status === 'inactive') this.changeQuery({ status, page: 1 });
  }

  changePageSize(value: string) {
    const pageSize = this.pageSizes.find((size) => size === Number(value));
    if (pageSize) this.changeQuery({ pageSize, page: 1 });
  }

  changeQuery(changes: Partial<CatalogRecordQuery>) {
    this.query.update((query) => ({ ...query, ...changes }));
    void this.load();
  }

  clearFilters() {
    this.changeQuery({ page: 1, search: '', status: '', type: undefined });
  }

  fieldError(field: keyof CatalogRecordFields) {
    const conflict = this.conflict();
    if (conflict?.field === field) return conflict.message;
    const control = this.form.controls[field];
    if (!control.touched) return '';
    if (control.hasError('required')) return 'Completa este campo.';
    const maxLength = control.getError('maxlength')?.requiredLength;
    return maxLength ? `Usa hasta ${maxLength} caracteres.` : '';
  }

  clearConflict(field: 'name' | 'code') {
    if (this.conflict()?.field !== field) return;
    this.conflict.set(null);
    this.formError.set('');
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
        this.error.set(`Selecciona una empresa activa para consultar sus ${this.labels.plural}.`);
        return;
      }
      const result = await this.api.list(this.query());
      if (current()) {
        this.result.set(result);
        this.query.update((query) => ({ ...query, page: result.page }));
      }
    } catch (error) {
      if (current()) this.error.set(this.message(error, `No fue posible cargar ${this.labels.masculine ? 'los' : 'las'} ${this.labels.plural}.`));
    } finally {
      if (current()) this.loading.set(false);
    }
  }

  actions(item: CatalogRecord): CxMenuAction[] {
    const disabled = this.saving() || this.loading();
    return [
      { id: 'edit', label: 'Editar', icon: 'm14 5 5 5M4 20l4-1L21 6l-4-4L4 15z', disabled },
      {
        id: 'status', label: item.isActive ? 'Desactivar' : 'Activar', separatorBefore: true, destructive: item.isActive, disabled,
        icon: item.isActive ? 'M5 5l14 14m-7-16a9 9 0 1 0 0 18 9 9 0 0 0 0-18' : 'm5 12 4 4L19 6',
      },
    ];
  }

  selectAction(action: string, item: Record) {
    if (!this.canManage() || this.saving() || this.loading()) return;
    if (action === 'edit') this.openForm(item);
    if (action === 'status') this.open({ kind: 'status', item });
  }

  openForm(item?: Record) {
    if (!this.canManage() || this.saving() || this.loading()) return;
    this.resetForm(item);
    this.open({ kind: 'form', item });
  }

  protected resetForm(item?: Record) {
    this.form.reset({
      name: item?.name ?? '', code: item?.code ?? '', description: item?.description ?? '', isActive: String(item?.isActive ?? true),
    });
  }

  protected formFields(): CatalogRecordFields {
    const { name, code, description, isActive } = this.form.getRawValue();
    return { name, code, description: description.trim() || null, isActive: isActive === 'true' };
  }

  protected validateForm() {
    this.form.markAllAsTouched();
    return this.form.valid;
  }

  protected handleSaveError(_error: unknown) {}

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
      if (!this.validateForm()) {
        this.formError.set(this.form.invalid ? 'Completa el nombre y el código y revisa la longitud de los campos.' : '');
        return;
      }
      fields = this.formFields();
      if (editor.item && fields.isActive !== editor.item.isActive) {
        this.open({ kind: 'status', item: editor.item, fields });
        return;
      }
    }

    const scope = this.scope;
    const tenantId = this.tenantId();
    this.saving.set(true);
    this.formError.set('');
    this.conflict.set(null);
    try {
      if (fields) await this.api.save(editor.item?.id, fields);
      else if (editor.kind === 'status') await this.api.setStatus(editor.item.id, !editor.item.isActive);
      if (!this.isCurrent(scope, tenantId)) return;
      this.editor.set(null);
      const action = editor.kind === 'form' ? 'guardad' : editor.item.isActive ? 'desactivad' : 'activad';
      this.feedback.set(`${this.labels.capitalized} ${action}${this.labels.masculine ? 'o' : 'a'}.`);
      clearTimeout(this.feedbackTimer);
      this.feedbackTimer = setTimeout(() => this.feedback.set(''), 3500);
      await this.load();
    } catch (error) {
      if (this.isCurrent(scope, tenantId)) {
        const message = this.message(error, `No fue posible guardar ${this.labels.masculine ? 'el' : 'la'} ${this.labels.singular}.`);
        if (error instanceof HttpErrorResponse && error.status === 409) {
          if (editor.kind === 'status' && fields) this.editor.set({ kind: 'form', item: editor.item });
          if (message.includes('con ese código')) this.conflict.set({ field: 'code', message });
          if (message.includes('con ese nombre')) this.conflict.set({ field: 'name', message });
        }
        this.handleSaveError(error);
        this.formError.set(message);
      }
    } finally {
      if (this.isCurrent(scope, tenantId)) this.saving.set(false);
    }
  }

  private open(editor: Editor<Record>) {
    this.formError.set('');
    this.conflict.set(null);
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
