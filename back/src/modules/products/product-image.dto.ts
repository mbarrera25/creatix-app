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
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { CatalogPageDto } from '../catalogs/catalog-page.dto';
import { normalizeCatalogText } from '../catalogs/catalog-record.dto';

export class ProductImageFieldsDto {
  @ApiProperty({ maxLength: 100 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizeCatalogText(value) : value,
  )
  @IsString()
  @IsNotEmpty()
  @Matches(/^[^\p{Cc}]+$/u)
  @MaxLength(100)
  name: string;

  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID('4')
  variantId?: string | null;

  @ApiProperty()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  isPrimary: boolean;

  @ApiProperty({ minimum: 1, maximum: 9999 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && /^\d{1,4}$/.test(value)
      ? Number(value)
      : value,
  )
  @IsInt()
  @Min(1)
  @Max(9999)
  displayOrder: number;
}

export class ProductImageUploadDto extends ProductImageFieldsDto {
  @ApiProperty({ type: 'string', format: 'binary' })
  file: unknown;
}

export class ProductImageQueryDto extends CatalogPageDto {
  @ApiPropertyOptional({ enum: [5, 10, 20, 50], default: 10 })
  @Type(() => Number)
  @IsIn([5, 10, 20, 50])
  override pageSize = 10;

  @ApiPropertyOptional({ enum: ['product', 'variant'] })
  @IsOptional()
  @IsIn(['product', 'variant'])
  scope?: 'product' | 'variant';

  @ApiPropertyOptional({ enum: ['primary', 'secondary'] })
  @IsOptional()
  @IsIn(['primary', 'secondary'])
  kind?: 'primary' | 'secondary';

  @ApiPropertyOptional({ enum: ['order', '-order'], default: 'order' })
  @IsOptional()
  @IsIn(['order', '-order'])
  sort?: 'order' | '-order';
}

export class ProductImageCoverDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  variantId?: string;
}
