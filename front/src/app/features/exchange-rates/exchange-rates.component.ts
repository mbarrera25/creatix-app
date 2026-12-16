import { HttpErrorResponse } from '@angular/common/http';
import { settingsBreadcrumbs } from '../settings/settings-directory';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  CxActionMenu, CxBadge, CxBreadcrumb, CxButton, CxCard, CxDrawer, CxEmptyState, CxMenuAction,
  CxPageHeader, CxPagination, CxStatCard, CxTable, CxTableToolbar,
} from '@creatix/components';
import { AuthService } from '../../core/services/auth.service';
import { TenantUsersService } from '../../core/services/tenant-users.service';
import { ExchangeRateDisplayPipe } from './exchange-rate-display.pipe';
import {
  ExchangeRatesApi, PairIds, RateDetail, RateEntry, RateInput, RateQuery,
  pairStates, rateMethods, rateSources, rateStates, runStates, syncModes,
} from '../../core/services/exchange-rates.service';

type Drawer = 'new' | 'detail' | 'settings' | 'confirm';
const initialQuery: RateQuery = {
  page: 1, pageSize: 10, search: '', sourceCurrencyId: '', targetCurrencyId: '',
  provider: '', captureMethod: '', status: '', from: '', to: '', sort: '-effectiveAt',
};
const dayNames: Record<string, string> = { Mon: 'lun', Tue: 'mar', Wed: 'mié', Thu: 'jue', Fri: 'vie', Sat: 'sáb', Sun: 'dom' };
const timeZone = 'America/Caracas';
const dateTimeFormatter = new Intl.DateTimeFormat('es-VE', { dateStyle: 'short', timeStyle: 'short', timeZone });
const localFormatter = new Intl.DateTimeFormat('sv-SE', {
  timeZone, dateStyle: 'short', timeStyle: 'short', hourCycle: 'h23',
});
const offsetFormatter = new Intl.DateTimeFormat('en', { timeZone, timeZoneName: 'longOffset' });

function withCaracasOffset(value: string) {
  const clock = new Date(value + 'Z');
  if (!Number.isFinite(+clock)) return '';
  const offset = offsetFormatter.formatToParts(clock).find((part) => part.type === 'timeZoneName')?.value.slice(3);
  return offset ? value + offset : '';
}

