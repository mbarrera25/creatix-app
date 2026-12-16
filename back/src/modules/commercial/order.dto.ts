import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { ClientDeliverySnapshotDto } from './client.dto';
import { CommercialPermission } from './commercial-authorization.service';
import { OrderLineCustomizationDto } from './order-customization.dto';
import {
  OrderEventType,
  OrderPaymentStatus,
  OrderProductionStatus,
  OrderStatus,
} from './order.entity';
import type { OrderDeliveryMethodSnapshot } from './order.entity';

export class OrderActorDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  fullName: string;

  @ApiProperty()
  initials: string;

  @ApiProperty()
  email: string;

  @ApiProperty()
  isActiveMember: boolean;
}

export class OrderOwnerOptionDto extends OrderActorDto {
  @ApiProperty()
  role: string;
}

export class OrderCatalogVariantOptionDto {
  @ApiProperty()
  productId: string;

  @ApiProperty()
  productCode: string;

  @ApiProperty()
  productName: string;

  @ApiProperty()
  productType: string;

  @ApiProperty()
  inventoryControl: string;

  @ApiProperty()
  customizable: boolean;

  @ApiProperty()
  variantId: string;

  @ApiProperty()
  variantLabel: string;

  @ApiPropertyOptional({ nullable: true })
  sku: string | null;

  @ApiPropertyOptional({ nullable: true })
  availableQuantity: string | null;

  @ApiProperty({ enum: ['IN_STOCK', 'OUT_OF_STOCK', 'NOT_APPLICABLE'] })
  stockStatus: 'IN_STOCK' | 'OUT_OF_STOCK' | 'NOT_APPLICABLE';
}

export class OrderFormOptionItemDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiPropertyOptional({ nullable: true })
  code?: string | null;
}

export class OrderDeliveryMethodOptionDto extends OrderFormOptionItemDto {
  @ApiProperty()
  requiresAddress: boolean;

  @ApiProperty()
  requiresDate: boolean;

  @ApiProperty()
  allowsAdditionalCost: boolean;

  @ApiProperty()
  requiresTracking: boolean;
}

export class OrderCurrencyOptionDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  code: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  symbol: string;

  @ApiProperty()
  isDefault: boolean;

  @ApiProperty()
  isBase: boolean;

  @ApiPropertyOptional({ nullable: true })
  latestRateToBase?: string | null;

  @ApiPropertyOptional({ nullable: true })
  latestRateDate?: string | null;

  @ApiPropertyOptional({ nullable: true })
  latestRateSource?: string | null;

  @ApiPropertyOptional({ nullable: true })
  latestRateId?: string | null;
}

export class OrderCampaignOptionDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  status: string;

  @ApiProperty()
  isPermanent: boolean;
}

export class OrderFormOptionsResponseDto {
  @ApiProperty()
  currentUserId: string;

  @ApiProperty({ enum: CommercialPermission, isArray: true })
  permissions: CommercialPermission[];

  @ApiProperty({ type: [OrderFormOptionItemDto] })
  branches: OrderFormOptionItemDto[];

  @ApiProperty({ type: [OrderFormOptionItemDto] })
  salesChannels: OrderFormOptionItemDto[];

  @ApiProperty({ type: [OrderDeliveryMethodOptionDto] })
  deliveryMethods: OrderDeliveryMethodOptionDto[];

  @ApiProperty({ type: [OrderCurrencyOptionDto] })
  currencies: OrderCurrencyOptionDto[];

  @ApiPropertyOptional({ nullable: true })
  defaultCurrencyId: string | null;

  @ApiPropertyOptional({ nullable: true })
  baseCurrencyId: string | null;

  @ApiPropertyOptional({ nullable: true })
  baseCurrencyCode: string | null;

  @ApiProperty({ type: [OrderFormOptionItemDto] })
  techniques: OrderFormOptionItemDto[];

  @ApiProperty({ type: [OrderFormOptionItemDto] })
  locations: OrderFormOptionItemDto[];

  @ApiProperty({ type: [OrderCampaignOptionDto] })
  campaigns: OrderCampaignOptionDto[];

