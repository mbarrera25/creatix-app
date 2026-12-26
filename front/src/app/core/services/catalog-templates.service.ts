import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from './auth.service';
import { CatalogPage } from './catalog-page';
import { environment } from '../../../environments/environment';

export const catalogTemplatesRoute = '/configuracion/catalogos/plantillas-empresariales';

export const catalogLabels = {
  CATEGORIES: 'Categorías', ATTRIBUTES: 'Atributos', ATTRIBUTE_VALUES: 'Valores de atributos',
  TECHNIQUES: 'Técnicas', LOCATIONS: 'Ubicaciones', UNITS: 'Unidades', DELIVERY_METHODS: 'Modalidades de entrega',
  SALES_CHANNELS: 'Canales de venta', REASONS: 'Motivos de cancelación y devolución', COLORS: 'Colores',
};
export type TemplateCatalog = keyof typeof catalogLabels;

export const results = {
  APPLIED: 'Aplicada', NO_CHANGES: 'Sin cambios', APPLIED_WITH_CONFLICTS: 'Con conflictos omitidos', FAILED: 'Fallida',
};
type Result = keyof typeof results;

export interface TemplateCard {
  id: string;
  code: string;
  name: string;
  description: string;
  state: 'NOT_APPLIED' | 'PARTIAL' | 'COMPLETE' | 'UPDATE_AVAILABLE';
  version: number;
  catalogTypes: TemplateCatalog[];
  totalItems: number;
}

interface DefinitionItem {
  stableItemKey: string;
  catalogType: TemplateCatalog;
  itemData: { name: string; code: string; type?: string; tones?: string[]; standard?: boolean; symbol?: string; requiresAddress?: boolean };
  dependencyKey: string | null;
}

export interface TemplateDetail extends TemplateCard {
  items: DefinitionItem[];
  references: Record<string, string[]>;
}

export interface TemplateList {
  items: TemplateCard[];
  stats: { available: number; applied: number; applications: number };
}

export interface TemplatePlanItem {
  stableItemKey: string;
  name: string;
  catalogType: TemplateCatalog;
  status: 'NEW' | 'EXISTING' | 'PROVISIONED' | 'CONFLICT' | 'DEPENDENCY' | 'CREATED' | 'ROLLED_BACK';
  targetName?: string;
  isActive?: boolean;
  message?: string;
}

export interface TemplatePreview {
  pendingDependencies: TemplatePlanItem[];
  items: TemplatePlanItem[];
  totalItems: number;
  newItems: number;
  existingItems: number;
  provisionedItems: number;
  conflictingItems: number;
}

export interface ApplicationRow {
  id: string;
  templateName: string;
  templateVersion: number;
  selectedCatalogs: TemplateCatalog[];
  requestedByName: string;
  status: Result;
  startedAt: string;
  createdItems: number;
  conflictingItems: number;
  skippedItems: number;
}

export interface ApplicationDetail extends ApplicationRow {
  totalItems: number;
  resultDetail: { items: TemplatePlanItem[]; error?: string };
}

export interface HistoryQuery {
  page: number;
  pageSize: number;
  search: string;
  status: string;
  from: string;
  to: string;
}
export interface ApplicationPage extends CatalogPage<ApplicationRow> {
  totalPages: number;
}

@Injectable({ providedIn: 'root' })
export class CatalogTemplatesApi {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly base = `${environment.apiUrl}/tenants/active/catalogs/`;
  private readonly templates = this.base + 'catalog-templates';
  private readonly applications = this.base + 'catalog-template-applications';

  list() {
    return firstValueFrom(this.http.get<TemplateList>(this.templates, this.options()));
  }

  detail(id: string) {
    return firstValueFrom(this.http.get<TemplateDetail>(`${this.templates}/${id}`, this.options()));
  }

  preview(template: TemplateCard, catalogs: TemplateCatalog[]) {
    return firstValueFrom(this.http.post<TemplatePreview>(`${this.templates}/${template.id}/preview`, {
      catalogs, version: template.version,
    }, this.options()));
  }

  apply(template: TemplateCard, catalogs: TemplateCatalog[]) {
    return firstValueFrom(this.http.post<ApplicationDetail>(`${this.templates}/${template.id}/apply`, {
      catalogs, version: template.version,
    }, this.options()));
  }

  history({ from, to, status, ...query }: HistoryQuery) {
    const params = { ...query, ...(from && { from }), ...(to && { to }), ...(status && { status }) };
    return firstValueFrom(this.http.get<ApplicationPage>(this.applications, { ...this.options(), params }));
  }

  application(id: string) {
    return firstValueFrom(this.http.get<ApplicationDetail>(`${this.applications}/${id}`, this.options()));
  }

  private options() {
    const token = this.auth.getAccessToken();
    return { headers: token ? { Authorization: `Bearer ${token}` } : undefined };
  }
}
