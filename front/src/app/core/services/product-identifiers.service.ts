import { Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { CatalogPage } from './catalog-page';
import { CatalogRecordsApi } from './catalog-records-api';
import { ProductConfigurationQuery } from './product-configuration.service';

export interface IdentifierFields {
  sku: string | null;
  barcode: string | null;
}

export interface ProductIdentifier extends IdentifierFields {
  variantId: string;
  label: string;
  isDefault: boolean;
  isActive: boolean;
}

export interface ProductIdentifierPage extends CatalogPage<ProductIdentifier> {
  totalPages: number;
  stats: { active: number; assigned: number; missing: number };
}

export interface SkuPattern {
  prefix: string;
  format: 'VALUES' | 'ID';
}

export interface SkuCandidate {
  variantId: string;
  label: string;
  sku: string;
  available: boolean;
}

export interface SkuPreview {
  items: SkuCandidate[];
  limited: boolean;
  limit: number;
}

@Injectable({ providedIn: 'root' })
export class ProductIdentifiersService extends CatalogRecordsApi {
  constructor() { super('products'); }

  identifiers(productId: string, query: ProductConfigurationQuery) {
    const { status, ...pagination } = query;
    return firstValueFrom(this.http.get<ProductIdentifierPage>(this.identifiersUrl(productId), {
      ...this.options(), params: { ...pagination, ...(status ? { status } : {}) },
    }));
  }

  updateIdentifiers(productId: string, variantId: string, fields: IdentifierFields) {
    return firstValueFrom(this.http.patch(
      this.identifiersUrl(productId) + '/' + variantId, fields, this.options(),
    ));
  }

  preview(productId: string, pattern: SkuPattern) {
    return firstValueFrom(this.http.post<SkuPreview>(
      this.identifiersUrl(productId) + '/generation/preview', pattern, this.options(),
    ));
  }

  apply(productId: string, pattern: SkuPattern, selections: Pick<SkuCandidate, 'variantId' | 'sku'>[]) {
    return firstValueFrom(this.http.post<{ applied: number }>(
      this.identifiersUrl(productId) + '/generation', { ...pattern, selections }, this.options(),
    ));
  }

  private identifiersUrl(productId: string) { return this.url + '/' + productId + '/identifiers'; }
}
