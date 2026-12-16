import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsUUID, ValidateIf } from 'class-validator';
import { CatalogPageDto } from './catalog-page.dto';

const currencySorts = ['code', '-code', 'name', '-name'] as const;

export class GlobalCurrencyListDto extends CatalogPageDto {
  @ApiPropertyOptional({ enum: currencySorts, default: 'code' })
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(currencySorts)
  sort?: (typeof currencySorts)[number];
}

export class TenantCurrencyListDto extends GlobalCurrencyListDto {
  @ApiPropertyOptional({ enum: ['true', 'false'] })
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(['true', 'false'])
  enabled?: 'true' | 'false';
}

export class CurrencyStatusDto {
  @ApiProperty()
  @IsBoolean()
  enabled: boolean;
}

export class UpdateCurrencySettingsDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @ValidateIf((_, value) => value !== undefined)
  @IsUUID('4')
  baseCurrencyId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @ValidateIf((_, value) => value !== undefined)
  @IsUUID('4')
  defaultCurrencyId?: string;
}

export class CurrencyResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() code: string;
  @ApiProperty({ enum: ['FIAT', 'CRYPTO'] }) kind: 'FIAT' | 'CRYPTO';
  @ApiProperty() name: string;
  @ApiProperty() symbol: string;
  @ApiProperty() precision: number;
  @ApiProperty() isActive: boolean;
}

export class TenantCurrencyResponseDto extends CurrencyResponseDto {
  @ApiProperty() enabled: boolean;
  @ApiProperty({ type: String, nullable: true }) disableReason: string | null;
}

export class CurrencyStatsDto {
  @ApiProperty() enabled: number;
  @ApiProperty({ type: CurrencyResponseDto, nullable: true })
  baseCurrency: CurrencyResponseDto | null;
  @ApiProperty({ type: CurrencyResponseDto, nullable: true })
  defaultCurrency: CurrencyResponseDto | null;
  @ApiProperty({ type: String, nullable: true }) baseChangeReason:
    string | null;
  @ApiProperty({ enum: ['checked', 'not_applicable'] })
  financialCheck: 'checked' | 'not_applicable';
}

class CurrencyPaginationDto {
  @ApiProperty() total: number;
  @ApiProperty() page: number;
  @ApiProperty() pageSize: number;
  @ApiProperty() totalPages: number;
}

export class GlobalCurrencyPageDto extends CurrencyPaginationDto {
  @ApiProperty({ type: [CurrencyResponseDto] }) items: CurrencyResponseDto[];
}

export class TenantCurrencyPageDto extends CurrencyPaginationDto {
  @ApiProperty({ type: [TenantCurrencyResponseDto] })
  items: TenantCurrencyResponseDto[];
  @ApiProperty({ type: CurrencyStatsDto }) stats: CurrencyStatsDto;
}

export function currencyResponse({
  id,
  code,
  kind,
  name,
  symbol,
  precision,
  isActive,
}: CurrencyResponseDto): CurrencyResponseDto {
  return { id, code, kind, name, symbol, precision, isActive };
}
