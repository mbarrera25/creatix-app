import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { SupplierDocumentType, SupplierPersonType } from './supplier.entity';

export type SupplierDuplicateReason = 'DOCUMENT' | 'PHONE' | 'NAME';

export class SupplierListQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ enum: [5, 10, 20, 50], default: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @IsIn([5, 10, 20, 50])
  pageSize?: number;

  @ApiPropertyOptional({
    description:
      'Búsqueda por nombre/razón social, documento, teléfono o correo',
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @ApiPropertyOptional({ enum: ['all', 'active', 'inactive'], default: 'all' })
  @IsOptional()
  @IsIn(['all', 'active', 'inactive'])
  status?: 'all' | 'active' | 'inactive';

  @ApiPropertyOptional({
    enum: ['all', SupplierPersonType.NATURAL, SupplierPersonType.LEGAL],
    default: 'all',
  })
  @IsOptional()
  @IsIn(['all', SupplierPersonType.NATURAL, SupplierPersonType.LEGAL])
  personType?: 'all' | SupplierPersonType;

  @ApiPropertyOptional({
    enum: ['name', '-name', 'recent', '-recent'],
    default: 'name',
  })
  @IsOptional()
  @IsIn(['name', '-name', 'recent', '-recent'])
  sort?: 'name' | '-name' | 'recent' | '-recent';
}

export class CreateSupplierDto {
  @ApiPropertyOptional({
    enum: SupplierPersonType,
    default: SupplierPersonType.LEGAL,
  })
  @IsOptional()
  @IsEnum(SupplierPersonType)
  personType?: SupplierPersonType;

  @ApiProperty({ example: 'Textiles Caracas C.A.' })
  @IsString()
  @MaxLength(180)
  name: string;

  @ApiPropertyOptional({ enum: SupplierDocumentType, nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsEnum(SupplierDocumentType)
  documentType?: SupplierDocumentType | null;

  @ApiPropertyOptional({ example: '40291834-2', nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(40)
  documentNumber?: string | null;

  @ApiPropertyOptional({ example: '+58 212 555 0100', nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(40)
  phone?: string | null;

  @ApiPropertyOptional({ example: '+58 412 882 1904', nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(40)
  whatsapp?: string | null;

  @ApiPropertyOptional({
    example: 'ventas@textilescaracas.test',
    nullable: true,
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsEmail()
  @MaxLength(160)
  email?: string | null;

  @ApiPropertyOptional({ example: 'Av. Bolívar, Caracas', nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(500)
  address?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(2000)
  notes?: string | null;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateSupplierDto {
  @ApiPropertyOptional({ enum: SupplierPersonType })
  @IsOptional()
  @IsEnum(SupplierPersonType)
  personType?: SupplierPersonType;

  @ApiPropertyOptional({ example: 'Textiles Caracas C.A.' })
  @IsOptional()
  @IsString()
  @MaxLength(180)
  name?: string;

  @ApiPropertyOptional({ enum: SupplierDocumentType, nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsEnum(SupplierDocumentType)
  documentType?: SupplierDocumentType | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(40)
  documentNumber?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(40)
  phone?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(40)
  whatsapp?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsEmail()
  @MaxLength(160)
  email?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(500)
  address?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(2000)
  notes?: string | null;
}

export class SetSupplierStatusDto {
  @ApiProperty()
  @IsBoolean()
  isActive: boolean;
}

export class CheckSupplierDuplicatesDto {
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsUUID('4')
  excludeSupplierId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(180)
  name?: string | null;

  @ApiPropertyOptional({ enum: SupplierDocumentType, nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsEnum(SupplierDocumentType)
  documentType?: SupplierDocumentType | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(40)
  documentNumber?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(40)
  phone?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(40)
  whatsapp?: string | null;
}

export class CreateSupplierContactDto {
  @ApiProperty({ example: 'Andrea Rojas' })
  @IsString()
  @MaxLength(150)
  name: string;

  @ApiPropertyOptional({ example: 'Ventas mayoristas', nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(80)
  roleOrDepartment?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(40)
  phone?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(40)
  whatsapp?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsEmail()
  @MaxLength(160)
  email?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(1000)
  notes?: string | null;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}

export class UpdateSupplierContactDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(150)
  name?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(80)
  roleOrDepartment?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(40)
  phone?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(40)
  whatsapp?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsEmail()
  @MaxLength(160)
  email?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(1000)
  notes?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}

export class SupplierDuplicateMatchDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ enum: SupplierPersonType })
  personType: SupplierPersonType;

  @ApiProperty()
  name: string;

  @ApiPropertyOptional({ nullable: true })
  documentDisplay: string | null;

  @ApiPropertyOptional({ nullable: true })
  phone: string | null;

  @ApiPropertyOptional({ nullable: true })
  whatsapp: string | null;

  @ApiProperty()
  isActive: boolean;

  @ApiProperty({ isArray: true, enum: ['DOCUMENT', 'PHONE', 'NAME'] })
  reasons: SupplierDuplicateReason[];
}

export class SupplierCurrencyAmountDto {
  @ApiProperty()
  currencyCode: string;

  @ApiProperty()
  amount: string;
}

export class SupplierContactResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  tenantId: string;

  @ApiProperty()
  supplierId: string;

  @ApiProperty()
  name: string;

  @ApiPropertyOptional({ nullable: true })
  roleOrDepartment: string | null;

  @ApiPropertyOptional({ nullable: true })
  phone: string | null;

  @ApiPropertyOptional({ nullable: true })
  whatsapp: string | null;

  @ApiPropertyOptional({ nullable: true })
  email: string | null;

  @ApiPropertyOptional({ nullable: true })
  notes: string | null;

  @ApiProperty()
  isPrimary: boolean;

  @ApiProperty()
  isActive: boolean;

  @ApiPropertyOptional({ nullable: true })
  createdByUserId: string | null;

  @ApiPropertyOptional({ nullable: true })
  updatedByUserId: string | null;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class SupplierResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  tenantId: string;

  @ApiProperty({ enum: SupplierPersonType })
  personType: SupplierPersonType;

  @ApiProperty()
  name: string;

  @ApiPropertyOptional({ enum: SupplierDocumentType, nullable: true })
  documentType: SupplierDocumentType | null;

  @ApiPropertyOptional({ nullable: true })
  documentNumber: string | null;

  @ApiPropertyOptional({ nullable: true })
  documentDisplay: string | null;

  @ApiPropertyOptional({ nullable: true })
  phone: string | null;

  @ApiPropertyOptional({ nullable: true })
  whatsapp: string | null;

  @ApiPropertyOptional({ nullable: true })
  email: string | null;

  @ApiPropertyOptional({ nullable: true })
  address: string | null;

  @ApiPropertyOptional({ nullable: true })
  notes: string | null;

  @ApiProperty()
  isActive: boolean;

  @ApiProperty()
  contactsCount: number;

  @ApiPropertyOptional({ nullable: true })
  primaryContactName: string | null;

  @ApiPropertyOptional({ nullable: true })
  primaryContactPhone: string | null;

  @ApiProperty()
  purchasesCount: number;

  @ApiProperty({ type: [SupplierCurrencyAmountDto] })
  pendingBalancesByCurrency: SupplierCurrencyAmountDto[];

  @ApiPropertyOptional({ nullable: true })
  createdByUserId: string | null;

  @ApiPropertyOptional({ nullable: true })
  updatedByUserId: string | null;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class SupplierDetailResponseDto extends SupplierResponseDto {
  @ApiProperty({ type: [SupplierContactResponseDto] })
  contacts: SupplierContactResponseDto[];
}

export class SupplierStatsDto {
  @ApiProperty()
  total: number;

  @ApiProperty()
  active: number;

  @ApiProperty()
  inactive: number;

  @ApiProperty()
  legal: number;

  @ApiProperty()
  natural: number;
}

export class SupplierPageDto {
  @ApiProperty({ type: [SupplierResponseDto] })
  items: SupplierResponseDto[];

  @ApiProperty()
  total: number;

  @ApiProperty()
  page: number;

  @ApiProperty()
  pageSize: number;

  @ApiProperty()
  totalPages: number;

  @ApiProperty({ type: SupplierStatsDto })
  stats: SupplierStatsDto;
}

export class SupplierContactListQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}
