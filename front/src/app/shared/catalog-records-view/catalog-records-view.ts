import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, TemplateRef, computed, input } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import {
  CxActionMenu, CxBadge, CxBreadcrumb, CxButton, CxCard, CxDrawer, CxEmptyState, CxInput, CxPageHeader,
  CxPagination, CxSelect, CxStatCard, CxTable, CxTableToolbar, CxBreadcrumbItem,
} from '@creatix/components';
import { settingsBreadcrumbs } from '../../features/settings/settings-directory';
import { CatalogRecord } from '../../core/services/catalog-records-api';
import { CatalogRecordsPage } from '../catalog-records-page';

@Component({
  selector: 'app-catalog-records-view',
  imports: [
    NgTemplateOutlet, ReactiveFormsModule, CxActionMenu, CxBadge, CxBreadcrumb, CxButton, CxCard, CxDrawer,
    CxEmptyState, CxInput, CxPageHeader, CxPagination, CxSelect, CxStatCard, CxTable, CxTableToolbar,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './catalog-records-view.html',
  styleUrl: './catalog-records-view.scss',
})
export class CatalogRecordsView<Record extends CatalogRecord> {
  readonly page = input.required<CatalogRecordsPage<Record>>();
  readonly title = input.required<string>();
  readonly description = input.required<string>();
  readonly idPrefix = input.required<string>();
  readonly sortable = input(false);
  readonly showDescription = input(true);
  readonly alwaysShowActions = input(false);
  readonly editorReady = input(true);
  readonly breadcrumbItems = input<CxBreadcrumbItem[]>();
  readonly additionalColumns = input<readonly string[]>([]);
  readonly additionalFilters = input<TemplateRef<unknown>>();
  readonly additionalCells = input<TemplateRef<{ $implicit: Record }>>();
  readonly additionalFields = input<TemplateRef<{ $implicit: Record | undefined }>>();
  readonly deactivationMessage = input('El registro dejará de estar disponible para nuevas operaciones y conservará sus referencias históricas.');
  readonly breadcrumbs = computed(() => this.breadcrumbItems() ?? settingsBreadcrumbs('comercial', { label: this.title() }));
}
