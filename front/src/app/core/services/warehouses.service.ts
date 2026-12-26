import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from './auth.service';
import { CatalogPage } from './catalog-page';
import { environment } from '../../../environments/environment';

export const warehousesRoute = '/configuracion/inventario/almacenes';

export type WarehouseType = 'PHYSICAL' | 'VIRTUAL';

export interface WarehouseBranchOption {
  id: string;
  name: string;
  isActive: boolean;
}

export interface Warehouse {
  id: string;
  tenantId: string;
  branchId: string;
  branchName: string;
  code: string;
  name: string;
  description: string | null;
  type: WarehouseType;
  isTransit: boolean;
  countsTowardAvailable: boolean;
  isDefault: boolean;
  isActive: boolean;
  defaultLocationCode: string;
  createdAt: string;
  updatedAt: string;
}

export interface WarehouseQuery {
  page: number;
  pageSize: 5 | 10 | 20 | 50;
  search: string;
  status: '' | 'active' | 'inactive';
  type: '' | WarehouseType;
  branchId: string;
  sort: 'name' | '-name' | 'code' | '-code';
}

export interface WarehousePage extends CatalogPage<Warehouse> {
  totalPages: number;
  stats: {
    total: number;
    active: number;
    inactive: number;
    physical: number;
    virtual: number;
  };
}

export interface WarehousePayload {
  branchId: string;
  code: string;
  name: string;
  description: string | null;
  type: WarehouseType;
  isTransit: boolean;
  isDefault: boolean;
}

@Injectable({ providedIn: 'root' })
export class WarehousesService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly url = `${environment.apiUrl}/tenants/active/warehouses`;
  private readonly branchesUrl = `${environment.apiUrl}/tenants/active/branches`;

  list({ status, type, branchId, ...pagination }: WarehouseQuery) {
    return firstValueFrom(
      this.http.get<WarehousePage>(this.url, {
        ...this.options(),
        params: {
          ...pagination,
          ...(status ? { status } : {}),
          ...(type ? { type } : {}),
          ...(branchId ? { branchId } : {}),
        },
      }),
    );
  }

  listBranches() {
    return firstValueFrom(
      this.http.get<WarehouseBranchOption[]>(this.branchesUrl, this.options()),
    );
  }

  save(id: string | undefined, payload: WarehousePayload) {
    return firstValueFrom(
      id
        ? this.http.patch<Warehouse>(`${this.url}/${id}`, payload, this.options())
        : this.http.post<Warehouse>(this.url, payload, this.options()),
    );
  }

  setStatus(id: string, isActive: boolean) {
    return firstValueFrom(
      this.http.patch<Warehouse>(
        `${this.url}/${id}/status`,
        { isActive },
        this.options(),
      ),
    );
  }

  private options() {
    const token = this.auth.getAccessToken();
    return {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    };
  }
}