function nextDate(value: string) {
  const date = new Date(value + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

@Component({
  selector: 'app-exchange-rates',
  imports: [
    FormsModule, CxActionMenu, CxBadge, CxBreadcrumb, CxButton, CxCard, CxDrawer, CxEmptyState,
    CxPageHeader, CxPagination, CxStatCard, CxTable, CxTableToolbar, ExchangeRateDisplayPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './exchange-rates.component.html',
  styleUrl: './exchange-rates.component.scss',
})
export class ExchangeRatesComponent {
  private readonly api = inject(ExchangeRatesApi);
  private readonly auth = inject(AuthService);
  private readonly users = inject(TenantUsersService);
  private tenantScope = 0;
  private listRequest = 0;
  private summaryRequest = 0;
  private drawerRequest = 0;
  private feedbackTimer?: ReturnType<typeof setTimeout>;
  private searchTimer?: ReturnType<typeof setTimeout>;

  readonly breadcrumbs = settingsBreadcrumbs('finanzas', { label: 'Tasas de cambio' });
  readonly providers = rateSources;
  readonly providerOptions = Object.keys(rateSources) as Array<keyof typeof rateSources>;
  readonly methods = rateMethods;
  readonly states = rateStates;
  readonly modes = syncModes;
  readonly runs = runStates;
  readonly pairStates = pairStates;
  readonly query = signal(initialQuery);
  readonly rates = signal<Awaited<ReturnType<ExchangeRatesApi['list']>> | null>(null);
  readonly indicators = signal<Awaited<ReturnType<ExchangeRatesApi['indicators']>> | null>(null);
  readonly currencies = computed(() => this.indicators()?.currencies ?? []);
  readonly enabled = computed(() => this.currencies().filter((currency) => currency.enabled));
  readonly canManage = signal(false);
  readonly permissionError = signal('');
  readonly listError = signal('');
  readonly summaryError = signal('');
  readonly drawerError = signal('');
  readonly feedback = signal('');
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly drawer = signal<Drawer | null>(null);
  readonly detail = signal<RateDetail | null>(null);
  readonly settings = signal<Awaited<ReturnType<ExchangeRatesApi['settings']>> | null>(null);
  readonly draftMode = signal<keyof typeof syncModes>('MANUAL');
  readonly draftPairs = signal<string[]>([]);
  readonly draft = signal<RateInput>(this.newRate());
  readonly preview = signal<{ manual?: string; automatic?: string } | 'error' | null>(null);
  readonly canSync = computed(() => this.indicators()?.currentRates.some((pair) => pair.enabled && pair.eligible) ?? false);
  readonly title = computed(() => {
    const drawer = this.drawer();
    if (drawer === 'new') return 'Nueva tasa de cambio';
    if (drawer === 'detail') return 'Detalle de tasa';
    if (drawer === 'settings') return 'Configuración de sincronización';
    return 'Actualizar ahora';
  });
  readonly canSaveRate = computed(() => {
    const { sourceCurrencyId, targetCurrencyId, rate, effectiveAt } = this.draft();
    return !!sourceCurrencyId && !!targetCurrencyId && sourceCurrencyId !== targetCurrencyId &&
      /^\d{1,22}(?:\.\d{1,8})?$/.test(rate) && /[1-9]/.test(rate) && !!effectiveAt;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      ++this.tenantScope;
      clearTimeout(this.feedbackTimer);
      clearTimeout(this.searchTimer);
    });
    effect(() => {
      const tenant = this.auth.tenant()?.id;
      untracked(() => this.loadTenant(tenant));
    });
    effect(() => {
      const { sourceCurrencyId, targetCurrencyId, provider } = this.draft();
      if (this.drawer() === 'new') {
        untracked(() => void this.loadPreview({ sourceCurrencyId, targetCurrencyId }, provider));
      }
    });
  }

  formatDate(value: string | undefined) {
    return value ? dateTimeFormatter.format(new Date(value)) : '—';
  }

  currencyCode(id: string) {
    return this.currencies().find((currency) => currency.id === id)?.code ?? '';
  }

  formatDays(days: string[]) {
    return days.map((day) => dayNames[day]).join(', ');
  }

  errorReason(reason: string | undefined) {
    if (!reason) return '';
    const messages: Record<string, string> = {
      TIMEOUT: 'Tiempo de espera agotado', INVALID_EFFECTIVE_DATE: 'Fecha de vigencia inválida o ausente',
      INVALID_CURRENCY_BLOCK: 'Bloque de moneda inválido o ausente', INVALID_RATE: 'Tasa inválida',
      NO_VALID_PRICES: 'La muestra no contiene precios válidos', CURRENCIES_DISABLED: 'Habilita ambas monedas',
      PAIR_CONFIGURATION_CHANGED: 'El par cambió durante la consulta', HTTPS_REQUEST_FAILED: 'Falló la conexión HTTPS',
      TLS_CERTIFICATE_INVALID: 'No se pudo validar el certificado del proveedor',
      INVALID_RESPONSE: 'Respuesta del proveedor inválida', MEDIAN_OUT_OF_RANGE: 'Mediana fuera de rango',
    };
    return messages[reason] ?? reason.replace(/^HTTP_/, 'HTTP ');
  }

  changeQuery(changes: Partial<RateQuery>, debounce = false) {
    clearTimeout(this.searchTimer);
    ++this.listRequest;
    this.loading.set(true);
    this.query.update((query) => ({ ...query, page: 1, ...changes }));
    if (debounce) this.searchTimer = setTimeout(() => void this.loadList(), 180);
    else void this.loadList();
  }

  clearQuery() {
    this.changeQuery({ ...initialQuery, pageSize: this.query().pageSize });
  }

  setDate(field: 'from' | 'to', value: string) {
    this.changeQuery({ [field]: value });
  }

  async loadList() {
    const valid = this.inTenant();
    const request = ++this.listRequest;
    const current = () => valid() && request === this.listRequest;
    this.listError.set('');
    this.loading.set(true);
    try {
      const { from, to, ...query } = this.query();
      const result = await this.api.list({
        ...query, from: from ? withCaracasOffset(from + 'T00:00') : '',
        to: to ? withCaracasOffset(nextDate(to) + 'T00:00') : '',
      });
      if (current()) this.rates.set(result);
    } catch (error) {
      if (current()) this.listError.set(this.message(error, 'No fue posible consultar el historial.'));
    } finally {
      if (current()) this.loading.set(false);
    }
  }

  async loadIndicators() {
    const valid = this.inTenant();
    const request = ++this.summaryRequest;
    this.summaryError.set('');
    try {
      const indicators = await this.api.indicators();
      if (valid() && request === this.summaryRequest) this.indicators.set(indicators);
    } catch (error) {
      if (valid() && request === this.summaryRequest) this.summaryError.set(this.message(error, 'No fue posible consultar los indicadores.'));
    }
  }

  actions(item: RateEntry): CxMenuAction[] {
    const actions = [
      { id: 'detail', label: 'Ver detalle' },
      { id: 'history', label: 'Consultar historial del par' },
    ];
    if (this.canManage()) actions.push({
      id: 'new', label: 'Registrar nueva tasa para este par',
      ...(![item.sourceCurrencyId, item.targetCurrencyId].every((id) => this.enabled().some((currency) => currency.id === id))
        ? { disabled: true, description: 'Habilita ambas monedas primero.' } : {}),
    });
    return actions;
  }

  selectAction(action: string, item: RateEntry) {
    if (action === 'detail') void this.openDetail(item.id);
    if (action === 'history') this.changeQuery({ ...initialQuery, pageSize: this.query().pageSize,
      sourceCurrencyId: item.sourceCurrencyId, targetCurrencyId: item.targetCurrencyId });
    if (action === 'new') this.openNew(item);
  }

  openNew(pair?: PairIds) {
    if (!this.canManage() || this.saving()) return;
    this.draft.set(this.newRate(pair));
    this.preview.set(null);
    this.open('new');
  }

  updateDraft(changes: Partial<RateInput>) {
    this.draft.update((draft) => ({ ...draft, ...changes }));
  }

  async openDetail(id: string) {
    this.detail.set(null);
    await this.openWith('detail', () => this.api.detail(id), (value) => this.detail.set(value));
  }

  async openSettings() {
    this.settings.set(null);
    await this.openWith('settings', () => this.api.settings(), (settings) => {
      this.settings.set(settings);
      this.draftMode.set(settings.mode);
      this.draftPairs.set(settings.pairs.filter((pair) => pair.enabled).map((pair) => pair.key));
    });
  }

  openConfirm() {
    this.open('confirm');
  }

  changePair(key: string, enabled: boolean) {
    this.draftPairs.update((pairs) => enabled ? [...pairs, key] : pairs.filter((pair) => pair !== key));
  }

  close() {
    if (this.saving()) return;
    ++this.drawerRequest;
    this.drawer.set(null);
  }

  submit(): void {
    const drawer = this.drawer();
    if (drawer === 'new' && this.canSaveRate()) {
      const draft = this.draft();
      void this.save(async () => {
        await this.api.create({ ...draft, effectiveAt: withCaracasOffset(draft.effectiveAt) });
        return 'Tasa registrada.';
      });
      return;
    }
    if (drawer === 'settings' && this.settings()) {
      void this.save(async () => {
        await this.api.updateSettings(this.draftMode(), this.draftPairs());
        return 'Configuración de sincronización guardada.';
      });
      return;
    }
    if (drawer === 'confirm' && this.canSync()) {
      void this.save(async () => {
        const run = await this.api.synchronize();
        return 'Sincronización ' + this.runs[run.status].toLowerCase() + '.';
      });
    }
  }

  private async loadPreview(pair: PairIds, provider: RateInput['provider']) {
    this.preview.set(null);
    if (!pair.sourceCurrencyId || !pair.targetCurrencyId || pair.sourceCurrencyId === pair.targetCurrencyId) return;
    const inTenant = this.inTenant();
    const request = this.drawerRequest;
    const current = () => {
      const draft = this.draft();
      return inTenant() && request === this.drawerRequest && this.drawer() === 'new' &&
        draft.provider === provider && draft.sourceCurrencyId === pair.sourceCurrencyId && draft.targetCurrencyId === pair.targetCurrencyId;
    };
    try {
      const manual = this.api.resolve(pair, provider, 'MANUAL');
      const automatic = provider === 'BCV' || provider === 'BINANCE_P2P' ? this.api.resolve(pair, provider, 'AUTOMATIC') : null;
      const [registered, published] = await Promise.all([manual, automatic]);
      if (current()) this.preview.set({ manual: registered.rate, automatic: published?.rate });
    } catch {
      if (current()) this.preview.set('error');
    }
  }

  private open(drawer: Drawer) {
    this.drawerError.set('');
    ++this.drawerRequest;
    this.drawer.set(drawer);
  }

  private async openWith<T>(drawer: Drawer, read: () => Promise<T>, accept: (value: T) => void) {
    this.open(drawer);
    const request = this.drawerRequest;
    const valid = this.inTenant();
    try {
      const value = await read();
      if (valid() && request === this.drawerRequest) accept(value);
    } catch (error) {
      if (valid() && request === this.drawerRequest) this.drawerError.set(this.message(error, 'No fue posible cargar los datos.'));
    }
  }

  private async save(operation: () => Promise<string>) {
    if (!this.canManage() || this.saving()) return;
    const valid = this.inTenant();
    this.saving.set(true);
    this.drawerError.set('');
    try {
      const message = await operation();
      if (!valid()) return;
      this.drawer.set(null);
      this.feedback.set(message);
      clearTimeout(this.feedbackTimer);
      this.feedbackTimer = setTimeout(() => this.feedback.set(''), 5000);
      await Promise.all([this.loadList(), this.loadIndicators()]);
    } catch (error) {
      if (valid()) this.drawerError.set(this.message(error, 'No fue posible completar la operación.'));
    } finally {
      if (valid()) this.saving.set(false);
    }
  }

  private loadTenant(tenant: string | undefined) {
    ++this.tenantScope;
    clearTimeout(this.feedbackTimer);
    clearTimeout(this.searchTimer);
    this.rates.set(null);
    this.indicators.set(null);
    this.canManage.set(false);
    this.permissionError.set('');
    this.drawer.set(null);
    this.feedback.set('');
    this.query.set(initialQuery);
    this.saving.set(false);
    if (!tenant) {
      this.listError.set('Selecciona una empresa activa.');
      this.loading.set(false);
      return;
    }
    const valid = this.inTenant();
    void this.users.permissions().then((result) => {
      if (valid()) this.canManage.set(result.permissions.includes('CATALOGS_MANAGE'));
    }).catch((error: unknown) => {
      if (valid()) this.permissionError.set(this.message(error, 'No fue posible consultar tus permisos.'));
    });
    void this.loadList();
    void this.loadIndicators();
  }

  private inTenant() {
    const scope = this.tenantScope;
    const tenant = this.auth.tenant()?.id;
    return () => scope === this.tenantScope && tenant === this.auth.tenant()?.id;
  }

  private newRate(pair?: PairIds): RateInput {
    return {
      sourceCurrencyId: pair?.sourceCurrencyId ?? '', targetCurrencyId: pair?.targetCurrencyId ?? '',
      rate: '', effectiveAt: localFormatter.format(new Date()).replace(' ', 'T'),
      provider: 'MANUAL', sourceReference: '', notes: '',
    };
  }

  private message(error: unknown, fallback: string) {
    if (!(error instanceof HttpErrorResponse)) return fallback;
    if (error.status === 403) return 'Tu rol no tiene permiso para esta operación de catálogos.';
    const message: unknown = error.error?.message;
    if (error.status < 500 && typeof message === 'string') return message;
    if (error.status === 400) return 'Revisa los campos del formulario y la fecha ingresada.';
    return fallback;
  }
}
