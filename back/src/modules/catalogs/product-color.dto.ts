import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsEnum, IsOptional, IsString, Matches, MaxLength, ValidateIf } from 'class-validator';
import { CatalogStatusPageDto } from './catalog-page.dto';
import { CatalogRecordDto, normalizeCatalogText } from './catalog-record.dto';
import { ProductColorType } from './product-color.entity';

export class CreateProductColorDto extends CatalogRecordDto {
  @ApiProperty({ enum: ProductColorType })
  @IsEnum(ProductColorType)
  type: ProductColorType;

  @ApiPropertyOptional({ type: [String], example: ['#FFFFFF', '#DC2626'], maxItems: 6 })
  @Transform(({ value }) => Array.isArray(value)
    ? value.map((tone: unknown) => typeof tone === 'string' ? tone.trim().toUpperCase() : tone)
    : value)
  @ValidateIf((_, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(6)
  @Matches(/^#[0-9A-F]{6}$/, { each: true, message: 'Usa códigos HEX con formato #RRGGBB.' })
  tones?: string[];

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 100, example: 'Floral tropical' })
  @Transform(({ value }) => typeof value === 'string' ? normalizeCatalogText(value) || null : value)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  patternName?: string | null;
}

export class UpdateProductColorDto extends PartialType(CreateProductColorDto, { skipNullProperties: false }) {}

export class ProductColorListDto extends CatalogStatusPageDto {
  @ApiPropertyOptional({ enum: ProductColorType })
  @IsOptional()
  @IsEnum(ProductColorType)
  type?: ProductColorType;
}

export class ActiveProductColorListDto extends OmitType(ProductColorListDto, ['status'] as const) {}

export class ProductColorResponseDto extends OmitType(CreateProductColorDto, ['tones', 'patternName', 'description', 'isActive'] as const) {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  tenantId: string;

  @ApiProperty({ type: [String], example: ['#FFFFFF', '#DC2626'], maxItems: 6 })
  tones: string[];

  @ApiProperty({ type: String, nullable: true })
  patternName: string | null;

  @ApiProperty({ type: String, nullable: true })
  description: string | null;

  @ApiProperty()
  isActive: boolean;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt: Date;
}

export class ProductColorStatsDto {
  @ApiProperty()
  total: number;

  @ApiProperty()
  active: number;

  @ApiProperty()
  multicolorAndPattern: number;
}

export class ProductColorPageDto {
  @ApiProperty({ type: [ProductColorResponseDto] })
  items: ProductColorResponseDto[];

  @ApiProperty()
  total: number;

  @ApiProperty()
  page: number;

  @ApiProperty()
  pageSize: number;

  @ApiProperty()
  totalPages: number;

  @ApiProperty({ type: ProductColorStatsDto })
  stats: ProductColorStatsDto;
}
