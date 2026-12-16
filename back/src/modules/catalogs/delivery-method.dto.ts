import { ApiProperty, OmitType, PartialType } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';
import { CatalogRecordStatsDto } from './catalog-page.dto';
import { StandardCatalogRecordDto } from './catalog-record.dto';

export class CreateDeliveryMethodDto extends StandardCatalogRecordDto {
  @ApiProperty()
  @IsBoolean()
  requiresAddress: boolean;

  @ApiProperty()
  @IsBoolean()
  requiresDate: boolean;

  @ApiProperty()
  @IsBoolean()
  allowsAdditionalCost: boolean;

  @ApiProperty()
  @IsBoolean()
  requiresTracking: boolean;
}

export class UpdateDeliveryMethodDto extends PartialType(
  CreateDeliveryMethodDto,
  { skipNullProperties: false },
) {}

export class DeliveryMethodResponseDto extends OmitType(
  CreateDeliveryMethodDto,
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

export class DeliveryMethodPageDto {
  @ApiProperty({ type: [DeliveryMethodResponseDto] })
  items: DeliveryMethodResponseDto[];
  @ApiProperty() total: number;
  @ApiProperty() page: number;
  @ApiProperty() pageSize: number;
  @ApiProperty() totalPages: number;
  @ApiProperty({ type: CatalogRecordStatsDto })
  stats: CatalogRecordStatsDto;
}
