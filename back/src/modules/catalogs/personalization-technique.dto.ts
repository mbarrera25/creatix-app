import { ApiProperty, OmitType, PartialType } from '@nestjs/swagger';
import { StandardCatalogListDto } from './catalog-page.dto';
import { CatalogRecordDto } from './catalog-record.dto';

export class UpdatePersonalizationTechniqueDto extends PartialType(
  CatalogRecordDto,
  { skipNullProperties: false },
) {}

export class PersonalizationTechniqueListDto extends StandardCatalogListDto {}

export class ActivePersonalizationTechniqueListDto extends OmitType(
  PersonalizationTechniqueListDto,
  ['status'] as const,
) {}

export class PersonalizationTechniqueResponseDto extends OmitType(
  CatalogRecordDto,
  ['description', 'isActive'] as const,
) {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  tenantId: string;

  @ApiProperty({ type: String, maxLength: 500, nullable: true })
  description: string | null;

  @ApiProperty()
  isActive: boolean;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt: Date;
}

class PersonalizationTechniqueStatsDto {
  @ApiProperty()
  total: number;

  @ApiProperty()
  active: number;

  @ApiProperty()
  inactive: number;
}

export class PersonalizationTechniquePageDto {
  @ApiProperty({ type: [PersonalizationTechniqueResponseDto] })
  items: PersonalizationTechniqueResponseDto[];

  @ApiProperty()
  total: number;

  @ApiProperty()
  page: number;

  @ApiProperty()
  pageSize: number;

  @ApiProperty()
  totalPages: number;

  @ApiProperty({ type: PersonalizationTechniqueStatsDto })
  stats: PersonalizationTechniqueStatsDto;
}
