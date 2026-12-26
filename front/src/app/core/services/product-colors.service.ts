import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from './auth.service';
import { CatalogPage } from './catalog-page';
import { environment } from '../../../environments/environment';

export const productColorTypes = { SOLID: 'Sólido', MULTICOLOR: 'Multicolor', PATTERN: 'Estampado' } as const;
export type ProductColorType = keyof typeof productColorTypes;

export interface ProductColorFields {
  name: string;
  code: string;
  type: ProductColorType;
  tones: string[];
  patternName: string | null;
  description: string | null;
  isActive: boolean;
}

export interface ProductColor extends ProductColorFields {
  id: string;
}

export interface ProductColorQuery {
  page: number;
  pageSize: number;
  search: string;
  type: ProductColorType | '';
  status: 'active' | 'inactive' | '';
}

export interface ProductColorPage extends CatalogPage<ProductColor> {
  totalPages: number;
  stats: { total: number; active: number; multicolorAndPattern: number };
}

export const productColorsRoute = '/configuracion/catalogos/productos/colores';

@Injectable({ providedIn: 'root' })
export class ProductColorsService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly url = `${environment.apiUrl}/tenants/active/catalogs/product-colors`;

  list({ page, pageSize, search, type, status }: ProductColorQuery) {
    return firstValueFrom(this.http.get<ProductColorPage>(this.url, {
      ...this.options(), params: { page, pageSize, search, ...(type ? { type } : {}), ...(status ? { status } : {}) },
    }));
  }

  save(id: string | undefined, fields: ProductColorFields) {
    return firstValueFrom(id
      ? this.http.patch<ProductColor>(`${this.url}/${id}`, fields, this.options())
      : this.http.post<ProductColor>(this.url, fields, this.options()));
  }

  setStatus(id: string, isActive: boolean) {
    return firstValueFrom(this.http.patch<ProductColor>(`${this.url}/${id}/status`, { isActive }, this.options()));
  }

  private options() {
    const token = this.auth.getAccessToken();
    return { headers: token ? { Authorization: `Bearer ${token}` } : undefined };
  }
}
