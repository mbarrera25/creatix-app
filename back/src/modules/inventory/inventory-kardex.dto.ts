import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  Matches,
  Min,
} from 'class-validator';
import { InventoryControl } from '../products/product.entity';
import {
  InventoryAdjustmentMode,
  InventoryMovementDirection,
  InventoryMovementPrecision,
  InventoryMovementSource,
  InventoryMovementType,
} from './inventory-movement.entity';

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export class InventoryKardexQueryDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4', {
    message: 'La variante es obligatoria y debe ser un UUID válido.',
  })
  variantId: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  warehouseId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  locationId?: string;

  @ApiPropertyOptional({ example: '2026-12-01' })
  @IsOptional()
  @Matches(ISO_DATE_PATTERN, {
    message: 'dateFrom debe tener formato YYYY-MM-DD.',
  })
  dateFrom?: string;

  @ApiPropertyOptional({ example: '2026-12-31' })
  @IsOptional()
  @Matches(ISO_DATE_PATTERN, {
    message: 'dateTo debe tener formato YYYY-MM-DD.',
  })
  dateTo?: string;

  @ApiPropertyOptional({ enum: InventoryMovementType })
  @IsOptional()
  @IsEnum(InventoryMovementType)
  type?: InventoryMovementType;

  @ApiPropertyOptional({ enum: InventoryMovementSource })
  @IsOptional()
  @IsEnum(InventoryMovementSource)
  sourceType?: InventoryMovementSource;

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
}

export class InventoryKardexEntryDto {
  @ApiProperty({ format: 'uuid' }) lineId: string;
  @ApiProperty({ format: 'uuid' }) movementId: string;
  @ApiProperty() lineNumber: number;
  @ApiProperty() number: string;
  @ApiProperty({ enum: InventoryMovementType }) type: InventoryMovementType;
  @ApiProperty({ enum: InventoryMovementSource })
  sourceType: InventoryMovementSource;
  @ApiProperty({ enum: InventoryMovementPrecision })
  precision: InventoryMovementPrecision;
  @ApiPropertyOptional({ enum: InventoryAdjustmentMode, nullable: true })
  adjustmentMode: InventoryAdjustmentMode | null;
  @ApiPropertyOptional({ nullable: true }) consumptionOrigin: string | null;
  @ApiProperty() confirmedAt: Date;
  @ApiProperty() confirmedByName: string;
  @ApiProperty({ format: 'uuid' }) warehouseId: string;
  @ApiProperty() warehouseCode: string;
  @ApiProperty() warehouseName: string;
  @ApiProperty({ format: 'uuid' }) locationId: string;
  @ApiProperty() locationCode: string;
  @ApiProperty() locationName: string;
  @ApiProperty({ enum: InventoryMovementDirection })
  direction: InventoryMovementDirection;
  @ApiProperty() originalQuantity: string;
  @ApiProperty() unitSymbol: string;
  @ApiProperty() factor: string;
  @ApiProperty() baseQuantity: string;
  @ApiProperty() inQuantity: string;
  @ApiProperty() outQuantity: string;
  @ApiProperty() runningBalance: string;
  @ApiProperty() baseUnitSymbol: string;
  @ApiPropertyOptional({ nullable: true }) reference: string | null;
  @ApiProperty() reason: string;
  @ApiPropertyOptional({ nullable: true }) notes: string | null;
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  reversalOfId: string | null;
  @ApiPropertyOptional({ nullable: true }) reversalOfNumber: string | null;
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  reversedById: string | null;
  @ApiPropertyOptional({ nullable: true }) reversedByNumber: string | null;
}

export class InventoryKardexScopeDto {
  @ApiProperty({ format: 'uuid' }) productId: string;
  @ApiProperty() productCode: string;
  @ApiProperty() productName: string;
  @ApiProperty({ format: 'uuid' }) variantId: string;
  @ApiProperty() variantLabel: string;
  @ApiPropertyOptional({ nullable: true }) sku: string | null;
  @ApiProperty({ enum: InventoryControl }) inventoryControl: InventoryControl;
  @ApiProperty() baseUnitCode: string;
  @ApiProperty() baseUnitSymbol: string;
  @ApiPropertyOptional({ nullable: true }) warehouseCode: string | null;
  @ApiPropertyOptional({ nullable: true }) warehouseName: string | null;
  @ApiPropertyOptional({ nullable: true }) locationCode: string | null;
  @ApiPropertyOptional({ nullable: true }) locationName: string | null;
}

export class InventoryKardexSummaryDto {
  @ApiProperty() openingBalance: string;
  @ApiProperty() periodInTotal: string;
  @ApiProperty() periodOutTotal: string;
  @ApiProperty() closingBalance: string;
  @ApiProperty() movementCount: number;
}

export class InventoryKardexPageDto {
  @ApiProperty({ type: InventoryKardexScopeDto })
  scope: InventoryKardexScopeDto;
  @ApiProperty({ type: InventoryKardexSummaryDto })
  summary: InventoryKardexSummaryDto;
  @ApiProperty({ type: [InventoryKardexEntryDto] })
  items: InventoryKardexEntryDto[];
  @ApiProperty() total: number;
  @ApiProperty() page: number;
  @ApiProperty() pageSize: number;
  @ApiProperty() totalPages: number;
}
