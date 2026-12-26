import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from './auth.service';
import { CatalogPage } from './catalog-page';
import { environment } from '../../../environments/environment';
import { InventoryBalanceRow } from './inventory-balances.service';
import {
  InventoryMovementDetail,
  InventoryMovementStatus,
  InventoryMovementSummary,
  InventoryMovementType,
  MovementLinePayload,
} from './inventory-movements.service';

export const inventoryOverviewRoute = '/inventario/resumen';
export const inventoryStockRoute = '/inventario/existencias';
export const inventoryOpeningsRoute = '/inventario/movimientos/apertura';
export const inventoryAdjustmentsRoute = '/inventario/ajustes';
export const inventoryConsumptionsRoute = '/inventario/ajustes/consumos';
export const inventoryKardexRoute = '/inventario/kardex';

export type InventoryControlMode = 'EXACT' | 'ESTIMATED' | 'PERIODIC' | 'NONE';
export type InventoryStockStatus = 'IN_STOCK' | 'OUT_OF_STOCK' | 'NOT_APPLICABLE';
export type InventoryAdjustmentMode = 'DELTA' | 'COUNTED' | 'PERIODIC_REVIEW';

export interface InventoryOpeningQuery {
  page: number;
  pageSize: 5 | 10 | 20 | 50;
  search: string;
  status: '' | InventoryMovementStatus;
  warehouseId: string;
  sort: '-createdAt' | 'createdAt' | 'number' | '-number';
}

export interface InventoryOpeningPage
  extends CatalogPage<InventoryMovementSummary> {
  totalPages: number;
  stats: {
    total: number;
    confirmed: number;
    drafts: number;
    openedIdentities: number;
  };
}

export interface CreateOpeningPayload {
  warehouseId: string;
  locationId: string | null;
  reference: string | null;
  reason: string | null;
  confirmNow: boolean;
  idempotencyKey?: string | null;
  lines: MovementLinePayload[];
}

export interface InventoryAdjustmentItem {
  id: string;
  number: string;
  adjustmentMode: InventoryAdjustmentMode | null;
  precision: 'REAL' | 'ESTIMATED';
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
  unitSymbol: string;
  factor: string;
  baseQuantity: string;
  signedDelta: string;
  baseUnitSymbol: string;
  physicalBefore: string;
  physicalAfter: string;
  reason: string;
  notes: string | null;
  reference: string | null;
  reversedById: string | null;
  reversedByNumber: string | null;
  confirmedByName: string;
  confirmedAt: string;
}

export interface InventoryAdjustmentQuery {
  page: number;
  pageSize: 5 | 10 | 20 | 50;
  search: string;
  warehouseId: string;
  adjustmentMode: '' | InventoryAdjustmentMode;
  sort: '-createdAt' | 'createdAt' | 'number' | '-number';
}

export interface InventoryAdjustmentPage
  extends CatalogPage<InventoryAdjustmentItem> {
  totalPages: number;
  stats: {
    total: number;
    positive: number;
    negative: number;
    reversed: number;
  };
}

export interface CreateAdjustmentPayload {
  warehouseId: string;
  locationId?: string | null;
  variantId: string;
  mode: InventoryAdjustmentMode;
  direction?: 'IN' | 'OUT';
  quantity?: string;
  countedQuantity?: string;
  unitId?: string | null;
  unitEquivalenceId?: string | null;
  expectedVersion?: number;
  reason: string;
  notes?: string | null;
  reference?: string | null;
  idempotencyKey?: string | null;
}

export interface InventoryConsumptionItem {
  productId: string;
  productCode: string;
  productName: string;
  productType: string;
  inventoryControl: InventoryControlMode;
  variantId: string;
  variantLabel: string;
  sku: string | null;
  baseUnitId: string;
  baseUnitCode: string;
  baseUnitSymbol: string;
  warehouseId: string | null;
  warehouseCode: string | null;
  warehouseName: string | null;
  locationId: string | null;
  locationCode: string | null;
  locationName: string | null;
  physicalQuantity: string | null;
  version: number;
  lastRegularizedAt: string | null;
  lastConsumptionAt: string | null;
  estimatedSinceLastReview: number;
  controlled: boolean;
  trackingSummary: string;
}

export interface InventoryConsumptionQuery {
  page: number;
  pageSize: 5 | 10 | 20 | 50;
  search: string;
  warehouseId: string;
  inventoryControl: '' | InventoryControlMode;
  sort: 'product' | '-product';
}

export interface InventoryConsumptionPage
  extends CatalogPage<InventoryConsumptionItem> {
  totalPages: number;
  stats: {
    exact: number;
    estimated: number;
    periodic: number;
    none: number;
  };
}

