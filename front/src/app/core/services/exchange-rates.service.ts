import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from './auth.service';
import { CatalogPage } from './catalog-page';
import { environment } from '../../../environments/environment';

export const exchangeRatesRoute = '/configuracion/catalogos/tasas-de-cambio';
export const rateSources = {
  MANUAL: 'Manual', BCV: 'BCV', BINANCE_P2P: 'Binance P2P', OTHER: 'Otra',
} as const;
export const rateMethods = { MANUAL: 'Manual', AUTOMATIC: 'Automática' } as const;
export const rateStates = { current: 'Vigente', historical: 'Histórica', scheduled: 'Programada' } as const;
export const syncModes = { MANUAL: 'Manual', AUTOMATIC: 'Automático' } as const;
export const runStates = { SUCCESS: 'Completada', PARTIAL: 'Con fallos parciales', FAILED: 'Fallida' } as const;
export const pairStates = { UPDATED: 'Actualizada', UNCHANGED: 'Sin cambios', ERROR: 'Error' } as const;

type Provider = keyof typeof rateSources;
type CaptureMethod = keyof typeof rateMethods;
type Mode = keyof typeof syncModes;

export interface PairIds {
  sourceCurrencyId: string;
  targetCurrencyId: string;
}

export interface RateInput extends PairIds {
  rate: string;
  effectiveAt: string;
  provider: Provider;
  sourceReference: string;
  notes: string;
}

export interface RateEntry extends PairIds {
  id: string;
  rate: string;
  provider: Provider;
  captureMethod: CaptureMethod;
  sourceCode: string;
  targetCode: string;
  effectiveAt: string;
  capturedAt: string;
  createdAt: string;
  status: keyof typeof rateStates;
  sourceReference: string | null;
}

export interface RateDetail extends RateEntry {
  notes: string | null;
  createdBy: string | null;
  readingId: string | null;
  metadata: Record<string, string | number> | null;
}

export interface RateQuery extends PairIds {
  page: number;
  pageSize: number;
  search: string;
  provider: string;
  captureMethod: string;
  status: string;
  from: string;
  to: string;
  sort: string;
}

interface PairResult {
  pair: string;
  status: keyof typeof pairStates;
  error?: string;
  queriedAt: string;
}

interface SyncRun {
  runId: string;
  finishedAt: string;
  status: keyof typeof runStates;
  errors: number;
  results: PairResult[];
}

interface SupportedPair extends Partial<PairIds> {
  key: string;
  provider: Provider;
  enabled: boolean;
  eligible: boolean;
  lastResult: PairResult | null;
}

interface RateCurrency {
  id: string;
  code: string;
  name: string;
  enabled: boolean;
}

interface Indicators {
  mode: Mode;
  lastRun: SyncRun | null;
  currentPairs: number;
  currentRates: Array<SupportedPair & { rate: Pick<RateEntry, 'id' | 'rate' | 'effectiveAt' | 'capturedAt'> | null }>;
  currencies: RateCurrency[];
}

interface SyncSettings {
  mode: Mode;
  pairs: SupportedPair[];
  lastRun: SyncRun | null;
  schedule: { days: string[]; times: string[]; timeZone: string; enabled: boolean };
}

@Injectable({ providedIn: 'root' })
export class ExchangeRatesApi {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly url = `${environment.apiUrl}/tenants/active/catalogs/exchange-rates`;

  list(query: RateQuery) {
    const params = Object.fromEntries(Object.entries(query).filter(([, value]) => value !== '')) as Record<string, string | number>;
    return firstValueFrom(this.http.get<CatalogPage<RateEntry> & { totalPages: number }>(this.url, { ...this.options(), params }));
  }

  detail(id: string) {
    return firstValueFrom(this.http.get<RateDetail>(this.url + '/' + id, this.options()));
  }

  resolve(pair: PairIds, provider: Provider, captureMethod: CaptureMethod) {
    return firstValueFrom(this.http.get<{ status: 'available' | 'unavailable'; rate?: string }>(this.url + '/resolve', {
      ...this.options(), params: { ...pair, provider, captureMethod },
    }));
  }

  indicators() {
    return firstValueFrom(this.http.get<Indicators>(this.url + '/indicators', this.options()));
  }

  create(input: RateInput) {
    return firstValueFrom(this.http.post<{ id: string }>(this.url, input, this.options()));
  }

  settings() {
    return firstValueFrom(this.http.get<SyncSettings>(this.url + '/settings', this.options()));
  }

  updateSettings(mode: Mode, pairs: string[]) {
    return firstValueFrom(this.http.patch<void>(this.url + '/settings', { mode, pairs }, this.options()));
  }

  synchronize() {
    return firstValueFrom(this.http.post<SyncRun>(this.url + '/sync', {}, this.options()));
  }

  private options() {
    const token = this.auth.getAccessToken();
    return { headers: token ? { Authorization: 'Bearer ' + token } : undefined };
  }
}
