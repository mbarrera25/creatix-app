import { ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, Min, ValidateIf } from 'class-validator';
import { CatalogRecordDto, normalizeCatalogText } from './catalog-record.dto';

const categoryIcons = ['folder', 'layers', 'box', 'tag'] as const;

export class CreateProductCategoryDto extends CatalogRecordDto {
  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID('4')
  parentId?: string | null;

  @ApiPropertyOptional({ enum: categoryIcons, nullable: true })
  @Transform(({ value }) => typeof value === 'string' ? normalizeCatalogText(value) || null : value)
  @IsOptional()
  @IsString()
  @IsIn(categoryIcons)
  icon?: string | null;

  @ApiPropertyOptional({ type: 'integer', minimum: 0, maximum: 999, default: 0 })
  @ValidateIf((_, value) => value !== undefined)
  @IsInt()
  @Min(0)
  @Max(999)
  sortOrder?: number;
}

export class UpdateProductCategoryDto extends PartialType(CreateProductCategoryDto, { skipNullProperties: false }) {}
