import { ApiProperty, OmitType, PartialType } from '@nestjs/swagger';
import { CatalogRecordStatsDto } from './catalog-page.dto';
import { StandardCatalogRecordDto } from './catalog-record.dto';

export class CreateCustomizationLocationDto extends StandardCatalogRecordDto {}

export class UpdateCustomizationLocationDto extends PartialType(
  CreateCustomizationLocationDto,
  { skipNullProperties: false },
) {}

export class CustomizationLocationResponseDto extends OmitType(
  CreateCustomizationLocationDto,
  ['description', 'isActive'] as const,
) {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) tenantId: string;
  @ApiProperty({ type: String, maxLength: 255, nullable: true }) description:
    string | null;
  @ApiProperty() isActive: boolean;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt: Date;
}

export class CustomizationLocationPageDto {
  @ApiProperty({ type: [CustomizationLocationResponseDto] })
  items: CustomizationLocationResponseDto[];
  @ApiProperty() total: number;
  @ApiProperty() page: number;
  @ApiProperty() pageSize: number;
  @ApiProperty() totalPages: number;
  @ApiProperty({ type: CatalogRecordStatsDto })
  stats: CatalogRecordStatsDto;
}
