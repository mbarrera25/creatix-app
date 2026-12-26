import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from './auth.service';
import { CatalogPage } from './catalog-page';
import { Warehouse, WarehousePage } from './warehouses.service';
import { environment } from '../../../environments/environment';

export const warehouseLocationsRoute = '/configuracion/inventario/ubicaciones';

export interface WarehouseLocation {
  id: string;
  tenantId: string;
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  parentId: string | null;
  parentCode: string | null;
  parentName: string | null;
  code: string;
  name: string;
  description: string | null;
  isDefault: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface WarehouseLocationQuery {
  page: number;
  pageSize: 5 | 10 | 20 | 50;
  search: string;
  status: '' | 'active' | 'inactive';
  warehouseId: string;
  sort: 'code' | '-code' | 'name' | '-name';
}

export interface WarehouseLocationPage extends CatalogPage<WarehouseLocation> {
  totalPages: number;
  stats: {
    total: number;
    active: number;
    inactive: number;
    defaults: number;
  };
}

export interface CreateWarehouseLocationPayload {
  warehouseId: string;
  parentId: string | null;
  code: string;
  name: string;
  description: string | null;
}

export interface UpdateWarehouseLocationPayload {
  parentId: string | null;
  code: string;
  name: string;
  description: string | null;
}

@Injectable({ providedIn: 'root' })
export class WarehouseLocationsService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly url = `${environment.apiUrl}/tenants/active/warehouse-locations`;
  private readonly warehousesUrl = `${environment.apiUrl}/tenants/active/warehouses`;

  list({ status, warehouseId, ...pagination }: WarehouseLocationQuery) {
    return firstValueFrom(
      this.http.get<WarehouseLocationPage>(this.url, {
        ...this.options(),
        params: {
          ...pagination,
          ...(status ? { status } : {}),
          ...(warehouseId ? { warehouseId } : {}),
        },
      }),
    );
  }

  async listAllActiveWarehouses(): Promise<Warehouse[]> {
    const page = await firstValueFrom(
      this.http.get<WarehousePage>(this.warehousesUrl, {
        ...this.options(),
        params: { page: 1, pageSize: 50, status: 'active', sort: 'name' },
      }),
    );
    return page.items;
  }

  async listWarehouseLocations(warehouseId: string): Promise<WarehouseLocation[]> {
    const page = await firstValueFrom(
      this.http.get<WarehouseLocationPage>(this.url, {
        ...this.options(),
        params: {
          page: 1,
          pageSize: 50,
          status: 'active',
          warehouseId,
          sort: 'code',
        },
      }),
    );
    return page.items;
  }

  create(payload: CreateWarehouseLocationPayload) {
    return firstValueFrom(
      this.http.post<WarehouseLocation>(this.url, payload, this.options()),
    );
  }

  update(id: string, payload: UpdateWarehouseLocationPayload) {
    return firstValueFrom(
      this.http.patch<WarehouseLocation>(
        `${this.url}/${id}`,
        payload,
        this.options(),
      ),
    );
  }

  setStatus(id: string, isActive: boolean) {
    return firstValueFrom(
      this.http.patch<WarehouseLocation>(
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
