import { Injectable } from '@angular/core';
import { CatalogRecordsApi } from './catalog-records-api';

export const customizationLocationsRoute = '/configuracion/catalogos/ubicaciones-de-personalizacion';

@Injectable({ providedIn: 'root' })
export class CustomizationLocationsService extends CatalogRecordsApi {
  constructor() {
    super('customization-locations');
  }
}
