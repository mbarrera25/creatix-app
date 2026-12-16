import { Injectable } from '@angular/core';
import { CatalogRecord, CatalogRecordsApi } from './catalog-records-api';

export interface DeliveryRequirements {
  requiresAddress: boolean;
  requiresDate: boolean;
  allowsAdditionalCost: boolean;
  requiresTracking: boolean;
}

export type DeliveryMethod = CatalogRecord & DeliveryRequirements;

export const deliveryMethodsRoute = '/configuracion/catalogos/modalidades-de-entrega';

@Injectable({ providedIn: 'root' })
export class DeliveryMethodsService extends CatalogRecordsApi<DeliveryMethod> {
  constructor() {
    super('delivery-methods');
  }
}
