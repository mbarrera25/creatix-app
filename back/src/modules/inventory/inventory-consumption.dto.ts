import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import { InventoryControl, ProductType } from '../products/product.entity';
import {
  InventoryAdjustmentMode,
  InventoryMovementDirection,
  InventoryMovementPrecision,
  InventoryMovementType,
} from './inventory-movement.entity';

const NON_NEGATIVE_DECIMAL_PATTERN = /^\d{1,18}(?:\.\d{1,12})?$/;

function normalizeText(value: unknown): unknown {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value;
}

function normalizeOptionalText(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim().replace(/\s+/g, ' ');
  return trimmed.length ? trimmed : null;
}

export class InventoryConsumptionListQueryDto {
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
  warehouseId?: string;

  @ApiPropertyOptional({ enum: InventoryControl })
  @IsOptional()
  @IsEnum(InventoryControl)
  inventoryControl?: InventoryControl;

  @ApiPropertyOptional({
    enum: ['product', '-product'],
    default: 'product',
  })
  @IsOptional()
  @IsIn(['product', '-product'])
  sort?: 'product' | '-product' = 'product';
}

export class CreateInventoryConsumptionDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4', { message: 'La variante debe ser un UUID válido.' })
  variantId: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID('4', { message: 'El almacén debe ser un UUID válido.' })
  warehouseId: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID('4', { message: 'La ubicación debe ser un UUID válido.' })
  locationId?: string | null;

  @ApiPropertyOptional({
    example: '1.5',
    description:
      'Cantidad consumida > 0 para modalidades EXACT o ESTIMATED (o consumo manual opcional).',
  })
  @IsOptional()
  @IsString()
  @Matches(NON_NEGATIVE_DECIMAL_PATTERN, {
    message:
      'La cantidad consumida debe ser un decimal exacto válido (hasta 18 enteros y 12 decimales).',
  })
  quantity?: string;

  @ApiPropertyOptional({
    example: '14.5',
    description:
      'Saldo físico observado >= 0 para regularización periódica (PERIODIC).',
  })
  @IsOptional()
  @IsString()
  @Matches(NON_NEGATIVE_DECIMAL_PATTERN, {
    message:
      'El saldo observado debe ser un decimal exacto no negativo válido.',
  })
  observedQuantity?: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID('4')
  unitId?: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID('4')
  unitEquivalenceId?: string | null;

  @ApiPropertyOptional({
    description:
      'Origen o contexto del consumo (ej. Producción manual, Taller, Revisión semanal).',
    maxLength: 80,
    nullable: true,
  })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  @Transform(({ value }) => normalizeOptionalText(value))
  origin?: string | null;

  @ApiPropertyOptional({ maxLength: 60, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  @Transform(({ value }) => normalizeOptionalText(value))
  reference?: string | null;

  @ApiPropertyOptional({ maxLength: 255, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  @Transform(({ value }) => normalizeOptionalText(value))
  reason?: string | null;

  @ApiPropertyOptional({ maxLength: 255, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  @Transform(({ value }) => normalizeOptionalText(value))
  notes?: string | null;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  expectedVersion?: number;

  @ApiPropertyOptional({ maxLength: 100, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Transform(({ value }) => normalizeOptionalText(value))
  idempotencyKey?: string | null;
}

export class InventoryConsumptionItemDto {
  @ApiProperty({ format: 'uuid' }) productId: string;
  @ApiProperty() productCode: string;
  @ApiProperty() productName: string;
  @ApiProperty({ enum: ProductType }) productType: ProductType;
  @ApiProperty({ enum: InventoryControl }) inventoryControl: InventoryControl;
  @ApiProperty({ format: 'uuid' }) variantId: string;
  @ApiProperty() variantLabel: string;
  @ApiPropertyOptional({ nullable: true }) sku: string | null;
  @ApiProperty({ format: 'uuid' }) baseUnitId: string;
  @ApiProperty() baseUnitCode: string;
  @ApiProperty() baseUnitSymbol: string;
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  warehouseId: string | null;
  @ApiPropertyOptional({ nullable: true }) warehouseCode: string | null;
  @ApiPropertyOptional({ nullable: true }) warehouseName: string | null;
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  locationId: string | null;
  @ApiPropertyOptional({ nullable: true }) locationCode: string | null;
  @ApiPropertyOptional({ nullable: true }) locationName: string | null;
  @ApiPropertyOptional({ nullable: true }) physicalQuantity: string | null;
  @ApiProperty() version: number;
  @ApiPropertyOptional({ nullable: true }) lastRegularizedAt: Date | null;
  @ApiPropertyOptional({ nullable: true }) lastConsumptionAt: Date | null;
  @ApiProperty() estimatedSinceLastReview: number;
  @ApiProperty() controlled: boolean;
  @ApiProperty() trackingSummary: string;
}

export class InventoryConsumptionStatsDto {
  @ApiProperty() exact: number;
  @ApiProperty() estimated: number;
  @ApiProperty() periodic: number;
  @ApiProperty() none: number;
}

export class InventoryConsumptionPageDto {
  @ApiProperty({ type: [InventoryConsumptionItemDto] })
  items: InventoryConsumptionItemDto[];
  @ApiProperty() total: number;
  @ApiProperty() page: number;
  @ApiProperty() pageSize: number;
  @ApiProperty() totalPages: number;
  @ApiProperty({ type: InventoryConsumptionStatsDto })
  stats: InventoryConsumptionStatsDto;
}

export class InventoryConsumptionHistoryItemDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() number: string;
  @ApiProperty({ enum: InventoryMovementType }) type: InventoryMovementType;
  @ApiProperty({ enum: InventoryMovementPrecision })
  precision: InventoryMovementPrecision;
  @ApiPropertyOptional({ enum: InventoryAdjustmentMode, nullable: true })
  adjustmentMode: InventoryAdjustmentMode | null;
  @ApiPropertyOptional({ nullable: true }) consumptionOrigin: string | null;
  @ApiProperty() warehouseCode: string;
  @ApiProperty() warehouseName: string;
  @ApiProperty() locationCode: string;
  @ApiProperty() productName: string;
  @ApiProperty() productCode: string;
  @ApiProperty() variantLabel: string;
  @ApiPropertyOptional({ nullable: true }) sku: string | null;
  @ApiProperty({ enum: InventoryMovementDirection })
  direction: InventoryMovementDirection;
  @ApiProperty() quantity: string;
  @ApiProperty() unitSymbol: string;
  @ApiProperty() baseQuantity: string;
  @ApiProperty() baseUnitSymbol: string;
  @ApiProperty() physicalBefore: string;
  @ApiProperty() physicalAfter: string;
  @ApiProperty() reason: string;
  @ApiPropertyOptional({ nullable: true }) notes: string | null;
  @ApiProperty() confirmedByName: string;
  @ApiProperty() confirmedAt: Date;
}

export class InventoryConsumptionHistoryPageDto {
  @ApiProperty({ type: [InventoryConsumptionHistoryItemDto] })
  items: InventoryConsumptionHistoryItemDto[];
  @ApiProperty() total: number;
  @ApiProperty() page: number;
  @ApiProperty() pageSize: number;
  @ApiProperty() totalPages: number;
}