export interface InventoryConsumptionHistoryItem {
  id: string;
  number: string;
  type: InventoryMovementType;
  precision: 'REAL' | 'ESTIMATED';
  adjustmentMode: InventoryAdjustmentMode | null;
  consumptionOrigin: string | null;
  warehouseCode: string;
  warehouseName: string;
  locationCode: string;
  productName: string;
  productCode: string;
  variantLabel: string;
  sku: string | null;
  direction: 'IN' | 'OUT';
  quantity: string;
  unitSymbol: string;
  baseQuantity: string;
  baseUnitSymbol: string;
  physicalBefore: string;
  physicalAfter: string;
  reason: string;
  notes: string | null;
  confirmedByName: string;
  confirmedAt: string;
}

export interface InventoryConsumptionHistoryPage
  extends CatalogPage<InventoryConsumptionHistoryItem> {
  totalPages: number;
}

export interface CreateConsumptionPayload {
  variantId: string;
  warehouseId: string;
  locationId?: string | null;
  quantity?: string;
  observedQuantity?: string;
  unitId?: string | null;
  unitEquivalenceId?: string | null;
  origin?: string | null;
  reference?: string | null;
  reason?: string | null;
  notes?: string | null;
  expectedVersion?: number;
  idempotencyKey?: string | null;
}

export interface InventoryKardexQuery {
  variantId: string;
  warehouseId: string;
  locationId: string;
  dateFrom: string;
  dateTo: string;
  type: '' | InventoryMovementType;
  page: number;
  pageSize: 5 | 10 | 20 | 50;
}

export interface InventoryKardexEntry {
  lineId: string;
  movementId: string;
  lineNumber: number;
  number: string;
  type: InventoryMovementType;
  sourceType: string;
  precision: 'REAL' | 'ESTIMATED';
  adjustmentMode: InventoryAdjustmentMode | null;
  consumptionOrigin: string | null;
  confirmedAt: string;
  confirmedByName: string;
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  locationId: string;
  locationCode: string;
  locationName: string;
  direction: 'IN' | 'OUT';
  originalQuantity: string;
  unitSymbol: string;
  factor: string;
  baseQuantity: string;
  inQuantity: string;
  outQuantity: string;
  runningBalance: string;
  baseUnitSymbol: string;
  reference: string | null;
  reason: string;
  notes: string | null;
  reversalOfId: string | null;
  reversalOfNumber: string | null;
  reversedById: string | null;
  reversedByNumber: string | null;
}

export interface InventoryKardexPage extends CatalogPage<InventoryKardexEntry> {
  totalPages: number;
  scope: {
    productId: string;
    productCode: string;
    productName: string;
    variantId: string;
    variantLabel: string;
    sku: string | null;
    inventoryControl: InventoryControlMode;
    baseUnitCode: string;
    baseUnitSymbol: string;
    warehouseCode: string | null;
    warehouseName: string | null;
    locationCode: string | null;
    locationName: string | null;
  };
  summary: {
    openingBalance: string;
    periodInTotal: string;
    periodOutTotal: string;
    closingBalance: string;
    movementCount: number;
  };
}

export interface InventoryStockQuery {
  page: number;
  pageSize: 5 | 10 | 20 | 50;
  search: string;
  branchId: string;
  warehouseId: string;
  locationId: string;
  inventoryControl: '' | InventoryControlMode;
  stockStatus: '' | InventoryStockStatus;
  sort: 'product' | '-product' | 'physical' | '-physical';
}

export interface InventoryStockItem {
  rowKey: string;
  productId: string;
  productCode: string;
  productName: string;
  productType: string;
  inventoryControl: InventoryControlMode;
  supplyPreference: string;
  variantId: string;
  variantLabel: string;
  sku: string | null;
  baseUnitId: string;
  baseUnitCode: string;
  baseUnitSymbol: string;
  branchId: string | null;
  branchName: string | null;
  warehouseId: string | null;
  warehouseCode: string | null;
  warehouseName: string | null;
  locationId: string | null;
  locationCode: string | null;
  locationName: string | null;
  physicalQuantity: string | null;
  stockStatus: InventoryStockStatus;
  controlled: boolean;
  version: number;
  updatedAt: string | null;
}

export interface InventoryStockPage extends CatalogPage<InventoryStockItem> {
  totalPages: number;
  stats: {
    variantsWithStock: number;
    variantsOutOfStock: number;
    nonControlledVariants: number;
    estimatedOrPeriodicVariants: number;
  };
}

