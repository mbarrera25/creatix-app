import { HttpClient } from '@angular/common/http';
import { inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from './auth.service';
import { CatalogPage } from './catalog-page';
import { environment } from '../../../environments/environment';

export interface CatalogRecordFields {
  name: string;
  code: string;
  description: string | null;
  isActive: boolean;
}

export interface CatalogRecord extends CatalogRecordFields {
  id: string;
}

export interface CatalogRecordQuery {
  page: number;
  pageSize: 5 | 10 | 20 | 50;
  search: string;
  status: '' | 'active' | 'inactive';
  sort?: 'name' | '-name';
  type?: string;
}

export interface CatalogRecordPage<Record extends CatalogRecord = CatalogRecord> extends CatalogPage<Record> {
  totalPages: number;
  stats: { total: number; active: number; inactive: number };
}

export class CatalogRecordsApi<Record extends CatalogRecord = CatalogRecord> {
  protected readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  protected readonly url: string;

  constructor(catalog: string) {
    this.url = `${environment.apiUrl}/tenants/active/catalogs/${catalog}`;
  }

  list({ status, type, ...pagination }: CatalogRecordQuery) {
    return firstValueFrom(this.http.get<CatalogRecordPage<Record>>(this.url, {
      ...this.options(), params: { ...pagination, ...(status ? { status } : {}), ...(type ? { type } : {}) },
    }));
  }

  save(id: string | undefined, fields: CatalogRecordFields) {
    return firstValueFrom(id
      ? this.http.patch<Record>(`${this.url}/${id}`, fields, this.options())
      : this.http.post<Record>(this.url, fields, this.options()));
  }

  setStatus(id: string, isActive: boolean) {
    return firstValueFrom(this.http.patch<Record>(`${this.url}/${id}/status`, { isActive }, this.options()));
  }

  protected options() {
    const token = this.auth.getAccessToken();
    return { headers: token ? { Authorization: `Bearer ${token}` } : undefined };
  }
}
