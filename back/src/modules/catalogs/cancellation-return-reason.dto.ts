import {
  ApiProperty,
  ApiPropertyOptional,
  OmitType,
  PartialType,
} from '@nestjs/swagger';
import { IsBoolean, IsEnum, ValidateIf } from 'class-validator';
import {
  CatalogRecordStatsDto,
  SortableCatalogListDto,
} from './catalog-page.dto';
import { StandardCatalogRecordDto } from './catalog-record.dto';
import { CancellationReturnReasonType } from './cancellation-return-reason.entity';

export class CancellationReturnReasonListDto extends SortableCatalogListDto {
  @ApiPropertyOptional({ enum: CancellationReturnReasonType })
  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(CancellationReturnReasonType)
  type?: CancellationReturnReasonType;
}

export class CreateCancellationReturnReasonDto extends StandardCatalogRecordDto {
  @ApiProperty({ enum: CancellationReturnReasonType })
  @IsEnum(CancellationReturnReasonType)
  type: CancellationReturnReasonType;

  @ApiProperty()
  @IsBoolean()
  requiresObservations: boolean;
}

export class UpdateCancellationReturnReasonDto extends PartialType(
  CreateCancellationReturnReasonDto,
  {
    skipNullProperties: false,
  },
) {}

export class CancellationReturnReasonResponseDto extends OmitType(
  CreateCancellationReturnReasonDto,
  ['description', 'isActive'] as const,
) {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) tenantId: string;
  @ApiProperty({ type: String, maxLength: 255, nullable: true }) description:
    string | null;
  @ApiProperty() isActive: boolean;
  @ApiProperty() isTypeLocked: boolean;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt: Date;
}

export class CancellationReturnReasonPageDto {
  @ApiProperty({ type: [CancellationReturnReasonResponseDto] })
  items: CancellationReturnReasonResponseDto[];
  @ApiProperty() total: number;
  @ApiProperty() page: number;
  @ApiProperty() pageSize: number;
  @ApiProperty() totalPages: number;
  @ApiProperty({ type: CatalogRecordStatsDto })
  stats: CatalogRecordStatsDto;
}
