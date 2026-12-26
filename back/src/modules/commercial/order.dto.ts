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
  OrderCancellationReasonOptionDto,
  OrderDeliveryResponseDto,
  OrderPaymentResponseDto,
} from './order-operations.dto';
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

  @ApiProperty({ type: [OrderCancellationReasonOptionDto] })
  cancellationReasons: OrderCancellationReasonOptionDto[];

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

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsUUID('4')
  courierAgencyId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(40)
  courierAgencyName?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(40)
  courierAgencyCode?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(160)
  courierAgencyBranch?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(80)
  courierAgencyState?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(100)
  courierAgencyCity?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(500)
  courierAgencyAddress?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(180)
  recipientName?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(40)
  recipientDocument?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(40)
  recipientPhone?: string | null;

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
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsUUID('4')
  courierAgencyId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(40)
  courierAgencyName?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(40)
  courierAgencyCode?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(160)
  courierAgencyBranch?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(80)
  courierAgencyState?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(100)
  courierAgencyCity?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(500)
  courierAgencyAddress?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(180)
  recipientName?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(40)
  recipientDocument?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(40)
  recipientPhone?: string | null;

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

  @ApiPropertyOptional({
    enum: ['all', 'UNPAID', 'PARTIAL', 'PAID', 'REFUNDED'],
    default: 'all',
  })
  @IsOptional()
  @IsIn(['all', 'UNPAID', 'PARTIAL', 'PAID', 'REFUNDED'])
  paymentStatus?: 'all' | OrderPaymentStatus;

  @ApiPropertyOptional({
    enum: [
      'all',
      'PENDING',
      'IN_DESIGN',
      'IN_PRODUCTION',
      'READY',
      'NOT_APPLICABLE',
    ],
    default: 'all',
  })
  @IsOptional()
  @IsIn([
    'all',
    'PENDING',
    'IN_DESIGN',
    'IN_PRODUCTION',
    'READY',
    'NOT_APPLICABLE',
  ])
  productionStatus?: 'all' | OrderProductionStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  salesChannelId?: string;

  @ApiPropertyOptional({ example: '2026-12-01' })
  @IsOptional()
  @IsDateString()
  dateFrom?: string;

  @ApiPropertyOptional({ example: '2026-12-31' })
  @IsOptional()
  @IsDateString()
  dateTo?: string;

  @ApiPropertyOptional({
    enum: ['recent', 'oldest', 'total_desc', 'total_asc', 'number'],
    default: 'recent',
  })
  @IsOptional()
  @IsIn(['recent', 'oldest', 'total_desc', 'total_asc', 'number'])
  sort?: 'recent' | 'oldest' | 'total_desc' | 'total_asc' | 'number';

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

  @ApiPropertyOptional({ nullable: true })
  cancelledAt: Date | null;

  @ApiPropertyOptional({ nullable: true })
  cancellationReasonId: string | null;

  @ApiPropertyOptional({ nullable: true })
  cancellationReasonNameSnapshot: string | null;

  @ApiPropertyOptional({ nullable: true })
  cancellationObservations: string | null;

  @ApiPropertyOptional({ nullable: true })
  deliveredAt: Date | null;

  @ApiProperty({ type: [OrderLineResponseDto] })
  lines: OrderLineResponseDto[];

  @ApiProperty({ type: [OrderPaymentResponseDto] })
  payments: OrderPaymentResponseDto[];

  @ApiProperty({ type: [OrderDeliveryResponseDto] })
  deliveries: OrderDeliveryResponseDto[];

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

  @ApiProperty()
  pendingBalance: number;
}

export class OrderReceiptDto {
  @ApiProperty()
  tenantName: string;

  @ApiProperty()
  orderNumber: string;

  @ApiProperty()
  emittedAt: string;

  @ApiProperty()
  whatsappText: string;

  @ApiProperty({ type: OrderDetailDto })
  order: OrderDetailDto;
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

export class CommercialDashboardQueryDto {
  @ApiPropertyOptional({ enum: ['all', 'mine'], default: 'all' })
  @IsOptional()
  @IsIn(['all', 'mine'])
  scope?: 'all' | 'mine';

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  ownerUserId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  campaignId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  branchId?: string;

