import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { CatalogStatusPageDto } from '../catalogs/catalog-page.dto';
import {
  CatalogRecordDto,
  normalizeCatalogText,
} from '../catalogs/catalog-record.dto';
import {
  InventoryControl,
  ProductType,
  SupplyPreference,
} from './product.entity';

export class ProductListDto extends CatalogStatusPageDto {
  @ApiPropertyOptional({ enum: [5, 10, 20, 50], default: 10 })
  @Type(() => Number)
  @IsIn([5, 10, 20, 50])
  override pageSize = 10;

  @ApiPropertyOptional({ enum: ProductType })
  @IsOptional()
  @IsEnum(ProductType)
  type?: ProductType;

  @ApiPropertyOptional({ enum: ['name', '-name'] })
  @IsOptional()
  @IsIn(['name', '-name'])
  sort?: 'name' | '-name';
}

export class CreateProductDto extends CatalogRecordDto {
  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID('4')
  categoryId?: string | null;

  @ApiPropertyOptional({ type: String, maxLength: 100, nullable: true })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizeCatalogText(value) || null : value,
  )
  @IsOptional()
  @IsString()
  @MaxLength(100)
  material?: string | null;

  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  baseUnitId: string;

  @ApiProperty({ enum: ProductType })
  @IsEnum(ProductType)
  type: ProductType;

  @ApiProperty({ enum: InventoryControl })
  @IsEnum(InventoryControl)
  inventoryControl: InventoryControl;

  @ApiProperty({ enum: SupplyPreference })
  @IsEnum(SupplyPreference)
  supplyPreference: SupplyPreference;

  @ApiPropertyOptional({ default: true })
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  sellable?: boolean;

  @ApiPropertyOptional({ default: false })
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  purchasable?: boolean;

  @ApiPropertyOptional({ default: false })
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  customizable?: boolean;

  @ApiPropertyOptional({ default: false })
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  manufacturable?: boolean;
}

export class UpdateProductDto extends PartialType(CreateProductDto, {
  skipNullProperties: false,
}) {}
