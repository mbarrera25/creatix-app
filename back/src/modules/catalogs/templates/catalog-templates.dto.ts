import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  Min,
} from 'class-validator';
import { CatalogPageDto } from '../catalog-page.dto';
import { ApplicationStatus, CatalogType } from './catalog-template.entity';

export class TemplateSelectionDto {
  @ApiProperty({ enum: CatalogType, isArray: true })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsEnum(CatalogType, { each: true })
  catalogs: CatalogType[];

  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  version: number;
}

export class TemplateHistoryDto extends CatalogPageDto {
  @ApiPropertyOptional({ enum: [5, 10, 20, 50], default: 10 })
  @Type(() => Number)
  @IsIn([5, 10, 20, 50])
  override pageSize = 10;

  @ApiPropertyOptional({ enum: ApplicationStatus })
  @IsOptional()
  @IsEnum(ApplicationStatus)
  status?: ApplicationStatus;

  @ApiPropertyOptional({
    description: 'Fecha de Caracas (YYYY-MM-DD) o instante ISO 8601',
  })
  @IsOptional()
  @IsDateString({ strict: true })
  from?: string;

  @ApiPropertyOptional({
    description: 'Fecha de Caracas inclusiva o instante ISO 8601',
  })
  @IsOptional()
  @IsDateString({ strict: true })
  to?: string;
}
