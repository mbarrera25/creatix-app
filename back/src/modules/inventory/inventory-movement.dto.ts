import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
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
  ValidateNested,
} from 'class-validator';
import {
  InventoryAdjustmentMode,
  InventoryMovementDirection,
  InventoryMovementPrecision,
  InventoryMovementSource,
  InventoryMovementStatus,
  InventoryMovementType,
  MANUAL_MOVEMENT_TYPES,
} from './inventory-movement.entity';
import { InventoryControl } from '../products/product.entity';

const POSITIVE_DECIMAL_PATTERN = /^\d{1,18}(?:\.\d{1,12})?$/;

function normalizeText(value: unknown): unknown {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value;
}

function normalizeOptionalText(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim().replace(/\s+/g, ' ');
  return trimmed.length ? trimmed : null;
}

export class InventoryMovementListQueryDto {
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
    description: 'Búsqueda por número, referencia, motivo, almacén o SKU',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Transform(({ value }) => normalizeText(value))
  search?: string;

  @ApiPropertyOptional({ enum: InventoryMovementStatus })
  @IsOptional()
  @IsEnum(InventoryMovementStatus)
  status?: InventoryMovementStatus;

  @ApiPropertyOptional({ enum: InventoryMovementType })
  @IsOptional()
  @IsEnum(InventoryMovementType)
  type?: InventoryMovementType;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  warehouseId?: string;

  @ApiPropertyOptional({
    enum: ['-createdAt', 'createdAt', 'number', '-number'],
    default: '-createdAt',
  })
  @IsOptional()
  @IsIn(['-createdAt', 'createdAt', 'number', '-number'])
  sort?: '-createdAt' | 'createdAt' | 'number' | '-number' = '-createdAt';
}

export class InventoryMovementLineInputDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4', { message: 'La variante debe ser un UUID válido.' })
  variantId: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Opcional; por defecto toma la ubicación de cabecera.',
  })
  @IsOptional()
  @IsUUID('4', { message: 'La ubicación de línea debe ser un UUID válido.' })
  locationId?: string | null;

  @ApiProperty({ example: '10.5', description: 'Cantidad decimal exacta > 0' })
  @IsString()
  @Matches(POSITIVE_DECIMAL_PATTERN, {
    message:
      'La cantidad debe ser un decimal positivo válido (hasta 18 enteros y 12 decimales).',
  })
  quantity: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Unidad de medida; si se omite usa la unidad base del producto.',
  })
  @IsOptional()
  @IsUUID('4', { message: 'La unidad debe ser un UUID válido.' })
  unitId?: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID('4', { message: 'La equivalencia debe ser un UUID válido.' })
  unitEquivalenceId?: string | null;

  @ApiPropertyOptional({ maxLength: 255, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  @Transform(({ value }) => normalizeOptionalText(value))
  notes?: string | null;
}

export class CreateInventoryMovementDto {
  @ApiProperty({ enum: MANUAL_MOVEMENT_TYPES })
  @IsIn(MANUAL_MOVEMENT_TYPES, {
    message: 'El tipo manual debe ser ENTRY (entrada) o EXIT (salida).',
  })
  type: (typeof MANUAL_MOVEMENT_TYPES)[number];

  @ApiProperty({ format: 'uuid' })
  @IsUUID('4', { message: 'El almacén debe ser un UUID válido.' })
  warehouseId: string;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description: 'Si se omite, se resuelve la ubicación lógica GENERAL.',
  })
  @IsOptional()
  @IsUUID('4', { message: 'La ubicación debe ser un UUID válido.' })
  locationId?: string | null;

  @ApiPropertyOptional({ maxLength: 60, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(60, { message: 'La referencia no puede superar 60 caracteres.' })
  @Transform(({ value }) => normalizeOptionalText(value))
  reference?: string | null;

  @ApiProperty({ maxLength: 255 })
  @IsString()
  @IsNotEmpty({ message: 'El motivo es obligatorio.' })
  @MaxLength(255, { message: 'El motivo no puede superar 255 caracteres.' })
  @Transform(({ value }) => normalizeText(value))
  reason: string;

  @ApiProperty({ type: [InventoryMovementLineInputDto] })
  @IsArray()
  @ArrayMinSize(1, { message: 'Debe incluir al menos una línea.' })
  @ValidateNested({ each: true })
  @Type(() => InventoryMovementLineInputDto)
  lines: InventoryMovementLineInputDto[];
}

export class UpdateInventoryMovementDto {
  @ApiPropertyOptional({ enum: MANUAL_MOVEMENT_TYPES })
  @IsOptional()
  @IsIn(MANUAL_MOVEMENT_TYPES, {
    message: 'El tipo manual debe ser ENTRY (entrada) o EXIT (salida).',
  })
  type?: (typeof MANUAL_MOVEMENT_TYPES)[number];

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4', { message: 'El almacén debe ser un UUID válido.' })
  warehouseId?: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID('4', { message: 'La ubicación debe ser un UUID válido.' })
  locationId?: string | null;

  @ApiPropertyOptional({ maxLength: 60, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(60, { message: 'La referencia no puede superar 60 caracteres.' })
  @Transform(({ value }) => normalizeOptionalText(value))
  reference?: string | null;

  @ApiPropertyOptional({ maxLength: 255 })
  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'El motivo es obligatorio.' })
  @MaxLength(255, { message: 'El motivo no puede superar 255 caracteres.' })
  @Transform(({ value }) => normalizeText(value))
  reason?: string;

  @ApiPropertyOptional({ type: [InventoryMovementLineInputDto] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1, { message: 'Debe incluir al menos una línea.' })
  @ValidateNested({ each: true })
  @Type(() => InventoryMovementLineInputDto)
  lines?: InventoryMovementLineInputDto[];
}

export class ConfirmInventoryMovementDto {
  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @Transform(({ value }) => normalizeOptionalText(value))
  idempotencyKey?: string | null;
}

export class ReverseInventoryMovementDto {
  @ApiProperty({ maxLength: 255 })
  @IsString()
  @IsNotEmpty({ message: 'El motivo de reversión es obligatorio.' })
  @MaxLength(255, { message: 'El motivo no puede superar 255 caracteres.' })
  @Transform(({ value }) => normalizeText(value))
  reason: string;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @Transform(({ value }) => normalizeOptionalText(value))
  idempotencyKey?: string | null;
}

export class InventoryMovementLineResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() lineNumber: number;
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
  @ApiProperty({ format: 'uuid' }) unitId: string;
  @ApiProperty() unitCode: string;
  @ApiProperty() unitSymbol: string;
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  unitEquivalenceId: string | null;
  @ApiProperty() factor: string;
  @ApiProperty() baseQuantity: string;
  @ApiProperty({ format: 'uuid' }) baseUnitId: string;
  @ApiProperty() baseUnitCode: string;
  @ApiProperty() baseUnitSymbol: string;
  @ApiProperty() reservedDelta: string;
  @ApiProperty() transitDelta: string;
  @ApiPropertyOptional({ nullable: true }) physicalBefore: string | null;
  @ApiPropertyOptional({ nullable: true }) physicalAfter: string | null;
  @ApiPropertyOptional({ nullable: true }) notes: string | null;
}

export class InventoryMovementSummaryDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) tenantId: string;
  @ApiProperty() number: string;
  @ApiProperty({ enum: InventoryMovementType }) type: InventoryMovementType;
  @ApiProperty({ enum: InventoryMovementStatus })
  status: InventoryMovementStatus;
  @ApiProperty({ enum: InventoryMovementSource })
  sourceType: InventoryMovementSource;
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  sourceId: string | null;
  @ApiProperty({ format: 'uuid' }) warehouseId: string;
  @ApiProperty() warehouseCode: string;
  @ApiProperty() warehouseName: string;
  @ApiProperty({ format: 'uuid' }) locationId: string;
  @ApiProperty() locationCode: string;
  @ApiProperty() locationName: string;
  @ApiPropertyOptional({ nullable: true }) reference: string | null;
  @ApiProperty() reason: string;
  @ApiProperty({ enum: InventoryMovementPrecision })
  precision: InventoryMovementPrecision;
  @ApiPropertyOptional({ enum: InventoryAdjustmentMode, nullable: true })
  adjustmentMode: InventoryAdjustmentMode | null;
  @ApiPropertyOptional({ nullable: true }) consumptionOrigin: string | null;
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  reversalOfId: string | null;
  @ApiPropertyOptional({ nullable: true }) reversalOfNumber: string | null;
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  reversedById: string | null;
  @ApiPropertyOptional({ nullable: true }) reversedByNumber: string | null;
  @ApiProperty() lineCount: number;
  @ApiProperty() totalBaseQuantity: string;
  @ApiPropertyOptional({ nullable: true }) firstVariantSummary: string | null;
  @ApiProperty({ format: 'uuid' }) createdById: string;
  @ApiProperty() createdByName: string;
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  confirmedById: string | null;
  @ApiPropertyOptional({ nullable: true }) confirmedByName: string | null;
  @ApiPropertyOptional({ nullable: true }) confirmedAt: Date | null;
  @ApiProperty() createdAt: Date;
  @ApiProperty() updatedAt: Date;
}

