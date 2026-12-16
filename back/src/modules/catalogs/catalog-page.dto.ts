import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { normalizeCatalogText } from './catalog-record.dto';

export class CatalogPageDto {
  @ApiPropertyOptional({
    type: 'integer',
    default: 1,
    minimum: 1,
    maximum: 2_147_483_647,
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  page = 1;

  @ApiPropertyOptional({
    type: 'integer',
    default: 10,
    minimum: 1,
    maximum: 100,
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize = 10;

  @ApiPropertyOptional({ maxLength: 100 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizeCatalogText(value) : value,
  )
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}

export class CatalogStatusPageDto extends CatalogPageDto {
  @ApiPropertyOptional({ enum: ['active', 'inactive'] })
  @IsOptional()
  @IsIn(['active', 'inactive'])
  status?: 'active' | 'inactive';
}

export class StandardCatalogListDto extends CatalogStatusPageDto {
  @ApiPropertyOptional({
    type: 'integer',
    enum: [10, 20, 50],
    default: 10,
    minimum: 10,
    maximum: 50,
  })
  @Type(() => Number)
  @IsIn([10, 20, 50])
  override pageSize = 10;
}

export class SortableCatalogListDto extends StandardCatalogListDto {
  @ApiPropertyOptional({ enum: ['name', '-name'], default: 'name' })
  @IsOptional()
  @IsIn(['name', '-name'])
  sort?: 'name' | '-name';
}

export function catalogPage({ page, pageSize }: CatalogPageDto, total: number) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  return { total, page: Math.min(page, totalPages), pageSize, totalPages };
}

export class CatalogRecordStatsDto {
  @ApiProperty() total: number;
  @ApiProperty() active: number;
  @ApiProperty() inactive: number;
}
