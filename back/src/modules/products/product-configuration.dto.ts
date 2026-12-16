import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { CatalogStatusPageDto } from '../catalogs/catalog-page.dto';
import {
  AttributePurpose,
  EquivalenceKind,
  UnitUse,
} from './product-configuration.entity';

export enum ConfigurationSection {
  ATTRIBUTES = 'attributes',
  CUSTOMIZATIONS = 'customizations',
  DIMENSIONS = 'dimensions',
  UNITS = 'units',
}

export class ConfigurationQueryDto extends CatalogStatusPageDto {
  @ApiPropertyOptional({ enum: [5, 10, 20, 50], default: 10 })
  @Type(() => Number)
  @IsIn([5, 10, 20, 50])
  override pageSize = 10;

  @ApiPropertyOptional({ enum: ['name', '-name'] })
  @IsOptional()
  @IsIn(['name', '-name'])
  sort?: 'name' | '-name';
}

export class AttributeAssignmentFieldsDto {
  @ApiProperty({ enum: AttributePurpose })
  @IsEnum(AttributePurpose)
  purpose: AttributePurpose;

  @ApiPropertyOptional({ type: [String], maxItems: 100 })
  @ValidateIf((_, value) => value !== undefined)
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(100)
  @IsUUID('4', { each: true })
  valueIds?: string[];

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  freeValue?: string | null;
}

export class CreateAttributeAssignmentDto extends AttributeAssignmentFieldsDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  attributeId: string;
}

export class CustomizationFieldsDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  locationId: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  techniqueId: string;
}

export const exactDecimalPattern = /^\d{1,18}(?:\.\d{1,12})?$/;

export class CustomizationDimensionsDto {
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @Matches(exactDecimalPattern)
  minWidth?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @Matches(exactDecimalPattern)
  maxWidth?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @Matches(exactDecimalPattern)
  minHeight?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @Matches(exactDecimalPattern)
  maxHeight?: string | null;

  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID('4')
  dimensionUnitId?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  dimensionNotes?: string | null;
}

export class UnitEquivalenceFieldsDto {
  @ApiProperty({ enum: EquivalenceKind })
  @IsEnum(EquivalenceKind)
  kind: EquivalenceKind;

  @ApiPropertyOptional({ type: String, example: '0.125' })
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @Matches(exactDecimalPattern)
  factor?: string;

  @ApiProperty({ type: Boolean })
  @IsBoolean()
  allowsFractional: boolean;
}

export class CreateUnitEquivalenceDto extends UnitEquivalenceFieldsDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  unitId: string;

  @ApiProperty({ enum: UnitUse })
  @IsEnum(UnitUse)
  use: UnitUse;
}

export class PreviewUnitQuantityDto {
  @ApiProperty({ type: String, example: '2.5' })
  @IsString()
  @Matches(exactDecimalPattern)
  quantity: string;
}
