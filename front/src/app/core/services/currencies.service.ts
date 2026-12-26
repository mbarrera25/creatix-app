import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from './auth.service';
import { CatalogPage } from './catalog-page';
import { environment } from '../../../environments/environment';

export const currenciesRoute = '/configuracion/catalogos/monedas';

export interface Currency {
  id: string;
  code: string;
  kind: 'FIAT' | 'CRYPTO';
  name: string;
  symbol: string;
  precision: number;
  isActive: boolean;
}

export interface TenantCurrency extends Currency {
  enabled: boolean;
  disableReason: string | null;
}

export interface CurrencyStats {
  enabled: number;
  baseCurrency: Currency | null;
  defaultCurrency: Currency | null;
  baseChangeReason: string | null;
  financialCheck: 'checked' | 'not_applicable';
}

export interface CurrencyQuery {
  page: number;
  pageSize: number;
  search: string;
  enabled: '' | 'true' | 'false';
}

export interface CurrencyPage extends CatalogPage<TenantCurrency> {
  totalPages: number;
  stats: CurrencyStats;
}

export interface CurrencySettings {
  baseCurrencyId?: string;
  defaultCurrencyId?: string;
}

@Injectable({ providedIn: 'root' })
export class CurrenciesService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly url = `${environment.apiUrl}/tenants/active/catalogs/currencies`;

  list({ enabled, ...pagination }: CurrencyQuery) {
    return firstValueFrom(this.http.get<CurrencyPage>(this.url, {
      ...this.options(), params: { ...pagination, ...(enabled ? { enabled } : {}) },
    }));
  }

  setStatus(currencyId: string, enabled: boolean) {
    return firstValueFrom(this.http.patch<void>(`${this.url}/${currencyId}/status`, { enabled }, this.options()));
  }

  updateSettings(settings: CurrencySettings) {
    return firstValueFrom(this.http.patch<void>(`${this.url}/settings`, settings, this.options()));
  }

  private options() {
    const token = this.auth.getAccessToken();
    return { headers: token ? { Authorization: `Bearer ${token}` } : undefined };
  }
}
