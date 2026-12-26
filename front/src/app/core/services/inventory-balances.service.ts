import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from './auth.service';
import { CatalogPage } from './catalog-page';
import { environment } from '../../../environments/environment';
import { WarehouseType } from './warehouses.service';

export const inventoryBalancesRoute = '/inventario/modelo-saldos';

export interface InventoryBalanceRow {
  id: string | null;
  exists: boolean;
  tenantId: string;
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  warehouseType: WarehouseType;
  warehouseIsTransit: boolean;
  locationId: string;
  locationCode: string;
  locationName: string;
  locationIsDefault: boolean;
  productId: string;
  productCode: string;
  productName: string;
  productType: string;
  inventoryControl: string;
  supplyPreference: string;
  variantId: string;
  isDefaultVariant: boolean;
  variantLabel: string;
  sku: string | null;
  baseUnitId: string;
  baseUnitCode: string;
  baseUnitSymbol: string;
  ownership: string;
  physicalQuantity: string;
  reservedQuantity: string;
  availableQuantity: string;
  transitQuantity: string;
  version: number;
  updatedAt: string | null;
}

export interface InventoryBalanceQuery {
  page: number;
  pageSize: 5 | 10 | 20 | 50;
  search: string;
  warehouseId: string;
  locationId: string;
  onlyNonZero: boolean;
  sort: 'product' | '-product' | 'physical' | '-physical';
}

export interface InventoryBalancePage extends CatalogPage<InventoryBalanceRow> {
  totalPages: number;
  stats: {
    totalRows: number;
    positivePhysical: number;
    withReserved: number;
    withTransit: number;
  };
}

@Injectable({ providedIn: 'root' })
export class InventoryBalancesService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly url = `${environment.apiUrl}/tenants/active/inventory/balances`;

  list({
    warehouseId,
    locationId,
    onlyNonZero,
    ...pagination
  }: InventoryBalanceQuery) {
    return firstValueFrom(
      this.http.get<InventoryBalancePage>(this.url, {
        ...this.options(),
        params: {
          ...pagination,
          ...(warehouseId ? { warehouseId } : {}),
          ...(locationId ? { locationId } : {}),
          ...(onlyNonZero ? { onlyNonZero: 'true' } : {}),
        },
      }),
    );
  }

  private options() {
    const token = this.auth.getAccessToken();
    return {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    };
  }
}
