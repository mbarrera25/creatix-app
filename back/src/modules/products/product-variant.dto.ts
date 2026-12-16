import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsUUID,
  ValidateNested,
} from 'class-validator';

export const variantAxisLimit = 24;
export const generationLimit = 200;

export class VariantCombinationDto {
  @ApiProperty({ type: [String], maxItems: variantAxisLimit })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(variantAxisLimit)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  selectionIds: string[];
}

export class VariantBatchDto {
  @ApiProperty({ type: [VariantCombinationDto], maxItems: generationLimit })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(generationLimit)
  @ValidateNested({ each: true })
  @Type(() => VariantCombinationDto)
  combinations: VariantCombinationDto[];
}
