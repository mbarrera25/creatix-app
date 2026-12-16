import { Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { CatalogRecordsApi } from './catalog-records-api';
import { CatalogPage } from './catalog-page';

export type ConfigurationSection = 'attributes' | 'customizations' | 'units' | 'dimensions';
export type AttributeType = 'TEXT' | 'NUMBER' | 'SELECT' | 'COLOR' | 'REFERENCE' | 'BOOLEAN' | 'MEASURE';
export type AttributePurpose = 'DESCRIPTIVE' | 'VARIANT';
export type UnitUse = 'PURCHASE' | 'SALE' | 'CONSUMPTION';
export type EquivalenceKind = 'DIMENSIONAL' | 'COMMERCIAL';

export interface Reference {
  id: string;
  name: string;
  isActive: boolean;
}

export interface AttributeMaster extends Reference {
  type: AttributeType;
  generatesVariants: boolean;
}

export interface UnitReference extends Reference {
  symbol: string;
  dimension: string;
}

interface ConfigurationRow {
  id: string;
  isActive: boolean;
}

export interface AttributeAssignment extends ConfigurationRow {
  attribute: AttributeMaster;
  freeValue: string | null;
  purpose: AttributePurpose;
  values: Reference[];
}

export interface Customization extends ConfigurationRow {
  location: Reference;
  technique: Reference;
  minWidth: string | null;
  maxWidth: string | null;
  minHeight: string | null;
  maxHeight: string | null;
  dimensionUnitId: string | null;
  dimensionUnit: UnitReference | null;
  dimensionNotes: string | null;
}

export interface UnitEquivalence extends ConfigurationRow {
  unit: UnitReference;
  baseUnit: UnitReference;
  use: UnitUse;
  kind: EquivalenceKind;
  factor: string;
  allowsFractional: boolean;
}

export type ProductConfiguration = AttributeAssignment | Customization | UnitEquivalence;
export interface ProductConfigurationOptions {
  attributes?: AttributeMaster[];
  locations?: Reference[];
  techniques?: Reference[];
  units?: UnitReference[];
  baseUnit?: UnitReference;
}

export interface ProductConfigurationQuery {
  page: number;
  pageSize: number;
  search: string;
  status: string;
  sort: 'name' | '-name';
}

@Injectable({ providedIn: 'root' })
export class ProductConfigurationService extends CatalogRecordsApi {
  constructor() { super('products'); }

  listSection(productId: string, section: ConfigurationSection, query: ProductConfigurationQuery) {
    const { status, ...pagination } = query;
    return firstValueFrom(this.http.get<CatalogPage<ProductConfiguration> & { totalPages: number }>(
      this.sectionUrl(productId, section), { ...this.options(), params: { ...pagination, ...(status ? { status } : {}) } },
    ));
  }

  sectionOptions(productId: string, section: ConfigurationSection) {
    return firstValueFrom(this.http.get<ProductConfigurationOptions>(
      this.sectionUrl(productId, section) + '/options', this.options(),
    ));
  }

  values(productId: string, attributeId: string) {
    return firstValueFrom(this.http.get<Reference[]>(
      this.sectionUrl(productId, 'attributes') + '/options/' + attributeId + '/values', this.options(),
    ));
  }

  saveSection(productId: string, section: ConfigurationSection, id: string | undefined, fields: object) {
    const url = this.sectionUrl(productId, section);
    return firstValueFrom(id
      ? this.http.patch<ProductConfiguration>(url + '/' + id, fields, this.options())
      : this.http.post<ProductConfiguration>(url, fields, this.options()));
  }

  setSectionStatus(productId: string, section: ConfigurationSection, row: ProductConfiguration) {
    return firstValueFrom(this.http.patch(
      this.sectionUrl(productId, section) + '/' + row.id + '/status', { isActive: !row.isActive }, this.options(),
    ));
  }

  preview(productId: string, id: string, quantity: string) {
    return firstValueFrom(this.http.post<{ baseQuantity: string }>(
      this.sectionUrl(productId, 'units') + '/' + id + '/preview', { quantity }, this.options(),
    ));
  }

  private sectionUrl(productId: string, section: ConfigurationSection) {
    return `${this.url}/${productId}/configuration/${section}`;
  }
}
