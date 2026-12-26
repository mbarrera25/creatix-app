import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from './auth.service';
import { CatalogPage } from './catalog-page';
import { environment } from '../../../environments/environment';

export const inventoryMovementsRoute = '/inventario/movimientos';

export type InventoryMovementType =
  | 'ENTRY'
  | 'EXIT'
  | 'REVERSAL'
  | 'OPENING'
  | 'ADJUSTMENT'
  | 'TRANSFER_OUT'
  | 'TRANSFER_IN'
  | 'COUNT'
  | 'CONSUMPTION';

export type InventoryMovementStatus = 'DRAFT' | 'CONFIRMED';

export interface InventoryMovementLine {
  id: string;
  lineNumber: number;
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  locationId: string;
  locationCode: string;
  locationName: string;
  productId: string;
  productCode: string;
  productName: string;
  variantId: string;
  variantLabel: string;
  sku: string | null;
  direction: 'IN' | 'OUT';
  quantity: string;
  unitId: string;
  unitCode: string;
  unitSymbol: string;
  unitEquivalenceId: string | null;
  factor: string;
  baseQuantity: string;
  baseUnitId: string;
  baseUnitCode: string;
  baseUnitSymbol: string;
  reservedDelta: string;
  transitDelta: string;
  physicalBefore: string | null;
  physicalAfter: string | null;
  notes: string | null;
}

export interface InventoryMovementSummary {
  id: string;
  tenantId: string;
  number: string;
  type: InventoryMovementType;
  status: InventoryMovementStatus;
  sourceType: string;
  sourceId: string | null;
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  locationId: string;
  locationCode: string;
  locationName: string;
  reference: string | null;
  reason: string;
  precision: 'REAL' | 'ESTIMATED';
  adjustmentMode: 'DELTA' | 'COUNTED' | 'PERIODIC_REVIEW' | null;
  consumptionOrigin: string | null;
  reversalOfId: string | null;
  reversalOfNumber: string | null;
  reversedById: string | null;
  reversedByNumber: string | null;
  lineCount: number;
  totalBaseQuantity: string;
  firstVariantSummary: string | null;
  createdById: string;
  createdByName: string;
  confirmedById: string | null;
  confirmedByName: string | null;
  confirmedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface InventoryMovementDetail extends InventoryMovementSummary {
  lines: InventoryMovementLine[];
}

export interface InventoryMovementQuery {
  page: number;
  pageSize: 5 | 10 | 20 | 50;
  search: string;
  status: '' | InventoryMovementStatus;
  type: '' | InventoryMovementType;
  warehouseId: string;
  sort: '-createdAt' | 'createdAt' | 'number' | '-number';
}

export interface InventoryMovementPage
  extends CatalogPage<InventoryMovementSummary> {
  totalPages: number;
  stats: {
    total: number;
    confirmed: number;
    drafts: number;
    reversals: number;
  };
}

export interface InventoryVariantEquivalenceOption {
  id: string;
  unitId: string;
  unitCode: string;
  unitSymbol: string;
  unitName: string;
  factor: string;
  allowsFractional: boolean;
  use: string;
}

export interface InventoryVariantOption {
  variantId: string;
  productId: string;
  productCode: string;
  productName: string;
  variantLabel: string;
  sku: string | null;
  inventoryControl: 'EXACT' | 'ESTIMATED' | 'PERIODIC' | 'NONE';
  baseUnitId: string;
  baseUnitCode: string;
  baseUnitSymbol: string;
  baseUnitName: string;
  equivalences: InventoryVariantEquivalenceOption[];
}

export interface MovementLinePayload {
  variantId: string;
  locationId?: string | null;
  quantity: string;
  unitId?: string | null;
  unitEquivalenceId?: string | null;
  notes?: string | null;
}

export interface MovementDraftPayload {
  type: 'ENTRY' | 'EXIT';
  warehouseId: string;
  locationId: string | null;
  reference: string | null;
  reason: string;
  lines: MovementLinePayload[];
}

@Injectable({ providedIn: 'root' })
export class InventoryMovementsService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly url = `${environment.apiUrl}/tenants/active/inventory/movements`;

  list({ status, type, warehouseId, ...pagination }: InventoryMovementQuery) {
    return firstValueFrom(
      this.http.get<InventoryMovementPage>(this.url, {
        ...this.options(),
        params: {
          ...pagination,
          ...(status ? { status } : {}),
          ...(type ? { type } : {}),
          ...(warehouseId ? { warehouseId } : {}),
        },
      }),
    );
  }

  find(id: string) {
    return firstValueFrom(
      this.http.get<InventoryMovementDetail>(
        `${this.url}/${id}`,
        this.options(),
      ),
    );
  }

  listVariants(search = '') {
    return firstValueFrom(
      this.http.get<InventoryVariantOption[]>(`${this.url}/variants`, {
        ...this.options(),
        params: search ? { search } : {},
      }),
    );
  }

  createDraft(payload: MovementDraftPayload) {
    return firstValueFrom(
      this.http.post<InventoryMovementDetail>(
        this.url,
        payload,
        this.options(),
      ),
    );
  }

  updateDraft(id: string, payload: MovementDraftPayload) {
    return firstValueFrom(
      this.http.patch<InventoryMovementDetail>(
        `${this.url}/${id}`,
        payload,
        this.options(),
      ),
    );
  }

  deleteDraft(id: string) {
    return firstValueFrom(
      this.http.delete<{ deleted: true }>(`${this.url}/${id}`, this.options()),
    );
  }

  confirmDraft(id: string, idempotencyKey: string) {
    return firstValueFrom(
      this.http.post<InventoryMovementDetail>(
        `${this.url}/${id}/confirm`,
        { idempotencyKey },
        this.options(idempotencyKey),
      ),
    );
  }

  reverse(id: string, reason: string, idempotencyKey: string) {
    return firstValueFrom(
      this.http.post<InventoryMovementDetail>(
        `${this.url}/${id}/reverse`,
        { reason, idempotencyKey },
        this.options(idempotencyKey),
      ),
    );
  }

  private options(idempotencyKey?: string) {
    const token = this.auth.getAccessToken();
    const headers: Record<string, string> = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;
    if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
    return { headers };
  }
}
