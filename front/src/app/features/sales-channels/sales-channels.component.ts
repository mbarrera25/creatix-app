import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { SalesChannelsService } from '../../core/services/sales-channels.service';
import { CatalogRecordsPage } from '../../shared/catalog-records-page';
import { CatalogRecordsView } from '../../shared/catalog-records-view/catalog-records-view';

@Component({
  selector: 'app-sales-channels',
  imports: [CatalogRecordsView],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-catalog-records-view [page]="this" title="Canales de venta"
      description="Gestiona los canales de captación y venta de tu empresa."
      idPrefix="sales-channel" [sortable]="true" />
  `,
})
export class SalesChannelsComponent extends CatalogRecordsPage {
  constructor() {
    super(inject(SalesChannelsService),
      { singular: 'canal', plural: 'canales', capitalized: 'Canal', masculine: true },
      { name: 100, code: 30, description: 255 });
  }
}
