import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsOptional, IsString, IsUUID, MaxLength, ValidateIf } from 'class-validator';
import { CatalogRecordDto, normalizeCatalogText } from './catalog-record.dto';
import { ProductAttributeType } from './product-attribute.entity';

export class CreateProductAttributeDto extends CatalogRecordDto {
  @ApiProperty({ enum: ProductAttributeType })
  @IsEnum(ProductAttributeType)
  type: ProductAttributeType;

  @ApiPropertyOptional({ type: String, maxLength: 30, nullable: true, deprecated: true, description: 'Alias estándar compatible con clientes anteriores.' })
  @Transform(({ value }) => typeof value === 'string' ? normalizeCatalogText(value) || null : value)
  @IsOptional()
  @IsString()
  @MaxLength(30)
  unit?: string | null;

  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID('4')
  unitOfMeasureId?: string | null;

  @ApiPropertyOptional({ default: false })
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  generatesVariants?: boolean;
}

export class UpdateProductAttributeDto extends PartialType(CreateProductAttributeDto, { skipNullProperties: false }) {}
