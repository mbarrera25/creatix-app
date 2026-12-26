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
import { ClientAddressType, ClientDocumentType } from './client.entity';

export type ClientDuplicateReason = 'DOCUMENT' | 'PHONE' | 'NAME';

export class ClientListQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 10, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;

  @ApiPropertyOptional({
    description: 'Búsqueda por nombre, documento, teléfono o WhatsApp',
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
    enum: ['name', '-name', 'recent', '-recent'],
    default: 'name',
  })
  @IsOptional()
  @IsIn(['name', '-name', 'recent', '-recent'])
  sort?: 'name' | '-name' | 'recent' | '-recent';
}

export class CreateClientDto {
  @ApiProperty({ example: 'Valeria Mendoza' })
  @IsString()
  @MaxLength(180)
  fullName: string;

  @ApiPropertyOptional({ enum: ClientDocumentType, nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsEnum(ClientDocumentType)
  documentType?: ClientDocumentType | null;

  @ApiPropertyOptional({ example: '24.819.302', nullable: true })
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

  @ApiPropertyOptional({ example: '+58 412 555 0192', nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(40)
  whatsapp?: string | null;

  @ApiPropertyOptional({ example: 'valeria@correo.com', nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsEmail()
  @MaxLength(160)
  email?: string | null;

  @ApiPropertyOptional({ example: '@valemendoza', nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(80)
  instagram?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(1000)
  notes?: string | null;
}

export class UpdateClientDto {
  @ApiPropertyOptional({ example: 'Valeria Mendoza' })
  @IsOptional()
  @IsString()
  @MaxLength(180)
  fullName?: string;

  @ApiPropertyOptional({ enum: ClientDocumentType, nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsEnum(ClientDocumentType)
  documentType?: ClientDocumentType | null;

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
  @MaxLength(80)
  instagram?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(1000)
  notes?: string | null;
}

export class ClientStatusDto {
  @ApiProperty()
  @IsBoolean()
  isActive: boolean;
}

export class CheckClientDuplicatesDto {
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(180)
  fullName?: string | null;

  @ApiPropertyOptional({ enum: ClientDocumentType, nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsEnum(ClientDocumentType)
  documentType?: ClientDocumentType | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  documentNumber?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  whatsapp?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsUUID('4')
  excludeClientId?: string | null;
}

export class ClientDuplicateMatchDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  fullName: string;

  @ApiPropertyOptional({ nullable: true })
  documentDisplay: string | null;

  @ApiPropertyOptional({ nullable: true })
  whatsapp: string | null;

  @ApiPropertyOptional({ nullable: true })
  phone: string | null;

  @ApiProperty()
  isActive: boolean;

  @ApiProperty({ isArray: true, enum: ['DOCUMENT', 'PHONE', 'NAME'] })
  reasons: ClientDuplicateReason[];
}

export class CurrencyAmountSummaryDto {
  @ApiProperty()
  currencyCode: string;

  @ApiProperty()
  amount: string;
}

export class ClientAddressResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  tenantId: string;

  @ApiProperty()
  clientId: string;

  @ApiProperty()
  label: string;

  @ApiProperty({ enum: ClientAddressType })
  addressType: ClientAddressType;

  @ApiPropertyOptional({ nullable: true })
  courierAgency: string | null;

  @ApiPropertyOptional({ nullable: true })
  agencyId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  agencyCode?: string | null;

  @ApiPropertyOptional({ nullable: true })
  agencyBranch: string | null;

  @ApiPropertyOptional({ nullable: true })
  recipientName?: string | null;

  @ApiPropertyOptional({ nullable: true })
  recipientDocument?: string | null;

  @ApiPropertyOptional({ nullable: true })
  recipientPhone?: string | null;

  @ApiProperty()
  addressLine: string;

  @ApiPropertyOptional({ nullable: true })
  reference: string | null;

  @ApiPropertyOptional({ nullable: true })
  city: string | null;

  @ApiPropertyOptional({ nullable: true })
  state: string | null;

  @ApiPropertyOptional({ nullable: true })
  deliveryNotes: string | null;

  @ApiProperty()
  isPrimary: boolean;

  @ApiProperty()
  isActive: boolean;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class ClientContactResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  tenantId: string;

  @ApiProperty()
  clientId: string;

  @ApiProperty()
  name: string;

  @ApiPropertyOptional({ nullable: true })
  roleOrRelation: string | null;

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

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class ClientResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  tenantId: string;

  @ApiProperty()
  fullName: string;

  @ApiPropertyOptional({ enum: ClientDocumentType, nullable: true })
  documentType: ClientDocumentType | null;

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
  instagram: string | null;

  @ApiPropertyOptional({ nullable: true })
  notes: string | null;

  @ApiProperty()
  isActive: boolean;

  @ApiProperty()
  addressesCount: number;

  @ApiProperty()
  contactsCount: number;

  @ApiProperty()
  ordersCount: number;

  @ApiProperty({ type: [CurrencyAmountSummaryDto] })
  pendingBalancesByCurrency: CurrencyAmountSummaryDto[];

  @ApiPropertyOptional({ type: [ClientDuplicateMatchDto] })
  possibleDuplicates?: ClientDuplicateMatchDto[];

  @ApiPropertyOptional({ nullable: true })
  createdByUserId: string | null;

  @ApiPropertyOptional({ nullable: true })
  updatedByUserId: string | null;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class ClientDetailResponseDto extends ClientResponseDto {
  @ApiProperty({ type: [ClientAddressResponseDto] })
  addresses: ClientAddressResponseDto[];

  @ApiProperty({ type: [ClientContactResponseDto] })
  contacts: ClientContactResponseDto[];

  @ApiProperty({ type: [CurrencyAmountSummaryDto] })
  totalPurchasedByCurrency: CurrencyAmountSummaryDto[];
}

export class ClientStatsDto {
  @ApiProperty()
  total: number;

  @ApiProperty()
  active: number;

  @ApiProperty()
  inactive: number;
}

export class ClientPageDto {
  @ApiProperty({ type: [ClientResponseDto] })
  items: ClientResponseDto[];

  @ApiProperty()
  total: number;

  @ApiProperty()
  page: number;

  @ApiProperty()
  pageSize: number;

  @ApiProperty()
  totalPages: number;

  @ApiProperty({ type: ClientStatsDto })
  stats: ClientStatsDto;
}

export class CreateClientAddressDto {
  @ApiProperty({ example: 'Dirección principal (Delivery)' })
  @IsString()
  @MaxLength(80)
  label: string;

  @ApiPropertyOptional({
    enum: ClientAddressType,
    default: ClientAddressType.STANDARD,
  })
  @IsOptional()
  @IsEnum(ClientAddressType)
  addressType?: ClientAddressType;

  @ApiPropertyOptional({ example: 'MRW', nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(80)
  courierAgency?: string | null;

  @ApiPropertyOptional({
    example: 'Agencia Chacaíto · Cód. 0105',
    nullable: true,
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(120)
  agencyBranch?: string | null;

  @ApiProperty({
    example: 'Av. Francisco de Miranda, Edif. Parque Cristal, Piso 4',
  })
  @IsString()
  @MaxLength(500)
  addressLine: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(255)
  reference?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(100)
  city?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(100)
  state?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(1000)
  deliveryNotes?: string | null;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}

export class UpdateClientAddressDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  label?: string;

  @ApiPropertyOptional({ enum: ClientAddressType })
  @IsOptional()
  @IsEnum(ClientAddressType)
  addressType?: ClientAddressType;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(80)
  courierAgency?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(120)
  agencyBranch?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  addressLine?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(255)
  reference?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(100)
  city?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(100)
  state?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(1000)
  deliveryNotes?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}

export class CreateClientContactDto {
  @ApiProperty({ example: 'Camila Mendoza' })
  @IsString()
  @MaxLength(150)
  name: string;

  @ApiPropertyOptional({ example: 'Hermana', nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(80)
  roleOrRelation?: string | null;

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

export class UpdateClientContactDto {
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
  roleOrRelation?: string | null;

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

export class ClientDeliverySnapshotDto {
  @ApiProperty()
  clientId: string;

  @ApiProperty()
  clientName: string;

  @ApiPropertyOptional({ nullable: true })
  clientWhatsapp: string | null;

  @ApiPropertyOptional({ nullable: true })
  clientPhone: string | null;

  @ApiPropertyOptional({ nullable: true })
  addressId: string | null;

  @ApiPropertyOptional({ nullable: true })
  addressLabel: string | null;

  @ApiPropertyOptional({ enum: ClientAddressType, nullable: true })
  addressType: ClientAddressType | null;

  @ApiPropertyOptional({ nullable: true })
  courierAgency: string | null;

  @ApiPropertyOptional({ nullable: true })
  agencyId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  agencyCode?: string | null;

  @ApiPropertyOptional({ nullable: true })
  agencyBranch: string | null;

  @ApiPropertyOptional({ nullable: true })
  recipientName?: string | null;

  @ApiPropertyOptional({ nullable: true })
  recipientDocument?: string | null;

  @ApiPropertyOptional({ nullable: true })
  recipientPhone?: string | null;

  @ApiPropertyOptional({ nullable: true })
  addressLine: string | null;

  @ApiPropertyOptional({ nullable: true })
  reference: string | null;

  @ApiPropertyOptional({ nullable: true })
  city: string | null;

  @ApiPropertyOptional({ nullable: true })
  state: string | null;

  @ApiPropertyOptional({ nullable: true })
  deliveryNotes: string | null;

  @ApiPropertyOptional({ nullable: true })
  contactId: string | null;

  @ApiPropertyOptional({ nullable: true })
  contactName: string | null;

  @ApiPropertyOptional({ nullable: true })
  contactRole: string | null;

  @ApiPropertyOptional({ nullable: true })
  contactPhone: string | null;

  @ApiPropertyOptional({ nullable: true })
  contactWhatsapp: string | null;

  @ApiProperty()
  capturedAt: string;
}

export class ClientDeliveryOptionsResponseDto {
  @ApiProperty()
  clientId: string;

  @ApiProperty()
  clientName: string;

  @ApiProperty({ type: [ClientAddressResponseDto] })
  addresses: ClientAddressResponseDto[];

  @ApiProperty({ type: [ClientContactResponseDto] })
  contacts: ClientContactResponseDto[];

  @ApiProperty({ type: ClientDeliverySnapshotDto })
  defaultSnapshot: ClientDeliverySnapshotDto;
}
