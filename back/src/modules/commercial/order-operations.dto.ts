import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { ClientDeliverySnapshotDto } from './client.dto';
import {
  OrderDeliveryStatus,
  OrderPaymentMethod,
  OrderPaymentRecordStatus,
} from './order-operations.entity';
import { OrderProductionStatus } from './order.entity';

export const MAX_DELIVERY_EVIDENCE_BYTES = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_DELIVERY_EVIDENCE_MIMES = new Set<string>([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
]);

export class RecordOrderPaymentDto {
  @ApiProperty({ enum: OrderPaymentMethod })
  @IsEnum(OrderPaymentMethod)
  paymentMethod: OrderPaymentMethod;

  @ApiProperty()
  @IsUUID('4')
  currencyId: string;

  @ApiProperty({ example: '25.00' })
  @Transform(({ value }) =>
    value === undefined || value === null ? '' : String(value),
  )
  @IsString()
  @MaxLength(32)
  amount: string;

  @ApiPropertyOptional({
    description:
      'Tasa histórica manual para convertir moneda del pago -> moneda del pedido (si se omite, se resuelve automáticamente con ExchangeRatesService)',
    nullable: true,
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @Transform(({ value }) =>
    value === undefined || value === null ? null : String(value),
  )
  @IsString()
  @MaxLength(32)
  exchangeRateToOrder?: string | null;

  @ApiPropertyOptional({
    description: 'Tasa histórica manual opcional hacia VES para equivalencia',
    nullable: true,
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @Transform(({ value }) =>
    value === undefined || value === null ? null : String(value),
  )
  @IsString()
  @MaxLength(32)
  vesExchangeRate?: string | null;

  @ApiPropertyOptional({ example: '00492817', nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(120)
  reference?: string | null;

  @ApiPropertyOptional({ example: '2026-12-16' })
  @IsOptional()
  @IsDateString()
  paymentDate?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(500)
  notes?: string | null;
}

export class ReverseOrderPaymentDto {
  @ApiProperty({ example: 'Transferencia rechazada por el banco' })
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason: string;
}

export class UpdateOrderProductionStatusDto {
  @ApiProperty({ enum: OrderProductionStatus })
  @IsEnum(OrderProductionStatus)
  productionStatus: OrderProductionStatus;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(300)
  notes?: string | null;
}

export class CancelOrderDto {
  @ApiProperty()
  @IsUUID('4')
  reasonId: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(500)
  observations?: string | null;
}

export class OrderDeliveryLineInputDto {
  @ApiProperty()
  @IsUUID('4')
  orderLineId: string;

  @ApiProperty({ example: '1' })
  @Transform(({ value }) =>
    value === undefined || value === null ? '' : String(value),
  )
  @IsString()
  @MaxLength(32)
  quantity: string;
}

export class RecordOrderDeliveryDto {
  @ApiPropertyOptional({
    enum: OrderDeliveryStatus,
    default: OrderDeliveryStatus.DELIVERED,
  })
  @IsOptional()
  @IsEnum(OrderDeliveryStatus)
  status?: OrderDeliveryStatus;

  @ApiPropertyOptional({ example: '2026-12-18', nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsDateString()
  scheduledDate?: string | null;

  @ApiPropertyOptional({ example: '2026-12-18', nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsDateString()
  actualDeliveryDate?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(120)
  trackingNumber?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(80)
  courierAgency?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsUUID('4')
  logisticsResponsibleUserId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(140)
  receivedByName?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(500)
  notes?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsString()
  @MaxLength(80)
  idempotencyKey?: string | null;

  @ApiProperty({ type: [OrderDeliveryLineInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => OrderDeliveryLineInputDto)
  lines: OrderDeliveryLineInputDto[];
}

export class UpdateOrderDeliveryStatusDto {
  @ApiProperty({ enum: OrderDeliveryStatus })
  @IsEnum(OrderDeliveryStatus)
  status: OrderDeliveryStatus;

  @ApiPropertyOptional({ example: '2026-12-18', nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsDateString()
  actualDeliveryDate?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(120)
  trackingNumber?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(140)
  receivedByName?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(500)
  notes?: string | null;
}

export class OrderCancellationReasonOptionDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  code: string;

  @ApiProperty()
  requiresObservations: boolean;
}

export class OrderPaymentResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  orderId: string;

  @ApiProperty({ enum: OrderPaymentMethod })
  paymentMethod: OrderPaymentMethod;

  @ApiProperty()
  currencyId: string;

  @ApiProperty()
  currencyCode: string;

  @ApiProperty()
  amount: string;

  @ApiPropertyOptional({ nullable: true })
  exchangeRateId: string | null;

  @ApiProperty()
  exchangeRateToOrder: string;

  @ApiProperty()
  orderCurrencyAmount: string;

  @ApiPropertyOptional({ nullable: true })
  vesExchangeRate: string | null;

  @ApiPropertyOptional({ nullable: true })
  vesEquivalentAmount: string | null;

  @ApiPropertyOptional({ nullable: true })
  reference: string | null;

  @ApiProperty()
  paymentDate: string;

  @ApiPropertyOptional({ nullable: true })
  notes: string | null;

  @ApiProperty({ enum: OrderPaymentRecordStatus })
  status: OrderPaymentRecordStatus;

  @ApiProperty()
  recordedByUserId: string;

  @ApiProperty()
  recordedByName: string;

  @ApiPropertyOptional({ nullable: true })
  reversedAt: Date | null;

  @ApiPropertyOptional({ nullable: true })
  reversedByUserId: string | null;

  @ApiPropertyOptional({ nullable: true })
  reversedByName: string | null;

  @ApiPropertyOptional({ nullable: true })
  reversalReason: string | null;

  @ApiProperty()
  createdAt: Date;
}

export class OrderDeliveryLineResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  orderLineId: string;

  @ApiProperty()
  productNameSnapshot: string;

  @ApiProperty()
  variantLabelSnapshot: string;

  @ApiProperty()
  quantity: string;
}

export class OrderDeliveryResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  orderId: string;

  @ApiProperty()
  deliveryNumber: number;

  @ApiPropertyOptional({ nullable: true })
  deliveryMethodId: string | null;

  @ApiPropertyOptional({ nullable: true })
  deliveryMethodNameSnapshot: string | null;

  @ApiProperty({ type: ClientDeliverySnapshotDto })
  deliverySnapshot: ClientDeliverySnapshotDto;

  @ApiPropertyOptional({ nullable: true })
  scheduledDate: string | null;

  @ApiPropertyOptional({ nullable: true })
  actualDeliveryDate: string | null;

  @ApiProperty({ enum: OrderDeliveryStatus })
  status: OrderDeliveryStatus;

  @ApiPropertyOptional({ nullable: true })
  trackingNumber: string | null;

  @ApiPropertyOptional({ nullable: true })
  courierAgency: string | null;

  @ApiPropertyOptional({ nullable: true })
  logisticsResponsibleUserId: string | null;

  @ApiPropertyOptional({ nullable: true })
  logisticsResponsibleName: string | null;

  @ApiPropertyOptional({ nullable: true })
  receivedByName: string | null;

  @ApiPropertyOptional({ nullable: true })
  notes: string | null;

  @ApiProperty()
  hasEvidence: boolean;

  @ApiPropertyOptional({ nullable: true })
  evidenceFileName: string | null;

  @ApiPropertyOptional({ nullable: true })
  evidenceMimeType: string | null;

  @ApiProperty()
  recordedByUserId: string;

  @ApiProperty()
  recordedByName: string;

  @ApiProperty({ type: [OrderDeliveryLineResponseDto] })
  lines: OrderDeliveryLineResponseDto[];

  @ApiProperty()
  createdAt: Date;
}
