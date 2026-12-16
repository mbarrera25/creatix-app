import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';
import {
  DEFAULT_WAREHOUSE_LOCATION_CODE,
  WarehouseType,
} from './warehouse.entity';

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

export class WarehouseListQueryDto {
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

  @ApiPropertyOptional({ description: 'Búsqueda por código o nombre' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Transform(({ value }) => normalizeText(value))
  search?: string;

  @ApiPropertyOptional({ enum: ['active', 'inactive'] })
  @IsOptional()
  @IsIn(['active', 'inactive'])
  status?: 'active' | 'inactive';

  @ApiPropertyOptional({ enum: WarehouseType })
  @IsOptional()
  @IsEnum(WarehouseType)
  type?: WarehouseType;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  branchId?: string;

  @ApiPropertyOptional({
    enum: ['name', '-name', 'code', '-code'],
    default: 'name',
  })
  @IsOptional()
  @IsIn(['name', '-name', 'code', '-code'])
  sort?: 'name' | '-name' | 'code' | '-code' = 'name';
}

export class CreateWarehouseDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4', { message: 'La sucursal debe ser un UUID válido.' })
  branchId: string;

  @ApiProperty({ example: 'ALM-01', maxLength: 30 })
  @IsString()
  @IsNotEmpty({ message: 'El código es obligatorio.' })
  @MaxLength(30, { message: 'El código no puede superar 30 caracteres.' })
  @Transform(({ value }) => normalizeCode(value))
  code: string;

  @ApiProperty({ example: 'Almacén principal', maxLength: 100 })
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

  @ApiPropertyOptional({
    enum: WarehouseType,
    default: WarehouseType.PHYSICAL,
  })
  @IsOptional()
  @IsEnum(WarehouseType, { message: 'El tipo de almacén no es válido.' })
  type?: WarehouseType = WarehouseType.PHYSICAL;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isTransit?: boolean = false;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean = false;
}

export class UpdateWarehouseDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4', { message: 'La sucursal debe ser un UUID válido.' })
  branchId?: string;

  @ApiPropertyOptional({ example: 'ALM-01', maxLength: 30 })
  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'El código es obligatorio.' })
  @MaxLength(30, { message: 'El código no puede superar 30 caracteres.' })
  @Transform(({ value }) => normalizeCode(value))
  code?: string;

  @ApiPropertyOptional({ example: 'Almacén principal', maxLength: 100 })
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

  @ApiPropertyOptional({ enum: WarehouseType })
  @IsOptional()
  @IsEnum(WarehouseType, { message: 'El tipo de almacén no es válido.' })
  type?: WarehouseType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isTransit?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

export class WarehouseStatusDto {
  @ApiProperty()
  @IsBoolean()
  isActive: boolean;
}

export class WarehouseResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  tenantId: string;

  @ApiProperty({ format: 'uuid' })
  branchId: string;

  @ApiProperty()
  branchName: string;

  @ApiProperty()
  code: string;

  @ApiProperty()
  name: string;

  @ApiPropertyOptional({ nullable: true })
  description: string | null;

  @ApiProperty({ enum: WarehouseType })
  type: WarehouseType;

  @ApiProperty()
  isTransit: boolean;

  @ApiProperty()
  countsTowardAvailable: boolean;

  @ApiProperty()
  isDefault: boolean;

  @ApiProperty()
  isActive: boolean;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  defaultLocationId: string | null;

  @ApiProperty({ example: DEFAULT_WAREHOUSE_LOCATION_CODE })
  defaultLocationCode: string;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class WarehouseStatsDto {
  @ApiProperty()
  total: number;

  @ApiProperty()
  active: number;

  @ApiProperty()
  inactive: number;

  @ApiProperty()
  physical: number;

  @ApiProperty()
  virtual: number;
}

export class WarehousePageDto {
  @ApiProperty({ type: [WarehouseResponseDto] })
  items: WarehouseResponseDto[];

  @ApiProperty()
  total: number;

  @ApiProperty()
  page: number;

  @ApiProperty()
  pageSize: number;

  @ApiProperty()
  totalPages: number;

  @ApiProperty({ type: WarehouseStatsDto })
  stats: WarehouseStatsDto;
}
