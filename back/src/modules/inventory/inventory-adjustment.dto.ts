import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import {
  InventoryAdjustmentMode,
  InventoryMovementDirection,
  InventoryMovementPrecision,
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

export class InventoryAdjustmentListQueryDto {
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

  @ApiPropertyOptional({ enum: InventoryAdjustmentMode })
  @IsOptional()
  @IsEnum(InventoryAdjustmentMode)
  adjustmentMode?: InventoryAdjustmentMode;

  @ApiPropertyOptional({
    enum: ['-createdAt', 'createdAt', 'number', '-number'],
    default: '-createdAt',
  })
  @IsOptional()
  @IsIn(['-createdAt', 'createdAt', 'number', '-number'])
  sort?: '-createdAt' | 'createdAt' | 'number' | '-number' = '-createdAt';
}

export class CreateInventoryAdjustmentDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4', { message: 'El almacén debe ser un UUID válido.' })
  warehouseId: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID('4', { message: 'La ubicación debe ser un UUID válido.' })
  locationId?: string | null;

  @ApiProperty({ format: 'uuid' })
  @IsUUID('4', { message: 'La variante debe ser un UUID válido.' })
  variantId: string;

  @ApiProperty({ enum: InventoryAdjustmentMode })
  @IsEnum(InventoryAdjustmentMode, {
    message: 'El modo de ajuste debe ser DELTA, COUNTED o PERIODIC_REVIEW.',
  })
  mode: InventoryAdjustmentMode;

  @ApiPropertyOptional({
    enum: InventoryMovementDirection,
    description: 'Requerido cuando mode = DELTA.',
  })
  @IsOptional()
  @IsEnum(InventoryMovementDirection)
  direction?: InventoryMovementDirection;

  @ApiPropertyOptional({
    example: '3.5',
    description: 'Cantidad > 0 cuando mode = DELTA.',
  })
  @IsOptional()
  @IsString()
  @Matches(NON_NEGATIVE_DECIMAL_PATTERN, {
    message:
      'La cantidad debe ser un decimal exacto válido (hasta 18 enteros y 12 decimales).',
  })
  quantity?: string;

  @ApiPropertyOptional({
    example: '12',
    description:
      'Saldo físico observado >= 0 cuando mode = COUNTED o PERIODIC_REVIEW.',
  })
  @IsOptional()
  @IsString()
  @Matches(NON_NEGATIVE_DECIMAL_PATTERN, {
    message:
      'La cantidad contada debe ser un decimal exacto no negativo válido.',
  })
  countedQuantity?: string;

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
      'Versión del saldo consultada antes de confirmar (0 si no existía fila). Previene sobreescrituras concurrentes.',
    minimum: 0,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  expectedVersion?: number;

  @ApiProperty({ maxLength: 255 })
  @IsString()
  @IsNotEmpty({ message: 'El motivo del ajuste es obligatorio.' })
  @MaxLength(255)
  @Transform(({ value }) => normalizeText(value))
  reason: string;

  @ApiPropertyOptional({ maxLength: 255, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  @Transform(({ value }) => normalizeOptionalText(value))
  notes?: string | null;

  @ApiPropertyOptional({ maxLength: 60, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  @Transform(({ value }) => normalizeOptionalText(value))
  reference?: string | null;

  @ApiPropertyOptional({ maxLength: 100, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Transform(({ value }) => normalizeOptionalText(value))
  idempotencyKey?: string | null;
}

export class InventoryAdjustmentItemDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() number: string;
  @ApiPropertyOptional({ enum: InventoryAdjustmentMode, nullable: true })
  adjustmentMode: InventoryAdjustmentMode | null;
  @ApiProperty({ enum: InventoryMovementPrecision })
  precision: InventoryMovementPrecision;
  @ApiProperty({ format: 'uuid' }) warehouseId: string;
  @ApiProperty() warehouseCode: string;
  @ApiProperty() warehouseName: string;
  @ApiProperty({ format: 'uuid' }) locationId: string;
  @ApiProperty() locationCode: string;
  @ApiProperty() locationName: string;
  @ApiProperty({ format: 'uuid' }) productId: string;
  @ApiProperty() productCode: string;
  @ApiProperty() productName: string;
  @ApiProperty({ format: 'uuid' }) variantId: string;
  @ApiProperty() variantLabel: string;
  @ApiPropertyOptional({ nullable: true }) sku: string | null;
  @ApiProperty({ enum: InventoryMovementDirection })
  direction: InventoryMovementDirection;
  @ApiProperty() quantity: string;
  @ApiProperty() unitSymbol: string;
  @ApiProperty() factor: string;
  @ApiProperty() baseQuantity: string;
  @ApiProperty() signedDelta: string;
  @ApiProperty() baseUnitSymbol: string;
  @ApiProperty() physicalBefore: string;
  @ApiProperty() physicalAfter: string;
  @ApiProperty() reason: string;
  @ApiPropertyOptional({ nullable: true }) notes: string | null;
  @ApiPropertyOptional({ nullable: true }) reference: string | null;
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  reversedById: string | null;
  @ApiPropertyOptional({ nullable: true }) reversedByNumber: string | null;
  @ApiProperty() confirmedByName: string;
  @ApiProperty() confirmedAt: Date;
}

export class InventoryAdjustmentStatsDto {
  @ApiProperty() total: number;
  @ApiProperty() positive: number;
  @ApiProperty() negative: number;
  @ApiProperty() reversed: number;
}

export class InventoryAdjustmentPageDto {
  @ApiProperty({ type: [InventoryAdjustmentItemDto] })
  items: InventoryAdjustmentItemDto[];
  @ApiProperty() total: number;
  @ApiProperty() page: number;
  @ApiProperty() pageSize: number;
  @ApiProperty() totalPages: number;
  @ApiProperty({ type: InventoryAdjustmentStatsDto })
  stats: InventoryAdjustmentStatsDto;
}
