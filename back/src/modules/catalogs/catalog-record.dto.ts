import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';

export function normalizeCatalogText(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

export class CatalogRecordDto {
  @ApiProperty({ maxLength: 80 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizeCatalogText(value) : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name: string;

  @ApiProperty({ maxLength: 20 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string'
      ? normalizeCatalogText(value).toUpperCase()
      : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  code: string;

  @ApiPropertyOptional({ type: String, maxLength: 500, nullable: true })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() || null : value,
  )
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @ApiPropertyOptional({ default: true })
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  isActive?: boolean;
}

export class CatalogStatusDto {
  @ApiProperty()
  @IsBoolean()
  isActive: boolean;
}

export class StandardCatalogRecordDto extends PartialType(CatalogStatusDto, {
  skipNullProperties: false,
}) {
  @ApiProperty({ maxLength: 30 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string'
      ? normalizeCatalogText(value).toUpperCase()
      : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  code: string;

  @ApiProperty({ maxLength: 100 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizeCatalogText(value) : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @ApiPropertyOptional({ type: String, maxLength: 255, nullable: true })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() || null : value,
  )
  @IsOptional()
  @IsString()
  @MaxLength(255)
  description?: string | null;
}
