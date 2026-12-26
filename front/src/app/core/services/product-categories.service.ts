import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from './auth.service';
import { environment } from '../../../environments/environment';

export type CategoryIcon = 'folder' | 'layers' | 'box' | 'tag';

export interface CategoryFields {
  name: string;
  code: string;
  parentId: string | null;
  description: string | null;
  icon: CategoryIcon | null;
  sortOrder: number;
  isActive: boolean;
}

export interface ProductCategory extends CategoryFields {
  id: string;
}

@Injectable({ providedIn: 'root' })
export class ProductCategoriesService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly url = `${environment.apiUrl}/tenants/active/catalogs/product-categories`;

  list() {
    return firstValueFrom(this.http.get<ProductCategory[]>(this.url, this.options()));
  }

  save(id: string | null, fields: CategoryFields) {
    const request = id
      ? this.http.patch<ProductCategory>(`${this.url}/${id}`, fields, this.options())
      : this.http.post<ProductCategory>(this.url, fields, this.options());
    return firstValueFrom(request);
  }

  setStatus(id: string, isActive: boolean) {
    return firstValueFrom(this.http.patch<ProductCategory>(`${this.url}/${id}/status`, { isActive }, this.options()));
  }

  private options() {
    const token = this.auth.getAccessToken();
    return { headers: token ? new HttpHeaders({ Authorization: `Bearer ${token}` }) : undefined };
  }
}
