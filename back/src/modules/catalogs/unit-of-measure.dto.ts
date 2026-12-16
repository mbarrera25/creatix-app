import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsEnum, IsIn, IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { CatalogStatusPageDto } from './catalog-page.dto';
import { CatalogRecordDto, normalizeCatalogText } from './catalog-record.dto';
import { UnitDimension, UnitOrigin } from './unit-of-measure.entity';

export const positiveFactorPattern = /^(?=.*[1-9])\d{1,18}(?:\.\d{1,12})?$/;

export class UnitOfMeasureFieldsDto extends CatalogRecordDto {
  @ApiProperty({ maxLength: 15 })
  @Transform(({ value }) => typeof value === 'string' ? normalizeCatalogText(value) : value)
  @IsString()
  @IsNotEmpty()
  @MaxLength(15)
  symbol: string;

  @ApiProperty({ enum: UnitDimension })
  @IsEnum(UnitDimension)
  dimension: UnitDimension;

  @ApiProperty({ type: String, example: '0.0001', description: 'Factor positivo con hasta 18 enteros y 12 decimales.' })
  @IsString()
  @Matches(positiveFactorPattern, { message: 'El factor debe ser positivo y tener hasta 18 enteros y 12 decimales.' })
  conversionFactor: string;
}

export class UpdateUnitOfMeasureDto extends PartialType(UnitOfMeasureFieldsDto, { skipNullProperties: false }) {}

export class UnitOfMeasureListDto extends CatalogStatusPageDto {
  @ApiPropertyOptional({ type: 'integer', enum: [10, 20, 50], default: 10 })
  @Type(() => Number)
  @IsIn([10, 20, 50])
  override pageSize = 10;

  @ApiPropertyOptional({ enum: UnitDimension })
  @IsOptional()
  @IsEnum(UnitDimension)
  dimension?: UnitDimension;

  @ApiPropertyOptional({ enum: UnitOrigin })
  @IsOptional()
  @IsEnum(UnitOrigin)
  origin?: UnitOrigin;
}

export class ActiveUnitOfMeasureListDto extends OmitType(UnitOfMeasureListDto, ['status'] as const) {}

export class UnitOfMeasureResponseDto extends UnitOfMeasureFieldsDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) tenantId: string | null;
  @ApiProperty({ enum: UnitOrigin }) origin: UnitOrigin;
  @ApiProperty() isBaseUnit: boolean;
  @ApiProperty({ type: String, nullable: true }) declare description: string | null;
  @ApiProperty() declare isActive: boolean;
  @ApiProperty({ format: 'date-time' }) createdAt: Date;
  @ApiProperty({ format: 'date-time' }) updatedAt: Date;
}

class UnitOfMeasureStatsDto {
  @ApiProperty() total: number;
  @ApiProperty() active: number;
  @ApiProperty() inactive: number;
}

export class UnitOfMeasurePageDto {
  @ApiProperty({ type: [UnitOfMeasureResponseDto] }) items: UnitOfMeasureResponseDto[];
  @ApiProperty({ type: [UnitOfMeasureResponseDto] }) bases: UnitOfMeasureResponseDto[];
  @ApiProperty() page: number;
  @ApiProperty() pageSize: number;
  @ApiProperty() totalPages: number;
  @ApiProperty() total: number;
  @ApiProperty({ type: UnitOfMeasureStatsDto }) stats: UnitOfMeasureStatsDto;
}
