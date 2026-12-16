import { Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { CatalogRecordsApi } from './catalog-records-api';
import { CatalogPage } from './catalog-page';
import { ProductConfigurationQuery } from './product-configuration.service';

export interface VariantChoice {
  assignmentId: string;
  attribute: string;
  selectionId: string;
  value: string;
  available: boolean;
}

export interface ProductVariant {
  id: string;
  label: string;
  isActive: boolean;
  isDefault: boolean;
  choices: VariantChoice[];
}

export interface VariantAxis {
  id: string;
  name: string;
  values: { id: string; name: string }[];
}

export interface VariantCombination {
  selectionIds: string[];
  label: string;
}

@Injectable({ providedIn: 'root' })
export class ProductVariantsService extends CatalogRecordsApi {
  constructor() { super('products'); }

  variants(productId: string, query: ProductConfigurationQuery) {
    const { status, ...pagination } = query;
    return firstValueFrom(this.http.get<CatalogPage<ProductVariant> & { totalPages: number; mode: 'SIMPLE' | 'EXPLICIT' }>(
      this.variantsUrl(productId), { ...this.options(), params: { ...pagination, ...(status ? { status } : {}) } },
    ));
  }

  axes(productId: string) {
    return firstValueFrom(this.http.get<VariantAxis[]>(this.variantsUrl(productId) + '/options', this.options()));
  }

  preview(productId: string) {
    return firstValueFrom(this.http.get<{ combinations: VariantCombination[]; total: number; existing: number; limit: number }>(
      this.variantsUrl(productId) + '/preview', this.options(),
    ));
  }

  create(productId: string, selectionIds: string[]) {
    return firstValueFrom(this.http.post(this.variantsUrl(productId), { selectionIds }, this.options()));
  }

  createBatch(productId: string, combinations: VariantCombination[]) {
    return firstValueFrom(this.http.post(this.variantsUrl(productId) + '/batch', {
      combinations: combinations.map(({ selectionIds }) => ({ selectionIds })),
    }, this.options()));
  }

  changeStatus(productId: string, variant: ProductVariant) {
    return firstValueFrom(this.http.patch(this.variantsUrl(productId) + '/' + variant.id + '/status', {
      isActive: !variant.isActive,
    }, this.options()));
  }

  private variantsUrl(id: string) { return this.url + '/' + id + '/variants'; }
}
