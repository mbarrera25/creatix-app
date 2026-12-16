import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';

function normalizeText(value: unknown): unknown {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value;
}

function normalizeCode(value: unknown): unknown {
  return typeof value === 'string'
    ? value.trim().replace(/\s+/g, ' ').toUpperCase()
    : value;
}

function normalizeOptionalText(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim().replace(/\s+/g, ' ');
  return trimmed.length ? trimmed : null;
}

export class WarehouseLocationListQueryDto {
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

  @ApiPropertyOptional({ description: 'Búsqueda por código, nombre o almacén' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Transform(({ value }) => normalizeText(value))
  search?: string;

  @ApiPropertyOptional({ enum: ['active', 'inactive'] })
  @IsOptional()
  @IsIn(['active', 'inactive'])
  status?: 'active' | 'inactive';

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  warehouseId?: string;

  @ApiPropertyOptional({
    enum: ['code', '-code', 'name', '-name'],
    default: 'code',
  })
  @IsOptional()
  @IsIn(['code', '-code', 'name', '-name'])
  sort?: 'code' | '-code' | 'name' | '-name' = 'code';
}

export class CreateWarehouseLocationDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4', { message: 'El almacén debe ser un UUID válido.' })
  warehouseId: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID('4', { message: 'La ubicación padre debe ser un UUID válido.' })
  parentId?: string | null;

  @ApiProperty({ example: 'EST-A', maxLength: 30 })
  @IsString()
  @IsNotEmpty({ message: 'El código es obligatorio.' })
  @MaxLength(30, { message: 'El código no puede superar 30 caracteres.' })
  @Transform(({ value }) => normalizeCode(value))
  code: string;

  @ApiProperty({ example: 'Estante A', maxLength: 100 })
  @IsString()
  @IsNotEmpty({ message: 'El nombre es obligatorio.' })
  @MaxLength(100, { message: 'El nombre no puede superar 100 caracteres.' })
  @Transform(({ value }) => normalizeText(value))
  name: string;

  @ApiPropertyOptional({ maxLength: 255, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255, {
    message: 'La descripción no puede superar 255 caracteres.',
  })
  @Transform(({ value }) => normalizeOptionalText(value))
  description?: string | null;
}

export class UpdateWarehouseLocationDto {
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID('4', { message: 'La ubicación padre debe ser un UUID válido.' })
  parentId?: string | null;

  @ApiPropertyOptional({ example: 'EST-A', maxLength: 30 })
  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'El código es obligatorio.' })
  @MaxLength(30, { message: 'El código no puede superar 30 caracteres.' })
  @Transform(({ value }) => normalizeCode(value))
  code?: string;

  @ApiPropertyOptional({ example: 'Estante A', maxLength: 100 })
  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'El nombre es obligatorio.' })
  @MaxLength(100, { message: 'El nombre no puede superar 100 caracteres.' })
  @Transform(({ value }) => normalizeText(value))
  name?: string;

  @ApiPropertyOptional({ maxLength: 255, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255, {
    message: 'La descripción no puede superar 255 caracteres.',
  })
  @Transform(({ value }) => normalizeOptionalText(value))
  description?: string | null;
}

export class WarehouseLocationStatusDto {
  @ApiProperty()
  @IsBoolean()
  isActive: boolean;
}

export class WarehouseLocationResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  tenantId: string;

  @ApiProperty({ format: 'uuid' })
  warehouseId: string;

  @ApiProperty()
  warehouseCode: string;

  @ApiProperty()
  warehouseName: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  parentId: string | null;

  @ApiPropertyOptional({ nullable: true })
  parentCode: string | null;

  @ApiPropertyOptional({ nullable: true })
  parentName: string | null;

  @ApiProperty()
  code: string;

  @ApiProperty()
  name: string;

  @ApiPropertyOptional({ nullable: true })
  description: string | null;

  @ApiProperty()
  isDefault: boolean;

  @ApiProperty()
  isActive: boolean;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class WarehouseLocationStatsDto {
  @ApiProperty()
  total: number;

  @ApiProperty()
  active: number;

  @ApiProperty()
  inactive: number;

  @ApiProperty()
  defaults: number;
}

export class WarehouseLocationPageDto {
  @ApiProperty({ type: [WarehouseLocationResponseDto] })
  items: WarehouseLocationResponseDto[];

  @ApiProperty()
  total: number;

  @ApiProperty()
  page: number;

  @ApiProperty()
  pageSize: number;

  @ApiProperty()
  totalPages: number;

  @ApiProperty({ type: WarehouseLocationStatsDto })
  stats: WarehouseLocationStatsDto;
}
