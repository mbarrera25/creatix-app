import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  InventoryMovementLineInputDto,
  InventoryMovementSummaryDto,
} from './inventory-movement.dto';
import { InventoryMovementStatus } from './inventory-movement.entity';

function normalizeText(value: unknown): unknown {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value;
}

function normalizeOptionalText(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim().replace(/\s+/g, ' ');
  return trimmed.length ? trimmed : null;
}

export class InventoryOpeningListQueryDto {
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

  @ApiPropertyOptional({ enum: InventoryMovementStatus })
  @IsOptional()
  @IsEnum(InventoryMovementStatus)
  status?: InventoryMovementStatus;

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

export class CreateInventoryOpeningDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4', { message: 'El almacén debe ser un UUID válido.' })
  warehouseId: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID('4', { message: 'La ubicación debe ser un UUID válido.' })
  locationId?: string | null;

  @ApiPropertyOptional({ maxLength: 60, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  @Transform(({ value }) => normalizeOptionalText(value))
  reference?: string | null;

  @ApiPropertyOptional({ maxLength: 255 })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  @Transform(({ value }) => normalizeOptionalText(value))
  reason?: string | null;

  @ApiPropertyOptional({
    default: false,
    description:
      'Si es true, confirma la apertura en la misma transacción de forma idempotente.',
  })
  @IsOptional()
  @IsBoolean()
  confirmNow?: boolean = false;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Transform(({ value }) => normalizeOptionalText(value))
  idempotencyKey?: string | null;

  @ApiProperty({ type: [InventoryMovementLineInputDto] })
  @IsArray()
  @ArrayMinSize(1, { message: 'Debe incluir al menos una línea de apertura.' })
  @ValidateNested({ each: true })
  @Type(() => InventoryMovementLineInputDto)
  lines: InventoryMovementLineInputDto[];
}

export class InventoryOpeningStatsDto {
  @ApiProperty() total: number;
  @ApiProperty() confirmed: number;
  @ApiProperty() drafts: number;
  @ApiProperty() openedIdentities: number;
}

export class InventoryOpeningPageDto {
  @ApiProperty({ type: [InventoryMovementSummaryDto] })
  items: InventoryMovementSummaryDto[];
  @ApiProperty() total: number;
  @ApiProperty() page: number;
  @ApiProperty() pageSize: number;
  @ApiProperty() totalPages: number;
  @ApiProperty({ type: InventoryOpeningStatsDto })
  stats: InventoryOpeningStatsDto;
}
