import { Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { CatalogPage } from './catalog-page';
import { CatalogRecordsApi } from './catalog-records-api';
import { ProductConfigurationQuery } from './product-configuration.service';

export interface KitComponent {
  id: string;
  componentProductId: string;
  componentVariantId: string | null;
  componentName: string;
  componentCode: string;
  variantLabel: string | null;
  unitId: string;
  unitName: string;
  unitSymbol: string;
  quantity: string;
  factor: string;
  isActive: boolean;
}

export interface ComponentUnit {
  id: string;
  name: string;
  symbol: string;
  factor: string;
  equivalenceId: string | null;
  allowsFractional: boolean;
}

export interface ComponentAmounts { unitId: string; quantity: string }
export interface ComponentTarget { componentProductId: string; componentVariantId: string | null }
export interface ComponentPage extends CatalogPage<KitComponent> {
  totalPages: number;
  stats: { total: number; active: number; inactive: number };
}

@Injectable({ providedIn: 'root' })
export class ProductComponentsService extends CatalogRecordsApi {
  constructor() { super('products'); }

  components(productId: string, query: ProductConfigurationQuery) {
    const { status, ...pagination } = query;
    return firstValueFrom(this.http.get<ComponentPage>(this.componentsUrl(productId), {
      ...this.options(), params: { ...pagination, ...(status ? { status } : {}) },
    }));
  }

  units(productId: string, componentId: string) {
    return firstValueFrom(this.http.get<ComponentUnit[]>(
      this.componentsUrl(productId) + '/options/' + componentId + '/units', this.options(),
    ));
  }

  create(productId: string, target: ComponentTarget, amounts: ComponentAmounts) {
    return firstValueFrom(this.http.post(this.componentsUrl(productId), { ...target, ...amounts }, this.options()));
  }

  edit(productId: string, componentId: string, amounts: ComponentAmounts) {
    return firstValueFrom(this.http.patch(this.componentsUrl(productId) + '/' + componentId, amounts, this.options()));
  }

  changeStatus(productId: string, component: KitComponent) {
    return firstValueFrom(this.http.patch(this.componentsUrl(productId) + '/' + component.id + '/status', {
      isActive: !component.isActive,
    }, this.options()));
  }

  private componentsUrl(id: string) { return this.url + '/' + id + '/components'; }
}
