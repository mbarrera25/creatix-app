import { Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { CatalogPage } from './catalog-page';
import { CatalogRecordsApi } from './catalog-records-api';

export interface ProductImageFields {
  name: string;
  variantId: string | null;
  isPrimary: boolean;
  displayOrder: number;
}

export interface ProductImage extends ProductImageFields {
  id: string;
  width: number;
  height: number;
}

export interface ProductImageRow extends ProductImage {
  variantLabel: string | null;
}

export interface ProductImagesQuery {
  page: number;
  pageSize: number;
  search: string;
  sort: 'order' | '-order';
  scope: '' | 'product' | 'variant';
  kind: '' | 'primary' | 'secondary';
}

interface ProductImagePage extends CatalogPage<ProductImageRow> {
  totalPages: number;
  stats: { total: number; product: number; variant: number };
}

type Cover = { image: ProductImage | null; source: 'product' | 'variant' | 'none' };

@Injectable({ providedIn: 'root' })
export class ProductImagesService extends CatalogRecordsApi {
  constructor() { super('products'); }

  images(productId: string, { scope, kind, ...query }: ProductImagesQuery) {
    return firstValueFrom(this.http.get<ProductImagePage>(this.imagesUrl(productId), {
      ...this.options(),
      params: { ...query, ...(scope ? { scope } : {}), ...(kind ? { kind } : {}) },
    }));
  }

  cover(productId: string, variantId?: string) {
    return firstValueFrom(this.http.get<Cover>(this.imagesUrl(productId) + '/cover', {
      ...this.options(), ...(variantId ? { params: { variantId } } : {}),
    }));
  }

  imageBlob(productId: string, id: string, preview: boolean) {
    return this.http.get(this.imagesUrl(productId) + '/' + id + (preview ? '/preview' : '/content'), {
      ...this.options(), responseType: 'blob',
    });
  }

  upload(productId: string, fields: ProductImageFields, file: File) {
    const body = new FormData();
    body.set('name', fields.name);
    body.set('isPrimary', String(fields.isPrimary));
    body.set('displayOrder', String(fields.displayOrder));
    if (fields.variantId) body.set('variantId', fields.variantId);
    body.set('file', file);
    return firstValueFrom(this.http.post<ProductImage>(this.imagesUrl(productId), body, this.options()));
  }

  update(productId: string, id: string, fields: ProductImageFields) {
    return firstValueFrom(this.http.patch<ProductImage>(this.imagesUrl(productId) + '/' + id, fields, this.options()));
  }

  remove(productId: string, id: string) {
    return firstValueFrom(this.http.delete<void>(this.imagesUrl(productId) + '/' + id, this.options()));
  }

  private imagesUrl(id: string) { return this.url + '/' + id + '/images'; }
}