  @ApiProperty({ type: [OrderOwnerOptionDto] })
  owners: OrderOwnerOptionDto[];
}

export class OrderLineInputDto {
  @ApiPropertyOptional({
    description:
      'UUID de línea existente al editar (conserva personalizaciones y archivos adjuntos)',
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsUUID('4')
  id?: string | null;

  @ApiProperty()
  @IsUUID('4')
  productId: string;

  @ApiProperty()
  @IsUUID('4')
  variantId: string;

  @ApiProperty({ example: '2' })
  @Transform(({ value }) =>
    value === undefined || value === null ? '' : String(value),
  )
  @IsString()
  @MaxLength(32)
  quantity: string;

  @ApiProperty({ example: '15.00' })
  @Transform(({ value }) =>
    value === undefined || value === null ? '' : String(value),
  )
  @IsString()
  @MaxLength(32)
  unitPrice: string;

  @ApiPropertyOptional({ example: '0.00' })
  @IsOptional()
  @Transform(({ value }) =>
    value === undefined || value === null || value === ''
      ? '0.00'
      : String(value),
  )
  @IsString()
  @MaxLength(32)
  lineDiscountAmount?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  requiresCustomization?: boolean;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(500)
  notes?: string | null;
}

export class CreateOrderDto {
  @ApiProperty()
  @IsUUID('4')
  clientId: string;

  @ApiProperty()
  @IsUUID('4')
  branchId: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsUUID('4')
  campaignId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsUUID('4')
  salesChannelId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsUUID('4')
  deliveryMethodId?: string | null;

  @ApiProperty()
  @IsUUID('4')
  currencyId: string;

  @ApiPropertyOptional({ example: '2026-12-16' })
  @IsOptional()
  @IsDateString()
  orderDate?: string;

  @ApiPropertyOptional({ example: '2026-12-20', nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsDateString()
  estimatedDeliveryDate?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsUUID('4')
  deliveryAddressId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsUUID('4')
  deliveryContactId?: string | null;

  @ApiPropertyOptional({
    description:
      'Responsable inicial opcional (por defecto el creador; seleccionar a otro miembro requiere permiso ORDERS_REASSIGN)',
    nullable: true,
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsUUID('4')
  ownerUserId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(1500)
  notes?: string | null;

  @ApiPropertyOptional({ example: '0.00' })
  @IsOptional()
  @Transform(({ value }) =>
    value === undefined || value === null || value === ''
      ? '0.00'
      : String(value),
  )
  @IsString()
  @MaxLength(32)
  orderDiscountAmount?: string;

  @ApiPropertyOptional({
    description:
      'Tasa de cambio manual opcional (si no se envía, se resuelve automáticamente desde ExchangeRatesService)',
    nullable: true,
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @Transform(({ value }) =>
    value === undefined || value === null ? null : String(value),
  )
  @IsString()
  @MaxLength(32)
  exchangeRateValue?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsDateString()
  exchangeRateDate?: string | null;

  @ApiPropertyOptional({ type: [OrderLineInputDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => OrderLineInputDto)
  lines?: OrderLineInputDto[];

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  confirm?: boolean;
}

export class UpdateOrderDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  clientId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  branchId?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsUUID('4')
  campaignId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsUUID('4')
  salesChannelId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsUUID('4')
  deliveryMethodId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  currencyId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  orderDate?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsDateString()
  estimatedDeliveryDate?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsUUID('4')
  deliveryAddressId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsUUID('4')
  deliveryContactId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(1500)
  notes?: string | null;

  @ApiPropertyOptional({ example: '0.00' })
  @IsOptional()
  @Transform(({ value }) =>
    value === undefined || value === null || value === ''
      ? '0.00'
      : String(value),
  )
  @IsString()
  @MaxLength(32)
  orderDiscountAmount?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @Transform(({ value }) =>
    value === undefined || value === null ? null : String(value),
  )
  @IsString()
  @MaxLength(32)
  exchangeRateValue?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsDateString()
  exchangeRateDate?: string | null;

  @ApiPropertyOptional({ type: [OrderLineInputDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => OrderLineInputDto)
  lines?: OrderLineInputDto[];
}

export class ResolveOrderRateQueryDto {
  @ApiProperty()
  @IsUUID('4')
  currencyId: string;

  @ApiPropertyOptional({ example: '2026-12-16' })
  @IsOptional()
  @IsDateString()
  orderDate?: string;
}

export class ResolvedOrderRateDto {
  @ApiProperty()
  currencyId: string;

  @ApiProperty()
  currencyCode: string;

  @ApiPropertyOptional({ nullable: true })
  baseCurrencyId: string | null;

  @ApiPropertyOptional({ nullable: true })
  baseCurrencyCode: string | null;

  @ApiPropertyOptional({ nullable: true })
  exchangeRateId: string | null;

  @ApiPropertyOptional({ nullable: true })
  exchangeRateValue: string | null;

  @ApiPropertyOptional({ nullable: true })
  exchangeRateDate: Date | null;

  @ApiPropertyOptional({ nullable: true })
  exchangeRateSource: string | null;
}

export class ReassignOrderOwnerDto {
  @ApiProperty()
  @IsUUID('4')
  ownerUserId: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(300)
  reason?: string | null;
}

export class OrderListQueryDto {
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

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @ApiPropertyOptional({ enum: ['all', 'mine'], default: 'all' })
  @IsOptional()
  @IsIn(['all', 'mine'])
  scope?: 'all' | 'mine';

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  ownerUserId?: string;

  @ApiPropertyOptional({
    enum: ['all', 'DRAFT', 'CONFIRMED', 'DELIVERED', 'CANCELLED'],
    default: 'all',
  })
  @IsOptional()
  @IsIn(['all', 'DRAFT', 'CONFIRMED', 'DELIVERED', 'CANCELLED'])
  status?: 'all' | OrderStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  campaignId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  clientId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  branchId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  currencyId?: string;
}

export class OrderCatalogQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ default: 30, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class OrderLineResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  lineNumber: number;

  @ApiProperty()
  productId: string;

  @ApiProperty()
  variantId: string;

  @ApiProperty()
  productCodeSnapshot: string;

  @ApiProperty()
  productNameSnapshot: string;

  @ApiProperty()
  variantLabelSnapshot: string;

  @ApiPropertyOptional({ nullable: true })
  skuSnapshot: string | null;

  @ApiProperty()
  productTypeSnapshot: string;

  @ApiProperty()
  inventoryControlSnapshot: string;

  @ApiProperty()
  isCustomizable: boolean;

  @ApiProperty()
  requiresCustomization: boolean;

  @ApiProperty()
  quantity: string;

  @ApiProperty()
  unitPrice: string;

  @ApiProperty()
  lineDiscountAmount: string;

  @ApiProperty()
  lineSubtotal: string;

  @ApiProperty()
  deliveredQuantity: string;

  @ApiPropertyOptional({ nullable: true })
  notes: string | null;

  @ApiPropertyOptional({ nullable: true })
  availableQuantity: string | null;

  @ApiProperty({ enum: ['IN_STOCK', 'OUT_OF_STOCK', 'NOT_APPLICABLE'] })
  stockStatus: 'IN_STOCK' | 'OUT_OF_STOCK' | 'NOT_APPLICABLE';

  @ApiProperty({ type: [OrderLineCustomizationDto] })
  customizations: OrderLineCustomizationDto[];
}

export class OrderEventResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ enum: OrderEventType })
  eventType: OrderEventType;

  @ApiProperty({ type: OrderActorDto })
  actor: OrderActorDto;

  @ApiPropertyOptional({ type: OrderActorDto, nullable: true })
  previousOwner: OrderActorDto | null;

  @ApiPropertyOptional({ type: OrderActorDto, nullable: true })
  newOwner: OrderActorDto | null;

  @ApiProperty()
  summary: string;

  @ApiPropertyOptional({ nullable: true })
  metadata: Record<string, unknown> | null;

  @ApiProperty()
  createdAt: Date;
}

export class OrderSummaryDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  tenantId: string;

  @ApiProperty()
  orderNumber: string;

  @ApiProperty()
  clientId: string;

  @ApiProperty()
  clientName: string;

  @ApiPropertyOptional({ nullable: true })
  clientWhatsapp: string | null;

  @ApiProperty()
  branchId: string;

  @ApiProperty()
  branchName: string;

  @ApiPropertyOptional({ nullable: true })
  campaignId: string | null;

  @ApiPropertyOptional({ nullable: true })
  campaignName: string | null;

  @ApiPropertyOptional({ nullable: true })
  salesChannelId: string | null;

  @ApiPropertyOptional({ nullable: true })
  salesChannelName: string | null;

  @ApiPropertyOptional({ nullable: true })
  deliveryMethodId: string | null;

  @ApiPropertyOptional({ nullable: true })
  deliveryMethodName: string | null;

  @ApiProperty()
  currencyId: string;

  @ApiProperty()
  currencyCode: string;

  @ApiProperty()
  orderDate: string;

  @ApiPropertyOptional({ nullable: true })
  estimatedDeliveryDate: string | null;

  @ApiProperty({ enum: OrderStatus })
  status: OrderStatus;

  @ApiProperty({ enum: OrderPaymentStatus })
  paymentStatus: OrderPaymentStatus;

  @ApiProperty({ enum: OrderProductionStatus })
  productionStatus: OrderProductionStatus;

  @ApiProperty()
  linesCount: number;

  @ApiProperty()
  totalUnits: string;

  @ApiProperty()
  subtotalAmount: string;

  @ApiProperty()
  lineDiscountsTotal: string;

  @ApiProperty()
  orderDiscountAmount: string;

  @ApiProperty()
  discountAmount: string;

  @ApiProperty()
  totalAmount: string;

  @ApiProperty()
  paidAmount: string;

  @ApiProperty()
  balanceAmount: string;

  @ApiPropertyOptional({ nullable: true })
  baseCurrencyId: string | null;

  @ApiPropertyOptional({ nullable: true })
  baseCurrencyCode: string | null;

  @ApiPropertyOptional({ nullable: true })
  exchangeRateId: string | null;

  @ApiPropertyOptional({ nullable: true })
  exchangeRateValue: string | null;

  @ApiPropertyOptional({ nullable: true })
  exchangeRateDate: Date | null;

  @ApiPropertyOptional({ nullable: true })
  exchangeRateSource: string | null;

  @ApiPropertyOptional({ nullable: true })
  baseTotalAmount: string | null;

  @ApiProperty({ type: OrderActorDto })
  owner: OrderActorDto;

  @ApiProperty({ type: OrderActorDto })
  createdBy: OrderActorDto;

  @ApiProperty({ type: OrderActorDto })
  updatedBy: OrderActorDto;

  @ApiPropertyOptional({ nullable: true })
  confirmedAt: Date | null;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class OrderDetailDto extends OrderSummaryDto {
  @ApiPropertyOptional({ nullable: true })
  deliveryAddressId: string | null;

  @ApiPropertyOptional({ nullable: true })
  deliveryContactId: string | null;

  @ApiPropertyOptional({ nullable: true })
  deliveryMethodSnapshot: OrderDeliveryMethodSnapshot | null;

  @ApiProperty({ type: ClientDeliverySnapshotDto })
  deliverySnapshot: ClientDeliverySnapshotDto;

  @ApiPropertyOptional({ nullable: true })
  notes: string | null;

  @ApiProperty({ type: [OrderLineResponseDto] })
  lines: OrderLineResponseDto[];

  @ApiProperty({ type: [OrderEventResponseDto] })
  events: OrderEventResponseDto[];
}

export class OrderStatsDto {
  @ApiProperty()
  total: number;

  @ApiProperty()
  draft: number;

  @ApiProperty()
  confirmed: number;

  @ApiProperty()
  delivered: number;

  @ApiProperty()
  cancelled: number;
}

export class OrderPageDto {
  @ApiProperty({ type: [OrderSummaryDto] })
  items: OrderSummaryDto[];

  @ApiProperty()
  total: number;

  @ApiProperty()
  page: number;

  @ApiProperty()
  pageSize: number;

  @ApiProperty()
  totalPages: number;

  @ApiProperty({ type: OrderStatsDto })
  stats: OrderStatsDto;
}