@Injectable({ providedIn: 'root' })
export class InventoryOperationsService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly apiBase = `${environment.apiUrl}/tenants/active/inventory`;

  getBalanceIdentity(
    warehouseId: string,
    variantId: string,
    locationId?: string | null,
  ) {
    return firstValueFrom(
      this.http.get<InventoryBalanceRow>(`${this.apiBase}/balances/identity`, {
        ...this.options(),
        params: {
          warehouseId,
          variantId,
          ...(locationId ? { locationId } : {}),
        },
      }),
    );
  }

  // CREAT-30 Openings
  listOpenings({ status, warehouseId, ...rest }: InventoryOpeningQuery) {
    return firstValueFrom(
      this.http.get<InventoryOpeningPage>(`${this.apiBase}/openings`, {
        ...this.options(),
        params: {
          ...rest,
          ...(status ? { status } : {}),
          ...(warehouseId ? { warehouseId } : {}),
        },
      }),
    );
  }

  findOpening(id: string) {
    return firstValueFrom(
      this.http.get<InventoryMovementDetail>(
        `${this.apiBase}/openings/${id}`,
        this.options(),
      ),
    );
  }

  createOpening(payload: CreateOpeningPayload, idempotencyKey?: string) {
    return firstValueFrom(
      this.http.post<InventoryMovementDetail>(
        `${this.apiBase}/openings`,
        { ...payload, ...(idempotencyKey ? { idempotencyKey } : {}) },
        this.options(idempotencyKey),
      ),
    );
  }

  confirmOpening(id: string, idempotencyKey: string) {
    return firstValueFrom(
      this.http.post<InventoryMovementDetail>(
        `${this.apiBase}/openings/${id}/confirm`,
        { idempotencyKey },
        this.options(idempotencyKey),
      ),
    );
  }

  deleteOpening(id: string) {
    return firstValueFrom(
      this.http.delete<{ deleted: true }>(
        `${this.apiBase}/openings/${id}`,
        this.options(),
      ),
    );
  }

  // CREAT-31 Adjustments
  listAdjustments({
    warehouseId,
    adjustmentMode,
    ...rest
  }: InventoryAdjustmentQuery) {
    return firstValueFrom(
      this.http.get<InventoryAdjustmentPage>(`${this.apiBase}/adjustments`, {
        ...this.options(),
        params: {
          ...rest,
          ...(warehouseId ? { warehouseId } : {}),
          ...(adjustmentMode ? { adjustmentMode } : {}),
        },
      }),
    );
  }

  findAdjustment(id: string) {
    return firstValueFrom(
      this.http.get<InventoryMovementDetail>(
        `${this.apiBase}/adjustments/${id}`,
        this.options(),
      ),
    );
  }

  createAdjustment(payload: CreateAdjustmentPayload, idempotencyKey: string) {
    return firstValueFrom(
      this.http.post<InventoryMovementDetail>(
        `${this.apiBase}/adjustments`,
        { ...payload, idempotencyKey },
        this.options(idempotencyKey),
      ),
    );
  }

  reverseAdjustment(id: string, reason: string, idempotencyKey: string) {
    return firstValueFrom(
      this.http.post<InventoryMovementDetail>(
        `${this.apiBase}/adjustments/${id}/reverse`,
        { reason, idempotencyKey },
        this.options(idempotencyKey),
      ),
    );
  }

  // CREAT-33 Consumptions
  listConsumptions({
    warehouseId,
    inventoryControl,
    ...rest
  }: InventoryConsumptionQuery) {
    return firstValueFrom(
      this.http.get<InventoryConsumptionPage>(`${this.apiBase}/consumptions`, {
        ...this.options(),
        params: {
          ...rest,
          ...(warehouseId ? { warehouseId } : {}),
          ...(inventoryControl ? { inventoryControl } : {}),
        },
      }),
    );
  }

  listConsumptionHistory(
    page: number,
    pageSize: 5 | 10 | 20 | 50,
    warehouseId = '',
  ) {
    return firstValueFrom(
      this.http.get<InventoryConsumptionHistoryPage>(
        `${this.apiBase}/consumptions/history`,
        {
          ...this.options(),
          params: {
            page,
            pageSize,
            ...(warehouseId ? { warehouseId } : {}),
          },
        },
      ),
    );
  }

  registerConsumption(
    payload: CreateConsumptionPayload,
    idempotencyKey: string,
  ) {
    return firstValueFrom(
      this.http.post<InventoryMovementDetail>(
        `${this.apiBase}/consumptions`,
        { ...payload, idempotencyKey },
        this.options(idempotencyKey),
      ),
    );
  }

  // CREAT-36 Kardex
  queryKardex({
    variantId,
    warehouseId,
    locationId,
    dateFrom,
    dateTo,
    type,
    page,
    pageSize,
  }: InventoryKardexQuery) {
    return firstValueFrom(
      this.http.get<InventoryKardexPage>(`${this.apiBase}/kardex`, {
        ...this.options(),
        params: {
          variantId,
          page,
          pageSize,
          ...(warehouseId ? { warehouseId } : {}),
          ...(locationId ? { locationId } : {}),
          ...(dateFrom ? { dateFrom } : {}),
          ...(dateTo ? { dateTo } : {}),
          ...(type ? { type } : {}),
        },
      }),
    );
  }

  // CREAT-37 Stock
  listStock({
    branchId,
    warehouseId,
    locationId,
    inventoryControl,
    stockStatus,
    ...rest
  }: InventoryStockQuery) {
    return firstValueFrom(
      this.http.get<InventoryStockPage>(`${this.apiBase}/stock`, {
        ...this.options(),
        params: {
          ...rest,
          ...(branchId ? { branchId } : {}),
          ...(warehouseId ? { warehouseId } : {}),
          ...(locationId ? { locationId } : {}),
          ...(inventoryControl ? { inventoryControl } : {}),
          ...(stockStatus ? { stockStatus } : {}),
        },
      }),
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
