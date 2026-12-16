import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { CatalogPageDto } from './catalog-page.dto';
import { CatalogRecordDto } from './catalog-record.dto';

const maxInteger = 2_147_483_647;

export class CreateProductAttributeValueDto extends CatalogRecordDto {
  @ApiProperty({ minimum: 1, maximum: maxInteger })
  @IsInt()
  @Min(1)
  @Max(maxInteger)
  displayOrder: number;
}

export class UpdateProductAttributeValueDto extends PartialType(CreateProductAttributeValueDto, { skipNullProperties: false }) {}

export class ValueAttributeListDto extends CatalogPageDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Abre la página que contiene el atributo seleccionado' })
  @IsOptional()
  @IsUUID('4')
  selectedId?: string;
}

export class ReorderProductAttributeValueDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  valueId: string;

  @ApiProperty({ enum: ['up', 'down'] })
  @IsIn(['up', 'down'])
  direction: 'up' | 'down';
}
