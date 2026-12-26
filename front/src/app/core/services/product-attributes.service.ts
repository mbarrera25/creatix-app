import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from './auth.service';
import { CatalogPage } from './catalog-page';
import { environment } from '../../../environments/environment';

export const productAttributeTypes = {
  TEXT: 'Texto',
  NUMBER: 'Numérico',
  SELECT: 'Selección',
  COLOR: 'Color',
  REFERENCE: 'Referencia',
  BOOLEAN: 'Booleano',
  MEASURE: 'Medida',
} as const;

export type ProductAttributeType = keyof typeof productAttributeTypes;

export interface AttributeFields {
  name: string;
  code: string;
  description: string | null;
  type: ProductAttributeType;
  unitOfMeasureId: string | null;
  generatesVariants: boolean;
  isActive: boolean;
}

export interface ProductAttribute extends AttributeFields {
  id: string;
  unit: string | null;
}

export interface ValueAttribute extends ProductAttribute {
  valueCount: number;
}

export interface AttributeValueFields {
  name: string;
  code: string;
  description: string | null;
  displayOrder: number;
  isActive: boolean;
}

export interface AttributeValue extends AttributeValueFields {
  id: string;
}

export interface ListedAttributeValue extends AttributeValue {
  canMoveUp: boolean;
  canMoveDown: boolean;
}

export interface AttributeValuesPage extends CatalogPage<ListedAttributeValue> {
  attribute: ProductAttribute;
  stats: { total: number; active: number; inactive: number; maxOrder: number };
}

export type ValueStatusFilter = '' | 'active' | 'inactive';
export type ValueMoveDirection = 'up' | 'down';

@Injectable({ providedIn: 'root' })
export class ProductAttributesService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly url = `${environment.apiUrl}/tenants/active/catalogs/product-attributes`;

  list() {
    return firstValueFrom(this.http.get<ProductAttribute[]>(this.url, this.options()));
  }

  save(id: string | null, fields: AttributeFields) {
    const body = { ...fields, unitOfMeasureId: fields.type === 'MEASURE' ? fields.unitOfMeasureId : null };
    return firstValueFrom(id
      ? this.http.patch<ProductAttribute>(`${this.url}/${id}`, body, this.options())
      : this.http.post<ProductAttribute>(this.url, body, this.options()));
  }

  setStatus(id: string, isActive: boolean) {
    return firstValueFrom(this.http.patch<ProductAttribute>(`${this.url}/${id}/status`, { isActive }, this.options()));
  }

  listValueAttributes(page: number, search: string, selectedId?: string) {
    return firstValueFrom(this.http.get<CatalogPage<ValueAttribute>>(`${this.url}/value-attributes`, {
      ...this.options(), params: { page, search, ...(selectedId ? { selectedId } : {}) },
    }));
  }

  listValues(attributeId: string, page: number, search: string, status: ValueStatusFilter) {
    return firstValueFrom(this.http.get<AttributeValuesPage>(`${this.url}/${attributeId}/values`, {
      ...this.options(), params: { page, search, ...(status ? { status } : {}) },
    }));
  }

  saveValue(attributeId: string, id: string | undefined, fields: AttributeValueFields) {
    const url = `${this.url}/${attributeId}/values`;
    return firstValueFrom(id
      ? this.http.patch<AttributeValue>(`${url}/${id}`, fields, this.options())
      : this.http.post<AttributeValue>(url, fields, this.options()));
  }

  setValueStatus(attributeId: string, id: string, isActive: boolean) {
    return firstValueFrom(this.http.patch<AttributeValue>(`${this.url}/${attributeId}/values/${id}/status`, { isActive }, this.options()));
  }

  moveValue(attributeId: string, valueId: string, direction: ValueMoveDirection) {
    return firstValueFrom(this.http.patch<{ moved: boolean }>(`${this.url}/${attributeId}/values/reorder`, { valueId, direction }, this.options()));
  }

  private options() {
    const token = this.auth.getAccessToken();
    return { headers: token ? { Authorization: `Bearer ${token}` } : undefined };
  }
}
