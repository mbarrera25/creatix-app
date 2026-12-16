import { Injectable } from '@angular/core';
import { CatalogRecordsApi } from './catalog-records-api';

export const personalizationTechniquesRoute = '/configuracion/catalogos/produccion/tecnicas-de-personalizacion';

@Injectable({ providedIn: 'root' })
export class PersonalizationTechniquesService extends CatalogRecordsApi {
  constructor() {
    super('personalization-techniques');
  }
}
