import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from './auth.service';
import { CatalogPage } from './catalog-page';
import { environment } from '../../../environments/environment';

export const unitDimensions = {
  QUANTITY: 'Cantidad',
  LENGTH: 'Longitud',
  AREA: 'Superficie',
  MASS: 'Masa',
  VOLUME: 'Volumen',
  TIME: 'Tiempo',
} as const;

export type UnitDimension = keyof typeof unitDimensions;
export type UnitOrigin = 'STANDARD' | 'COMPANY';

export interface UnitOfMeasureFields {
  name: string;
  code: string;
  symbol: string;
  dimension: UnitDimension;
  conversionFactor: string;
  description: string | null;
  isActive: boolean;
}

export interface UnitOfMeasure extends UnitOfMeasureFields {
  id: string;
  origin: UnitOrigin;
  isBaseUnit: boolean;
}

export interface UnitOfMeasureQuery {
  page: number;
  pageSize: 10 | 20 | 50;
  search: string;
  status: '' | 'active' | 'inactive';
  dimension: '' | UnitDimension;
  origin: '' | UnitOrigin;
}

export interface UnitOfMeasurePage extends CatalogPage<UnitOfMeasure> {
  totalPages: number;
  bases: UnitOfMeasure[];
  stats: { total: number; active: number; inactive: number };
}

export const unitsOfMeasureRoute = '/configuracion/catalogos/produccion/unidades-de-medida';

@Injectable({ providedIn: 'root' })
export class UnitsOfMeasureService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly url = `${environment.apiUrl}/tenants/active/catalogs/units-of-measure`;

  list({ status, dimension, origin, ...pagination }: UnitOfMeasureQuery) {
    return firstValueFrom(this.http.get<UnitOfMeasurePage>(this.url, {
      ...this.options(),
      params: { ...pagination, ...(status ? { status } : {}), ...(dimension ? { dimension } : {}), ...(origin ? { origin } : {}) },
    }));
  }

  listActive({ dimension, search, page }: Pick<UnitOfMeasureQuery, 'dimension' | 'search' | 'page'>) {
    return firstValueFrom(this.http.get<UnitOfMeasurePage>(`${this.url}/active`, {
      ...this.options(), params: { search, page, ...(dimension ? { dimension } : {}) },
    }));
  }

  save(id: string | undefined, fields: UnitOfMeasureFields) {
    return firstValueFrom(id
      ? this.http.patch<UnitOfMeasure>(`${this.url}/${id}`, fields, this.options())
      : this.http.post<UnitOfMeasure>(this.url, fields, this.options()));
  }

  setStatus(id: string, isActive: boolean) {
    return firstValueFrom(this.http.patch<UnitOfMeasure>(`${this.url}/${id}/status`, { isActive }, this.options()));
  }

  private options() {
    const token = this.auth.getAccessToken();
    return { headers: token ? { Authorization: `Bearer ${token}` } : undefined };
  }
}
