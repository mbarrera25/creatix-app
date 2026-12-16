import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export const skuGenerationLimit = 200;
const identifierFormat = /^[A-Z0-9][A-Z0-9._-]*$/;
const optionalIdentifierFormat = /^(?:[A-Z0-9][A-Z0-9._-]*)?$/;

export function normalizeSku(value: string) {
  return value
    .trim()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
    .replace(/\s+/gu, '-');
}

const skuValue = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? normalizeSku(value) : value;
const barcodeValue = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

export class ProductIdentifierFieldsDto {
  @ApiPropertyOptional({ type: String, maxLength: 64, nullable: true })
  @Transform(skuValue)
  @IsOptional()
  @IsString()
  @MaxLength(64)
  @Matches(optionalIdentifierFormat, {
    message: 'Usa letras, números, guion, punto o guion bajo en el SKU.',
  })
  sku?: string | null;

  @ApiPropertyOptional({ type: String, maxLength: 64, nullable: true })
  @Transform(barcodeValue)
  @IsOptional()
  @IsString()
  @MaxLength(64)
  @Matches(optionalIdentifierFormat, {
    message:
      'Usa letras, números, guion, punto o guion bajo en el código de barras.',
  })
  barcode?: string | null;
}

export class ProductSkuPatternDto {
  @ApiPropertyOptional({
    type: String,
    maxLength: 31,
    description: 'Vacío usa el código del producto.',
  })
  @Transform(skuValue)
  @IsOptional()
  @IsString()
  @MaxLength(31)
  @Matches(optionalIdentifierFormat, {
    message: 'El prefijo debe comenzar con una letra o un número.',
  })
  prefix?: string;

  @ApiProperty({ enum: ['VALUES', 'ID'] })
  @IsIn(['VALUES', 'ID'])
  format: 'VALUES' | 'ID';
}

class SelectedSkuDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  variantId: string;

  @ApiProperty({ type: String, maxLength: 64 })
  @Transform(skuValue)
  @IsString()
  @MaxLength(64)
  @Matches(identifierFormat)
  sku: string;
}

export class ApplyProductSkuDto extends ProductSkuPatternDto {
  @ApiProperty({ type: [SelectedSkuDto], maxItems: skuGenerationLimit })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(skuGenerationLimit)
  @ArrayUnique((entry: SelectedSkuDto | null) =>
    typeof entry?.variantId === 'string'
      ? entry.variantId.toLowerCase()
      : entry,
  )
  @ValidateNested({ each: true })
  @Type(() => SelectedSkuDto)
  selections: SelectedSkuDto[];
}