  @ApiPropertyOptional({ example: '2026-12-01' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  dateFrom?: string;

  @ApiPropertyOptional({ example: '2026-12-31' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  dateTo?: string;
}

export class DashboardKpisDto {
  @ApiProperty()
  totalOrders: number;

  @ApiProperty()
  activeOrders: number;

  @ApiProperty()
  draftOrders: number;

  @ApiProperty()
  confirmedOrders: number;

  @ApiProperty()
  deliveredOrders: number;

  @ApiProperty()
  cancelledOrders: number;

  @ApiProperty()
  pendingDeliveryOrders: number;

  @ApiProperty()
  pendingPaymentOrders: number;

  @ApiProperty()
  pendingCustomizationApprovals: number;
}

export class DashboardSalesCurrencyDto {
  @ApiProperty()
  currencyCode: string;

  @ApiProperty()
  ordersCount: number;

  @ApiProperty()
  salesTotal: string;

  @ApiProperty()
  appliedPaidTotal: string;

  @ApiProperty()
  pendingBalanceTotal: string;
}

export class DashboardCollectionCurrencyDto {
  @ApiProperty()
  currencyCode: string;

  @ApiProperty()
  paymentsCount: number;

  @ApiProperty()
  collectedTotal: string;

  @ApiPropertyOptional({ nullable: true })
  vesEquivalentTotal: string | null;
}

export class DashboardProductionCountDto {
  @ApiProperty({ enum: OrderProductionStatus })
  status: OrderProductionStatus;

  @ApiProperty()
  count: number;
}

export class DashboardOwnerSummaryDto {
  @ApiProperty({ type: OrderActorDto })
  owner: OrderActorDto;

  @ApiProperty()
  ordersCount: number;

  @ApiProperty()
  activeOrdersCount: number;

  @ApiProperty()
  pendingDeliveryCount: number;

  @ApiProperty()
  pendingPaymentCount: number;
}

export class DashboardRecentPaymentDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  orderId: string;

  @ApiProperty()
  orderNumber: string;

  @ApiProperty()
  clientName: string;

  @ApiProperty()
  paymentMethod: string;

  @ApiProperty()
  currencyCode: string;

  @ApiProperty()
  amount: string;

  @ApiProperty()
  orderCurrencyCode: string;

  @ApiProperty()
  orderCurrencyAmount: string;

  @ApiProperty()
  paymentDate: string;

  @ApiPropertyOptional({ nullable: true })
  reference: string | null;

  @ApiProperty()
  recordedByName: string;

  @ApiProperty()
  orderOwnerName: string;
}

export class CommercialDashboardResponseDto {
  @ApiProperty()
  tenantName: string;

  @ApiProperty()
  generatedAt: string;

  @ApiProperty({ type: DashboardKpisDto })
  kpis: DashboardKpisDto;

  @ApiProperty({ type: [DashboardSalesCurrencyDto] })
  salesByCurrency: DashboardSalesCurrencyDto[];

  @ApiProperty({ type: [DashboardCollectionCurrencyDto] })
  collectionsByCurrency: DashboardCollectionCurrencyDto[];

  @ApiProperty({ type: [DashboardProductionCountDto] })
  productionBreakdown: DashboardProductionCountDto[];

  @ApiProperty({ type: [DashboardOwnerSummaryDto] })
  byOwner: DashboardOwnerSummaryDto[];

  @ApiProperty({ type: [OrderSummaryDto] })
  recentOrders: OrderSummaryDto[];

  @ApiProperty({ type: [DashboardRecentPaymentDto] })
  recentPayments: DashboardRecentPaymentDto[];
}

export class CourierAgencyQueryDto {
  @ApiPropertyOptional({ example: 'MRW' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  courier?: string;

  @ApiPropertyOptional({ example: 'Distrito Capital' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  state?: string;

  @ApiPropertyOptional({ example: 'Caracas' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  city?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;
}

export class CourierAgencyItemDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  courierCode: string;

  @ApiProperty()
  code: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  state: string;

  @ApiProperty()
  city: string;

  @ApiProperty()
  address: string;
}

export class CourierAgenciesResponseDto {
  @ApiProperty({ type: [String] })
  states: string[];

  @ApiProperty({ type: [String] })
  cities: string[];

  @ApiProperty({ type: [CourierAgencyItemDto] })
  agencies: CourierAgencyItemDto[];
}
