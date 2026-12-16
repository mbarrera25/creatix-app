import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { settingsBreadcrumbs } from '../settings/settings-directory';
import { ReactiveFormsModule } from '@angular/forms';
import {
  CxActionMenu, CxBadge, CxBreadcrumb, CxButton, CxCard, CxDrawer, CxEmptyState, CxInput, CxPageHeader,
  CxPagination, CxSelect, CxStatCard, CxTable, CxTableToolbar,
} from '@creatix/components';
import { PersonalizationTechniquesService } from '../../core/services/personalization-techniques.service';
import { CatalogRecordsPage } from '../../shared/catalog-records-page';

@Component({
  selector: 'app-personalization-techniques',
  imports: [
    ReactiveFormsModule, CxActionMenu, CxBadge, CxBreadcrumb, CxButton, CxCard, CxDrawer, CxEmptyState, CxInput,
    CxPageHeader, CxPagination, CxSelect, CxStatCard, CxTable, CxTableToolbar,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './personalization-techniques.component.html',
  styleUrl: './personalization-techniques.component.scss',
})
export class PersonalizationTechniquesComponent extends CatalogRecordsPage {
  readonly breadcrumbs = settingsBreadcrumbs('personalizacion', { label: 'Técnicas de personalización' });

  constructor() {
    super(inject(PersonalizationTechniquesService),
      { singular: 'técnica', plural: 'técnicas', capitalized: 'Técnica' },
      { name: 80, code: 20, description: 500 });
  }
}
