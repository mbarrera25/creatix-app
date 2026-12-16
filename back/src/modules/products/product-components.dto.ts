import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, Matches } from 'class-validator';
import { exactDecimalPattern } from './product-configuration.dto';

export class ProductComponentFieldsDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  unitId: string;

  @ApiProperty({ type: String, example: '2.5' })
  @IsString()
  @Matches(exactDecimalPattern)
  quantity: string;
}

export class CreateProductComponentDto extends ProductComponentFieldsDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  componentProductId: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID('4')
  componentVariantId?: string | null;
}
