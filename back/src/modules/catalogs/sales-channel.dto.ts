import { ApiProperty, OmitType, PartialType } from '@nestjs/swagger';
import { CatalogRecordStatsDto } from './catalog-page.dto';
import { StandardCatalogRecordDto } from './catalog-record.dto';

export class CreateSalesChannelDto extends StandardCatalogRecordDto {}

export class UpdateSalesChannelDto extends PartialType(CreateSalesChannelDto, {
  skipNullProperties: false,
}) {}

export class SalesChannelResponseDto extends OmitType(CreateSalesChannelDto, [
  'description',
  'isActive',
] as const) {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) tenantId: string;
  @ApiProperty({ type: String, maxLength: 255, nullable: true }) description:
    string | null;
  @ApiProperty() isActive: boolean;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt: Date;
}

export class SalesChannelPageDto {
  @ApiProperty({ type: [SalesChannelResponseDto] })
  items: SalesChannelResponseDto[];
  @ApiProperty() total: number;
  @ApiProperty() page: number;
  @ApiProperty() pageSize: number;
  @ApiProperty() totalPages: number;
  @ApiProperty({ type: CatalogRecordStatsDto })
  stats: CatalogRecordStatsDto;
}
