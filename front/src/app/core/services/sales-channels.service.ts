import { Injectable } from '@angular/core';
import { CatalogRecordsApi } from './catalog-records-api';

export const salesChannelsRoute = '/configuracion/catalogos/canales-de-venta';

@Injectable({ providedIn: 'root' })
export class SalesChannelsService extends CatalogRecordsApi {
  constructor() {
    super('sales-channels');
  }
}
