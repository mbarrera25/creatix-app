import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';
import {
  InventoryControl,
  ProductType,
  SupplyPreference,
} from '../products/product.entity';
import { InventoryOwnership } from './inventory-balance.entity';
import { WarehouseType } from './warehouse.entity';

function normalizeText(value: unknown): unknown {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value;
}

function toOptionalBoolean(value: unknown): unknown {
  if (value === 'true' || value === true) return true;
  if (value === 'false' || value === false) return false;
  return undefined;
}

export class InventoryBalanceListQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ enum: [5, 10, 20, 50], default: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsIn([5, 10, 20, 50])
  pageSize?: 5 | 10 | 20 | 50 = 10;

  @ApiPropertyOptional({
    description:
      'Búsqueda por SKU, código/nombre de producto, almacén o ubicación',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Transform(({ value }) => normalizeText(value))
  search?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  warehouseId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  locationId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  variantId?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Transform(({ value }) => toOptionalBoolean(value))
  @IsBoolean()
  onlyNonZero?: boolean = false;

  @ApiPropertyOptional({
    enum: ['product', '-product', 'physical', '-physical'],
    default: 'product',
  })
  @IsOptional()
  @IsIn(['product', '-product', 'physical', '-physical'])
  sort?: 'product' | '-product' | 'physical' | '-physical' = 'product';
}

export class InventoryBalanceIdentityQueryDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4', { message: 'El almacén debe ser un UUID válido.' })
  warehouseId: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Si se omite, se resuelve la ubicación lógica predeterminada GENERAL.',
  })
  @IsOptional()
  @IsUUID('4', { message: 'La ubicación debe ser un UUID válido.' })
  locationId?: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID('4', { message: 'La variante debe ser un UUID válido.' })
  variantId: string;
}

export class InventoryBalanceResponseDto {
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  id: string | null;

  @ApiProperty()
  exists: boolean;

  @ApiProperty({ format: 'uuid' })
  tenantId: string;

  @ApiProperty({ format: 'uuid' })
  warehouseId: string;

  @ApiProperty()
  warehouseCode: string;

  @ApiProperty()
  warehouseName: string;

  @ApiProperty({ enum: WarehouseType })
  warehouseType: WarehouseType;

  @ApiProperty()
  warehouseIsTransit: boolean;

  @ApiProperty({ format: 'uuid' })
  locationId: string;

  @ApiProperty()
  locationCode: string;

  @ApiProperty()
  locationName: string;

  @ApiProperty()
  locationIsDefault: boolean;

  @ApiProperty({ format: 'uuid' })
  productId: string;

  @ApiProperty()
  productCode: string;

  @ApiProperty()
  productName: string;

  @ApiProperty({ enum: ProductType })
  productType: ProductType;

  @ApiProperty({ enum: InventoryControl })
  inventoryControl: InventoryControl;

  @ApiProperty({ enum: SupplyPreference })
  supplyPreference: SupplyPreference;

  @ApiProperty({ format: 'uuid' })
  variantId: string;

  @ApiProperty()
  isDefaultVariant: boolean;

  @ApiProperty()
  variantLabel: string;

  @ApiPropertyOptional({ nullable: true })
  sku: string | null;

  @ApiProperty({ format: 'uuid' })
  baseUnitId: string;

  @ApiProperty()
  baseUnitCode: string;

  @ApiProperty()
  baseUnitSymbol: string;

  @ApiProperty({ enum: InventoryOwnership })
  ownership: InventoryOwnership;

  @ApiProperty({ example: '12.5' })
  physicalQuantity: string;

  @ApiProperty({ example: '2' })
  reservedQuantity: string;

  @ApiProperty({ example: '10.5' })
  availableQuantity: string;

  @ApiProperty({ example: '0' })
  transitQuantity: string;

  @ApiProperty()
  version: number;

  @ApiPropertyOptional({ nullable: true })
  updatedAt: Date | null;
}

export class InventoryBalanceStatsDto {
  @ApiProperty()
  totalRows: number;

  @ApiProperty()
  positivePhysical: number;

  @ApiProperty()
  withReserved: number;

  @ApiProperty()
  withTransit: number;
}

export class InventoryBalancePageDto {
  @ApiProperty({ type: [InventoryBalanceResponseDto] })
  items: InventoryBalanceResponseDto[];

  @ApiProperty()
  total: number;

  @ApiProperty()
  page: number;

  @ApiProperty()
  pageSize: number;

  @ApiProperty()
  totalPages: number;

  @ApiProperty({ type: InventoryBalanceStatsDto })
  stats: InventoryBalanceStatsDto;
}
