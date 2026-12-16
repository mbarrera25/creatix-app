import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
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

export enum InventoryStockStatus {
  IN_STOCK = 'IN_STOCK',
  OUT_OF_STOCK = 'OUT_OF_STOCK',
  NOT_APPLICABLE = 'NOT_APPLICABLE',
}

function normalizeText(value: unknown): unknown {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value;
}

export class InventoryStockListQueryDto {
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

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Transform(({ value }) => normalizeText(value))
  search?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  branchId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  warehouseId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  locationId?: string;

  @ApiPropertyOptional({ enum: InventoryControl })
  @IsOptional()
  @IsEnum(InventoryControl)
  inventoryControl?: InventoryControl;

  @ApiPropertyOptional({ enum: InventoryStockStatus })
  @IsOptional()
  @IsEnum(InventoryStockStatus)
  stockStatus?: InventoryStockStatus;

  @ApiPropertyOptional({
    enum: ['product', '-product', 'physical', '-physical'],
    default: 'product',
  })
  @IsOptional()
  @IsIn(['product', '-product', 'physical', '-physical'])
  sort?: 'product' | '-product' | 'physical' | '-physical' = 'product';
}

export class InventoryStockItemDto {
  @ApiProperty() rowKey: string;
  @ApiProperty({ format: 'uuid' }) productId: string;
  @ApiProperty() productCode: string;
  @ApiProperty() productName: string;
  @ApiProperty({ enum: ProductType }) productType: ProductType;
  @ApiProperty({ enum: InventoryControl }) inventoryControl: InventoryControl;
  @ApiProperty({ enum: SupplyPreference }) supplyPreference: SupplyPreference;
  @ApiProperty({ format: 'uuid' }) variantId: string;
  @ApiProperty() variantLabel: string;
  @ApiPropertyOptional({ nullable: true }) sku: string | null;
  @ApiProperty({ format: 'uuid' }) baseUnitId: string;
  @ApiProperty() baseUnitCode: string;
  @ApiProperty() baseUnitSymbol: string;
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  branchId: string | null;
  @ApiPropertyOptional({ nullable: true }) branchName: string | null;
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  warehouseId: string | null;
  @ApiPropertyOptional({ nullable: true }) warehouseCode: string | null;
  @ApiPropertyOptional({ nullable: true }) warehouseName: string | null;
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  locationId: string | null;
  @ApiPropertyOptional({ nullable: true }) locationCode: string | null;
  @ApiPropertyOptional({ nullable: true }) locationName: string | null;
  @ApiPropertyOptional({
    nullable: true,
    description:
      'Existencia física actual en unidad base, o null si no aplica control.',
  })
  physicalQuantity: string | null;
  @ApiProperty({ enum: InventoryStockStatus })
  stockStatus: InventoryStockStatus;
  @ApiProperty() controlled: boolean;
  @ApiProperty() version: number;
  @ApiPropertyOptional({ nullable: true }) updatedAt: Date | null;
}

export class InventoryStockStatsDto {
  @ApiProperty() variantsWithStock: number;
  @ApiProperty() variantsOutOfStock: number;
  @ApiProperty() nonControlledVariants: number;
  @ApiProperty() estimatedOrPeriodicVariants: number;
}

export class InventoryStockPageDto {
  @ApiProperty({ type: [InventoryStockItemDto] })
  items: InventoryStockItemDto[];
  @ApiProperty() total: number;
  @ApiProperty() page: number;
  @ApiProperty() pageSize: number;
  @ApiProperty() totalPages: number;
  @ApiProperty({ type: InventoryStockStatsDto })
  stats: InventoryStockStatsDto;
}
