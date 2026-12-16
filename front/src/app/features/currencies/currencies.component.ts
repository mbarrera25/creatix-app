import { HttpErrorResponse } from '@angular/common/http';
import { settingsBreadcrumbs } from '../settings/settings-directory';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  CxActionMenu, CxBadge, CxBreadcrumb, CxButton, CxCard, CxDrawer, CxEmptyState, CxMenuAction,
  CxPageHeader, CxPagination, CxStatCard, CxTable, CxTableToolbar,
} from '@creatix/components';
import { AuthService } from '../../core/services/auth.service';
import {
  CurrenciesService, Currency, CurrencyPage, CurrencyQuery, CurrencySettings, CurrencyStats, TenantCurrency,
} from '../../core/services/currencies.service';
import { TenantUsersService } from '../../core/services/tenant-users.service';

type Preference = 'base' | 'default';
type Draft = Record<Preference, Currency | null>;
type Dialog = 'settings' | 'confirmBase' | TenantCurrency | null;

const initialQuery: CurrencyQuery = { page: 1, pageSize: 10, search: '', enabled: '' };
const choicesQuery: CurrencyQuery = { ...initialQuery, pageSize: 20, enabled: 'true' };

@Component({
  selector: 'app-currencies',
  imports: [
    FormsModule, CxActionMenu, CxBadge, CxBreadcrumb, CxButton, CxCard, CxDrawer,
    CxEmptyState, CxPageHeader, CxPagination, CxStatCard, CxTable, CxTableToolbar,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './currencies.component.html',
  styleUrl: './currencies.component.scss',
})
export class CurrenciesComponent {
  private readonly api = inject(CurrenciesService);
  private readonly auth = inject(AuthService);
  private readonly users = inject(TenantUsersService);
  private scope = 0;
  private destroyed = false;
  private listRequest = 0;
  private choicesRequest = 0;
  private searchTimer?: ReturnType<typeof setTimeout>;
  private feedbackTimer?: ReturnType<typeof setTimeout>;

  readonly breadcrumbs = settingsBreadcrumbs('finanzas', { label: 'Monedas' });
  readonly query = signal(initialQuery);
  readonly result = signal<CurrencyPage | null>(null);
  readonly canManage = signal(false);
  readonly permissionError = signal('');
  readonly loading = signal(true);
  readonly error = signal('');
  readonly saving = signal(false);
  readonly feedback = signal('');
  readonly dialog = signal<Dialog>(null);
  readonly formError = signal('');
  readonly optionsError = signal('');
  readonly optionsLoading = signal(false);
  readonly choices = signal<CurrencyPage | null>(null);
  readonly choiceSearch = signal('');
  readonly editingStats = signal<CurrencyStats | null>(null);
  readonly draft = signal<Draft>({ base: null, default: null });

  readonly title = computed(() => {
    const dialog = this.dialog();
    if (dialog === 'settings') return 'Configurar monedas';
    if (dialog === 'confirmBase') return this.editingStats()?.baseCurrency ? 'Cambiar moneda base' : 'Establecer moneda base';
    return dialog ? `Deshabilitar ${dialog.code}` : '';
  });

  readonly summary = computed(() => {
    const list = this.result();
    if (!list?.total) return '0 monedas';
    const offset = (list.page - 1) * list.pageSize;
    return `${offset + 1}–${offset + list.items.length} de ${list.total} monedas`;
  });
  readonly baseOptions = computed(() => this.optionsFor('base'));
  readonly defaultOptions = computed(() => this.optionsFor('default'));
  readonly canSave = computed(() => {
    const { base, default: preferred } = this.draft();
    return !!base && !!preferred && !this.optionsLoading() && !this.optionsError()
      && Object.keys(this.settingsChanges()).length > 0;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      clearTimeout(this.searchTimer);
      clearTimeout(this.feedbackTimer);
    });
    effect(() => {
      const tenantId = this.auth.tenant()?.id;
      untracked(() => this.loadTenant(tenantId));
    });
  }

  setQuery(changes: Partial<CurrencyQuery>, debounce = false) {
    this.query.update((query) => ({ ...query, ...changes }));
    clearTimeout(this.searchTimer);
    ++this.listRequest;
    this.loading.set(true);
    if (debounce) {
      this.searchTimer = setTimeout(() => void this.load(), 180);
    } else {
      void this.load();
    }
  }

  filterStatus(value: string) {
    if (value === '' || value === 'true' || value === 'false') {
      this.setQuery({ enabled: value, page: 1 });
    }
  }

  async load() {
    clearTimeout(this.searchTimer);
    const current = this.inTenantScope();
    const request = ++this.listRequest;
    const latest = () => current() && request === this.listRequest;
    this.loading.set(true);
    this.error.set('');
    try {
      if (!this.auth.tenant()?.id) {
        this.error.set('Selecciona una empresa activa para consultar sus monedas.');
        return;
      }
      const result = await this.api.list(this.query());
      if (latest()) {
        this.result.set(result);
        this.query.update((query) => ({ ...query, page: result.page }));
      }
    } catch (error) {
      if (latest()) this.error.set(this.message(error, 'No fue posible consultar las monedas.'));
    } finally {
      if (latest()) this.loading.set(false);
    }
  }

  actions(item: TenantCurrency): CxMenuAction[] {
    const stats = this.result()?.stats;
    const busy = this.saving() || this.loading();
    const eligibility = !item.enabled ? 'Habilita esta moneda primero.' : this.unavailableReason(item);
    const baseReason = stats?.baseChangeReason ?? (stats?.baseCurrency?.id === item.id ? 'Ya es la moneda base.' : eligibility);
    const defaultReason = stats?.defaultCurrency?.id === item.id ? 'Ya es la moneda predeterminada.' : eligibility;
    const statusReason = item.enabled ? item.disableReason : this.unavailableReason(item);
    return [
      { id: 'status', label: item.enabled ? 'Deshabilitar' : 'Habilitar', destructive: item.enabled,
        description: statusReason ?? undefined, disabled: busy || !!statusReason },
      { id: 'base', label: 'Establecer como moneda base', description: baseReason ?? undefined,
        disabled: busy || !!baseReason, separatorBefore: true },
      { id: 'default', label: 'Establecer como predeterminada', description: defaultReason ?? undefined,
        disabled: busy || !!defaultReason },
    ];
  }

  selectAction(action: string, item: TenantCurrency) {
    if (!this.canManage() || this.loading() || this.actions(item).find((entry) => entry.id === action)?.disabled) return;
    if (action === 'base' || action === 'default') {
      this.openSettings({ preference: action, item });
    } else if (action === 'status' && item.enabled) {
      this.formError.set('');
      this.dialog.set(item);
    } else if (action === 'status') {
      void this.save(() => this.api.setStatus(item.id, true), `${item.code} habilitada.`);
    }
  }

  openSettings(selection?: { preference: Preference; item: TenantCurrency }) {
    if (!this.canManage() || this.loading() || this.saving()) return;
    this.formError.set('');
    this.choices.set(null);
    this.choiceSearch.set('');
    this.editingStats.set(null);
    this.draft.set({ base: null, default: null });
    this.dialog.set('settings');
    void this.loadChoices(1, selection);
  }

  async loadChoices(page = 1, selection?: { preference: Preference; item: TenantCurrency }) {
    const current = this.inTenantScope();
    const request = ++this.choicesRequest;
    const latest = () => current() && request === this.choicesRequest;
    this.optionsLoading.set(true);
    this.optionsError.set('');
    try {
      const response = await this.api.list({ ...choicesQuery, page, search: this.choiceSearch() });
      if (!latest()) return;
      this.choices.set(response);
      if (!this.editingStats()) {
        this.editingStats.set(response.stats);
        this.draft.set({ base: response.stats.baseCurrency, default: response.stats.defaultCurrency });
        if (selection && !(selection.preference === 'base' && response.stats.baseChangeReason)) {
          this.draft.update((draft) => ({ ...draft, [selection.preference]: selection.item }));
        }
      }
    } catch (error) {
      if (latest()) this.optionsError.set(this.message(error, 'No fue posible consultar las monedas habilitadas.'));
    } finally {
      if (latest()) this.optionsLoading.set(false);
    }
  }

  selectPreference(preference: Preference, id: string) {
    const items = preference === 'base' ? this.baseOptions() : this.defaultOptions();
    const selected = items.find((item) => item.id === id) ?? null;
    this.draft.update((draft) => ({ ...draft, [preference]: selected }));
    this.formError.set('');
  }

  close() {
    if (this.saving()) return;
    ++this.choicesRequest;
    this.formError.set('');
    this.dialog.set(this.dialog() === 'confirmBase' ? 'settings' : null);
  }

  submit() {
    const dialog = this.dialog();
    if (!dialog || !this.canManage() || this.saving()) return;
    if (typeof dialog !== 'string') {
      void this.save(() => this.api.setStatus(dialog.id, false), `${dialog.code} deshabilitada.`);
      return;
    }
    if (!this.canSave()) return;
    const settings = this.settingsChanges();
    if (dialog === 'settings' && settings.baseCurrencyId) {
      this.dialog.set('confirmBase');
      return;
    }
    void this.save(() => this.api.updateSettings(settings), 'Configuración monetaria guardada.');
  }

  usage(item: TenantCurrency) {
    const stats = this.result()?.stats;
    const base = stats?.baseCurrency?.id === item.id;
    const preferred = stats?.defaultCurrency?.id === item.id;
    return { base, preferred };
  }

  private optionsFor(preference: Preference) {
    const options = new Map<string, Currency>();
    const stats = this.editingStats();
    const current = preference === 'base' ? stats?.baseCurrency : stats?.defaultCurrency;
    for (const item of [current, this.draft()[preference], ...(this.choices()?.items ?? [])]) {
      if (item && (item.isActive || item.id === current?.id)) options.set(item.id, item);
    }
    return [...options.values()];
  }

  private settingsChanges(): CurrencySettings {
    const stats = this.editingStats();
    const { base, default: preferred } = this.draft();
    return {
      ...(base && base.id !== stats?.baseCurrency?.id ? { baseCurrencyId: base.id } : {}),
      ...(preferred && preferred.id !== stats?.defaultCurrency?.id ? { defaultCurrencyId: preferred.id } : {}),
    };
  }

  private unavailableReason(item: TenantCurrency) {
    return item.isActive ? null : 'Moneda retirada del catálogo global.';
  }

  private async save(operation: () => Promise<void>, success: string) {
    if (this.saving() || !this.canManage()) return;
    const current = this.inTenantScope();
    this.saving.set(true);
    this.formError.set('');
    this.feedback.set('');
    try {
      await operation();
      if (!current()) return;
      this.dialog.set(null);
      this.showFeedback(success);
      await this.load();
    } catch (error) {
      if (!current()) return;
      const message = this.message(error, 'No fue posible guardar los cambios.');
      if (this.dialog()) this.formError.set(message);
      else this.showFeedback(message);
    } finally {
      if (current()) this.saving.set(false);
    }
  }

  private showFeedback(message: string) {
    this.feedback.set(message);
    clearTimeout(this.feedbackTimer);
    this.feedbackTimer = setTimeout(() => this.feedback.set(''), 4500);
  }

  private loadTenant(tenantId: string | undefined) {
    ++this.scope;
    clearTimeout(this.searchTimer);
    clearTimeout(this.feedbackTimer);
    const current = this.inTenantScope();
    this.query.set(initialQuery);
    this.result.set(null);
    this.dialog.set(null);
    this.canManage.set(false);
    this.permissionError.set('');
    this.saving.set(false);
    this.feedback.set('');
    if (tenantId) {
      void this.users.permissions().then((access) => {
        if (current()) this.canManage.set(access.permissions.includes('CATALOGS_MANAGE'));
      }).catch((error: unknown) => {
        if (current()) this.permissionError.set(this.message(error, 'No fue posible verificar los permisos.'));
      });
    }
    void this.load();
  }

  private inTenantScope() {
    const scope = this.scope;
    const tenantId = this.auth.tenant()?.id;
    return () => !this.destroyed && this.scope === scope && this.auth.tenant()?.id === tenantId;
  }

  private message(error: unknown, fallback: string) {
    if (!(error instanceof HttpErrorResponse)) return fallback;
    if (error.status === 401) return 'Tu sesión expiró. Vuelve a iniciar sesión.';
    if (error.status === 403) return 'Tu rol no tiene permiso para realizar esta operación de catálogos.';
    const message: unknown = error.error?.message;
    return error.status < 500 && typeof message === 'string' ? message : fallback;
  }
}