export class InventoryMovementDetailDto extends InventoryMovementSummaryDto {
  @ApiProperty({ type: [InventoryMovementLineResponseDto] })
  lines: InventoryMovementLineResponseDto[];
}

export class InventoryMovementStatsDto {
  @ApiProperty() total: number;
  @ApiProperty() confirmed: number;
  @ApiProperty() drafts: number;
  @ApiProperty() reversals: number;
}

export class InventoryMovementPageDto {
  @ApiProperty({ type: [InventoryMovementSummaryDto] })
  items: InventoryMovementSummaryDto[];
  @ApiProperty() total: number;
  @ApiProperty() page: number;
  @ApiProperty() pageSize: number;
  @ApiProperty() totalPages: number;
  @ApiProperty({ type: InventoryMovementStatsDto })
  stats: InventoryMovementStatsDto;
}

export class InventoryVariantEquivalenceOptionDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) unitId: string;
  @ApiProperty() unitCode: string;
  @ApiProperty() unitSymbol: string;
  @ApiProperty() unitName: string;
  @ApiProperty() factor: string;
  @ApiProperty() allowsFractional: boolean;
  @ApiProperty() use: string;
}

export class InventoryVariantOptionDto {
  @ApiProperty({ format: 'uuid' }) variantId: string;
  @ApiProperty({ format: 'uuid' }) productId: string;
  @ApiProperty() productCode: string;
  @ApiProperty() productName: string;
  @ApiProperty() variantLabel: string;
  @ApiPropertyOptional({ nullable: true }) sku: string | null;
  @ApiProperty({ enum: InventoryControl }) inventoryControl: InventoryControl;
  @ApiProperty({ format: 'uuid' }) baseUnitId: string;
  @ApiProperty() baseUnitCode: string;
  @ApiProperty() baseUnitSymbol: string;
  @ApiProperty() baseUnitName: string;
  @ApiProperty({ type: [InventoryVariantEquivalenceOptionDto] })
  equivalences: InventoryVariantEquivalenceOptionDto[];
}
