import { Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { CatalogPage } from './catalog-page';
import { CatalogRecord, CatalogRecordFields, CatalogRecordsApi } from './catalog-records-api';

export const productsRoute = '/productos';

export const productTypes = {
  RAW_MATERIAL: 'Materia prima', SUPPLY: 'Insumo', BASE: 'Producto base',
  FINISHED: 'Terminado', KIT: 'Kit', SERVICE: 'Servicio',
};

export const inventoryControls = { EXACT: 'Exacto', ESTIMATED: 'Estimado', PERIODIC: 'Periódico', NONE: 'Ninguno' };
export const supplyPreferences = { STOCK: 'Inventario', ON_DEMAND: 'Bajo pedido', HYBRID: 'Híbrido' };
export const productCapabilities = {
  sellable: 'Vendible', purchasable: 'Comprable', customizable: 'Personalizable', manufacturable: 'Fabricable',
};

export interface ProductFields extends CatalogRecordFields {
  categoryId: string | null;
  material: string | null;
  baseUnitId: string;
  type: keyof typeof productTypes;
  inventoryControl: keyof typeof inventoryControls;
  supplyPreference: keyof typeof supplyPreferences;
  sellable: boolean;
  purchasable: boolean;
  customizable: boolean;
  manufacturable: boolean;
}

export interface Product extends CatalogRecord, ProductFields {}

export interface ProductDetail extends Product {
  category: { id: string; name: string; code: string; isActive: boolean } | null;
  baseUnit: { id: string; name: string; symbol: string; isActive: boolean };
  defaultVariantId: string;
  hasComponents: boolean;
  canViewHistory: boolean;
}

export interface ProductHistoryEvent {
  id: string;
  action: string;
  label: string;
  actorName: string;
  createdAt: string;
}

export interface ProductHistoryQuery {
  page: number;
  pageSize: number;
  search: string;
  section: string;
}

export interface ProductHistoryPage extends CatalogPage<ProductHistoryEvent> {
  totalPages: number;
}

export interface ProductOptions {
  categories: { id: string; name: string; code: string; parentId: string | null }[];
  units: { id: string; name: string; symbol: string }[];
}

@Injectable({ providedIn: 'root' })
export class ProductsService extends CatalogRecordsApi<Product> {
  constructor() {
    super('products');
  }

  find(id: string) {
    return firstValueFrom(this.http.get<ProductDetail>(`${this.url}/${id}`, this.options()));
  }

  history(id: string, { section, ...query }: ProductHistoryQuery) {
    return this.http.get<ProductHistoryPage>(
      `${this.url}/${id}/history`,
      { ...this.options(), params: { ...query, ...(section ? { section } : {}) } },
    );
  }

  formOptions() {
    return firstValueFrom(this.http.get<ProductOptions>(`${this.url}/options`, this.options()));
  }
}
