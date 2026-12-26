import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { PurchaseReceptionRecordStatus } from './purchase-operations.entity';
import { PurchaseActorDto } from './purchase.dto';

export class PurchaseAllocationItemInputDto {
  @IsUUID()
  orderId: string;

  @IsOptional()
  @IsUUID()
  orderLineId?: string | null;

  @IsNotEmpty()
  @Transform(({ value }) =>
    value === undefined || value === null ? '' : String(value),
  )
  @IsString()
  quantity: string;

  @IsOptional()
  @IsString()
  unitMode?: 'PURCHASE' | 'BASE';

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string | null;
}

export class SetPurchaseLineAllocationsDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PurchaseAllocationItemInputDto)
  allocations: PurchaseAllocationItemInputDto[];
}

export class CreatePurchaseReceptionLineInputDto {
  @IsUUID()
  purchaseLineId: string;

  @IsNotEmpty()
  @Transform(({ value }) =>
    value === undefined || value === null ? '' : String(value),
  )
  @IsString()
  quantity: string;

  @IsOptional()
  @IsString()
  unitMode?: 'PURCHASE' | 'BASE';
}

export class CreatePurchaseReceptionDto {
  @IsUUID()
  warehouseId: string;

  @IsOptional()
  @IsUUID()
  locationId?: string | null;

  @IsDateString()
  receptionDate: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  reference?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  idempotencyKey?: string | null;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreatePurchaseReceptionLineInputDto)
  lines: CreatePurchaseReceptionLineInputDto[];
}

export class ReversePurchaseReceptionDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  reason: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  idempotencyKey?: string | null;
}

export class PurchaseOrderOptionsQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;
}

export interface PurchaseOrderOptionLineDto {
  id: string;
  lineNumber: number;
  productName: string;
  variantLabel: string;
  quantity: string;
}

export interface PurchaseOrderOptionDto {
  id: string;
  orderNumber: string;
  clientName: string;
  orderDate: string;
  status: string;
  currencyCode: string;
  totalAmount: string;
  lines: PurchaseOrderOptionLineDto[];
}

export interface PurchaseReceptionWarehouseOptionDto {
  id: string;
  code: string;
  name: string;
  branchId: string | null;
  locations: {
    id: string;
    code: string;
    name: string;
    isDefault: boolean;
  }[];
}

export interface PurchaseOrderAllocationResponseDto {
  id: string;
  purchaseId: string;
  purchaseLineId: string;
  purchaseLineNumber: number;
  purchaseLineDescription: string;
  purchaseLineUnitSymbol: string;
  purchaseLineBaseUnitSymbol: string | null;
  baseQuantity: string | null;
  orderId: string;
  orderNumber: string;
  clientName: string;
  orderLineId: string | null;
  orderLineLabel: string | null;
  quantity: string;
  allocatedAmount: string;
  baseAllocatedAmount: string | null;
  currencyCode: string;
  baseCurrencyCode: string | null;
  notes: string | null;
  createdAt: Date;
}

export interface PurchaseReceptionLineResponseDto {
  id: string;
  purchaseLineId: string;
  descriptionSnapshot: string;
  variantLabelSnapshot: string | null;
  unitSymbolSnapshot: string;
  quantity: string;
  generatedStock: boolean;
}

export interface PurchaseReceptionResponseDto {
  id: string;
  purchaseId: string;
  receptionNumber: string;
  warehouseId: string;
  locationId: string | null;
  warehouseName: string;
  receptionDate: string;
  reference: string | null;
  notes: string | null;
  status: PurchaseReceptionRecordStatus;
  inventoryMovementId: string | null;
  inventoryMovementNumber: string | null;
  reversalMovementId: string | null;
  reversalMovementNumber: string | null;
  reversedAt: Date | null;
  reversalReason: string | null;
  createdBy: PurchaseActorDto;
  createdAt: Date;
  lines: PurchaseReceptionLineResponseDto[];
}
