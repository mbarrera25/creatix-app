import { Injectable } from '@angular/core';
import { CatalogRecord, CatalogRecordsApi } from './catalog-records-api';

export type ReasonType = 'CANCELLATION' | 'RETURN';

export interface CancellationReturnReason extends CatalogRecord {
  type: ReasonType;
  requiresObservations: boolean;
  isTypeLocked: boolean;
}

export const cancellationReturnReasonsRoute = '/configuracion/catalogos/motivos-de-cancelacion-y-devolucion';

@Injectable({ providedIn: 'root' })
export class CancellationReturnReasonsService extends CatalogRecordsApi<CancellationReturnReason> {
  constructor() {
    super('cancellation-return-reasons');
  }
}
