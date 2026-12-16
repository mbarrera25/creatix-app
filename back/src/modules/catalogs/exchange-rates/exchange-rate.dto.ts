import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayUnique,
  IsArray,
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { CatalogPageDto } from '../catalog-page.dto';
import {
  captureMethods,
  pairKeys,
  providers,
  syncModes,
  ratePattern,
  instantPattern,
} from './exchange-rate.types';

export class ExchangeRatePairDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  sourceCurrencyId: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  targetCurrencyId: string;
}

export class CreateExchangeRateDto extends ExchangeRatePairDto {
  @ApiProperty({ type: String, example: '1234.5678' })
  @Matches(ratePattern)
  rate: string;

  @ApiProperty({ format: 'date-time' })
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(instantPattern)
  effectiveAt: string;

  @ApiProperty({ enum: providers })
  @IsIn(providers)
  provider: (typeof providers)[number];

  @ApiPropertyOptional({ maxLength: 250 })
  @IsOptional()
  @IsString()
  @MaxLength(250)
  sourceReference?: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

function sameCurrency({
  sourceCurrencyId,
  targetCurrencyId,
}: ExchangeRatePairDto) {
  return (
    typeof sourceCurrencyId === 'string' &&
    typeof targetCurrencyId === 'string' &&
    sourceCurrencyId.toLowerCase() === targetCurrencyId.toLowerCase()
  );
}

export class ResolveExchangeRateDto extends ExchangeRatePairDto {
  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Por defecto, el instante actual.',
  })
  @IsOptional()
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(instantPattern)
  at?: string;

  @ApiProperty({ enum: providers })
  @ValidateIf(
    (dto: ResolveExchangeRateDto) =>
      !sameCurrency(dto) || dto.provider !== undefined,
  )
  @IsIn(providers)
  provider: (typeof providers)[number];

  @ApiProperty({ enum: captureMethods })
  @ValidateIf(
    (dto: ResolveExchangeRateDto) =>
      !sameCurrency(dto) || dto.captureMethod !== undefined,
  )
  @IsIn(captureMethods)
  captureMethod: (typeof captureMethods)[number];

  @ApiPropertyOptional({
    enum: ['direct', 'inverse', 'cross'],
    default: 'direct',
  })
  @IsOptional()
  @IsIn(['direct', 'inverse', 'cross'])
  strategy: 'direct' | 'inverse' | 'cross' = 'direct';

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Moneda puente obligatoria para cross.',
  })
  @ValidateIf(
    (dto: ResolveExchangeRateDto) =>
      dto.strategy === 'cross' || dto.pivotCurrencyId !== undefined,
  )
  @IsUUID('4')
  pivotCurrencyId?: string;
}

const statuses = ['current', 'historical', 'scheduled'] as const;
const sorts = [
  'effectiveAt',
  '-effectiveAt',
  'createdAt',
  '-createdAt',
  'rate',
  '-rate',
  'pair',
  '-pair',
] as const;

export class ExchangeRateListDto extends CatalogPageDto {
  @ApiPropertyOptional({ enum: statuses })
  @IsOptional()
  @IsIn(statuses)
  status?: (typeof statuses)[number];

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  sourceCurrencyId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  targetCurrencyId?: string;

  @ApiPropertyOptional({ enum: providers })
  @IsOptional()
  @IsIn(providers)
  provider?: (typeof providers)[number];

  @ApiPropertyOptional({ enum: captureMethods })
  @IsOptional()
  @IsIn(captureMethods)
  captureMethod?: (typeof captureMethods)[number];

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(instantPattern)
  from?: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Límite exclusivo de vigencia.',
  })
  @IsOptional()
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(instantPattern)
  to?: string;

  @ApiPropertyOptional({ enum: sorts, default: '-effectiveAt' })
  @IsOptional()
  @IsIn(sorts)
  sort = '-effectiveAt';
}

export class UpdateExchangeRateSettingsDto {
  @ApiProperty({ enum: syncModes })
  @IsIn(syncModes)
  mode: (typeof syncModes)[number];

  @ApiProperty({ enum: pairKeys, isArray: true })
  @IsArray()
  @ArrayUnique()
  @IsIn(pairKeys, { each: true })
  pairs: Array<(typeof pairKeys)[number]>;
}
