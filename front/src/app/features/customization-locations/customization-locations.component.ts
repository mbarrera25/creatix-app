import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { settingsBreadcrumbs } from '../settings/settings-directory';
import { ReactiveFormsModule } from '@angular/forms';
import {
  CxActionMenu, CxBadge, CxBreadcrumb, CxButton, CxCard, CxDrawer, CxEmptyState, CxInput, CxPageHeader,
  CxPagination, CxSelect, CxStatCard, CxTable, CxTableToolbar,
} from '@creatix/components';
import { CustomizationLocationsService } from '../../core/services/customization-locations.service';
import { CatalogRecordsPage } from '../../shared/catalog-records-page';

@Component({
  selector: 'app-customization-locations',
  imports: [
    ReactiveFormsModule, CxActionMenu, CxBadge, CxBreadcrumb, CxButton, CxCard, CxDrawer, CxEmptyState, CxInput,
    CxPageHeader, CxPagination, CxSelect, CxStatCard, CxTable, CxTableToolbar,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './customization-locations.component.html',
  styleUrl: './customization-locations.component.scss',
})
export class CustomizationLocationsComponent extends CatalogRecordsPage {
  readonly breadcrumbs = settingsBreadcrumbs('personalizacion', { label: 'Ubicaciones de personalización' });

  constructor() {
    super(inject(CustomizationLocationsService),
      { singular: 'ubicación', plural: 'ubicaciones', capitalized: 'Ubicación' },
      { name: 100, code: 30, description: 255 });
  }
}
