import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  OrderCostClass,
  OrderCostPrecision,
  OrderCostReplacementKind,
  OrderCostSourceKind,
  OrderCostStatus,
  OrderCostType,
} from './order-cost.entity';
import { PurchaseActorDto } from './purchase.dto';

export type OrderCostOriginType =
  'PURCHASE_ALLOCATION' | 'EXPENSE' | 'MANUAL' | 'STOCK_MANUAL';

export class OrderCostListQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @ApiPropertyOptional({
    enum: ['ALL', 'PURCHASE_ALLOCATION', 'EXPENSE', 'MANUAL', 'STOCK_MANUAL'],
  })
  @IsOptional()
  @IsIn(['ALL', 'PURCHASE_ALLOCATION', 'EXPENSE', 'MANUAL', 'STOCK_MANUAL'])
  origin?:
    'ALL' | 'PURCHASE_ALLOCATION' | 'EXPENSE' | 'MANUAL' | 'STOCK_MANUAL';

  @ApiPropertyOptional({ enum: ['ALL', 'DIRECT', 'INDIRECT'] })
  @IsOptional()
  @IsIn(['ALL', 'DIRECT', 'INDIRECT'])
  costClass?: 'ALL' | 'DIRECT' | 'INDIRECT';

  @ApiPropertyOptional({ enum: ['ALL', 'REAL', 'ESTIMATED'] })
  @IsOptional()
  @IsIn(['ALL', 'REAL', 'ESTIMATED'])
  precision?: 'ALL' | 'REAL' | 'ESTIMATED';

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  includeInactive?: boolean;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Transform(({ value }) => (value ? Number(value) : 1))
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 20, enum: [5, 10, 20, 50] })
  @IsOptional()
  @Transform(({ value }) => (value ? Number(value) : 20))
  @IsIn([5, 10, 20, 50])
  @Max(50)
  pageSize?: number;
}

export class CreateOrderCostDto {
  @ApiProperty({ example: 'Mano de obra planchado y acabado' })
  @IsString()
  @MaxLength(200)
  concept: string;

  @ApiProperty({ enum: OrderCostClass })
  @IsEnum(OrderCostClass)
  costClass: OrderCostClass;

  @ApiProperty({ enum: OrderCostType })
  @IsEnum(OrderCostType)
  costType: OrderCostType;

  @ApiProperty({ enum: OrderCostPrecision })
  @IsEnum(OrderCostPrecision)
  precision: OrderCostPrecision;

  @ApiPropertyOptional({ enum: OrderCostSourceKind })
  @IsOptional()
  @IsEnum(OrderCostSourceKind)
  sourceKind?: OrderCostSourceKind;

  @ApiPropertyOptional({ example: '2026-12-19' })
  @IsOptional()
  @IsString()
  costDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  orderLineId?: string | null;

  @ApiProperty()
  @IsUUID()
  currencyId: string;

  @ApiProperty({ example: '5.00' })
  @IsString()
  amount: string;

  @ApiPropertyOptional({
    description:
      'Tasa manual hacia la moneda base de la empresa (si se sobrescribe la vigente).',
  })
  @IsOptional()
  @IsString()
  exchangeRateValue?: string | null;

  @ApiPropertyOptional({
    description:
      'Tasa manual opcional hacia la moneda del pedido (solo si difieren y no existe tasa automática).',
  })
  @IsOptional()
  @IsString()
  orderExchangeRateValue?: string | null;

  @ApiPropertyOptional({
    description:
      'ID de un costo ESTIMADO activo del mismo pedido que este costo REAL sustituye sin doble cómputo.',
  })
  @IsOptional()
  @IsUUID()
  replaceEstimatedCostId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1500)
  notes?: string | null;
}

export class UpdateOrderCostDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  concept?: string;

  @ApiPropertyOptional({ enum: OrderCostClass })
  @IsOptional()
  @IsEnum(OrderCostClass)
  costClass?: OrderCostClass;

  @ApiPropertyOptional({ enum: OrderCostType })
  @IsOptional()
  @IsEnum(OrderCostType)
  costType?: OrderCostType;

  @ApiPropertyOptional({ enum: OrderCostPrecision })
  @IsOptional()
  @IsEnum(OrderCostPrecision)
  precision?: OrderCostPrecision;

  @ApiPropertyOptional({ enum: OrderCostSourceKind })
  @IsOptional()
  @IsEnum(OrderCostSourceKind)
  sourceKind?: OrderCostSourceKind;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  costDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  orderLineId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  currencyId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  amount?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  exchangeRateValue?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  orderExchangeRateValue?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1500)
  notes?: string | null;
}

export class ReplaceOrderCostDto {
  @ApiProperty({ enum: OrderCostReplacementKind })
  @IsEnum(OrderCostReplacementKind)
  replacementKind: OrderCostReplacementKind;

  @ApiPropertyOptional({
    description:
      'ID de la compra asignada (allocationId), gasto directo (expenseId) o costo real manual existente.',
  })
  @IsOptional()
  @IsUUID()
  replacementId?: string | null;

  @ApiPropertyOptional({
    description:
      'Si replacementKind = MANUAL_COST y no se pasa replacementId, crea un nuevo costo real manual en la misma transacción.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  concept?: string;

  @ApiPropertyOptional({ enum: OrderCostClass })
  @IsOptional()
  @IsEnum(OrderCostClass)
  costClass?: OrderCostClass;

  @ApiPropertyOptional({ enum: OrderCostType })
  @IsOptional()
  @IsEnum(OrderCostType)
  costType?: OrderCostType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  currencyId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  amount?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  costDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  exchangeRateValue?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  orderExchangeRateValue?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string | null;
}

export class VoidOrderCostDto {
  @ApiProperty({ example: 'Duplicado por error de digitación' })
  @IsString()
  @MaxLength(500)
  reason: string;
}

export class ResolveOrderCostRateQueryDto {
  @ApiProperty()
  @IsUUID()
  currencyId: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  costDate?: string;
}

export class OrderCostItemDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  origin: OrderCostOriginType;

  @ApiProperty()
  originLabel: string;

  @ApiPropertyOptional()
  referenceNumber: string | null;

  @ApiPropertyOptional()
  referenceId: string | null;

  @ApiPropertyOptional()
  referenceRoute: string | null;

  @ApiProperty()
  concept: string;

  @ApiPropertyOptional()
  orderLineId: string | null;

  @ApiPropertyOptional()
  orderLineLabel: string | null;

  @ApiProperty({ enum: OrderCostClass })
  costClass: OrderCostClass;

  @ApiProperty({ enum: OrderCostType })
  costType: OrderCostType;

  @ApiProperty({ enum: OrderCostPrecision })
  precision: OrderCostPrecision;

  @ApiProperty({ enum: OrderCostStatus })
  status: OrderCostStatus;

  @ApiProperty()
  costDate: string;

  @ApiProperty()
  currencyId: string;

  @ApiProperty()
  currencyCode: string;

  @ApiProperty()
  amount: string;

  @ApiPropertyOptional()
  exchangeRateValue: string | null;

  @ApiPropertyOptional()
  exchangeRateDate: string | null;

  @ApiPropertyOptional()
  exchangeRateSource: string | null;

  @ApiPropertyOptional()
  baseCurrencyCode: string | null;

  @ApiPropertyOptional()
  baseAmount: string | null;

  @ApiProperty()
  orderCurrencyCode: string;

  @ApiPropertyOptional()
  orderExchangeRateValue: string | null;

  @ApiPropertyOptional()
  orderCurrencyAmount: string | null;

  @ApiProperty()
  editable: boolean;

  @ApiPropertyOptional()
  replacedByKind: OrderCostReplacementKind | null;

  @ApiPropertyOptional()
  replacedById: string | null;

  @ApiPropertyOptional()
  replacedByLabel: string | null;

  @ApiPropertyOptional()
  replacedAt: string | null;

  @ApiPropertyOptional()
  replacementNotes: string | null;

  @ApiPropertyOptional()
  voidedAt: string | null;

  @ApiPropertyOptional()
  voidReason: string | null;

  @ApiPropertyOptional()
  notes: string | null;

  @ApiPropertyOptional()
  createdBy: PurchaseActorDto | null;

  @ApiProperty()
  createdAt: string;
}

export class OrderCostCurrencyTotalsDto {
  @ApiProperty()
  currencyCode: string;

  @ApiProperty()
  totalAmount: string;

  @ApiProperty()
  realAmount: string;

  @ApiProperty()
  estimatedAmount: string;

  @ApiProperty()
  directAmount: string;

  @ApiProperty()
  indirectAmount: string;

  @ApiProperty()
  unconvertedCount: number;
}

export class OrderCostSummaryDto {
  @ApiProperty()
  activeCount: number;

  @ApiProperty()
  realCount: number;

  @ApiProperty()
  estimatedCount: number;

  @ApiProperty()
  directCount: number;

  @ApiProperty()
  indirectCount: number;

  @ApiProperty()
  replacedCount: number;

  @ApiProperty()
  voidedCount: number;

  @ApiProperty()
  hasEstimatedCosts: boolean;

  @ApiProperty({ type: [OrderCostCurrencyTotalsDto] })
  totalsByCurrency: OrderCostCurrencyTotalsDto[];

  @ApiProperty({ type: OrderCostCurrencyTotalsDto })
  orderCurrencyTotals: OrderCostCurrencyTotalsDto;

  @ApiPropertyOptional({ type: OrderCostCurrencyTotalsDto })
  baseCurrencyTotals: OrderCostCurrencyTotalsDto | null;
}

export class OrderCostReplaceableEstimateDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  concept: string;

  @ApiProperty()
  currencyCode: string;

  @ApiProperty()
  amount: string;

  @ApiPropertyOptional()
  orderCurrencyAmount: string | null;
}

export class OrderCostRealSourceOptionDto {
  @ApiProperty({ enum: ['PURCHASE_ALLOCATION', 'EXPENSE'] })
  kind: 'PURCHASE_ALLOCATION' | 'EXPENSE';

  @ApiProperty()
  id: string;

  @ApiProperty()
  label: string;

  @ApiProperty()
  currencyCode: string;

  @ApiProperty()
  amount: string;
}

export class OrderCostCurrencyOptionDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  code: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  symbol: string;

  @ApiProperty()
  isBase: boolean;

  @ApiProperty()
  isOrderCurrency: boolean;

  @ApiPropertyOptional()
  latestRateToBase: string | null;

  @ApiPropertyOptional()
  latestRateDate: string | null;

  @ApiPropertyOptional()
  latestRateSource: string | null;
}

export class OrderCostsWorkspaceDto {
  @ApiProperty()
  order: {
    id: string;
    orderNumber: string;
    status: string;
    orderDate: string;
    currencyId: string;
    currencyCode: string;
    totalAmount: string;
    baseCurrencyCode: string | null;
    baseTotalAmount: string | null;
    exchangeRateValue: string | null;
    lines: {
      id: string;
      lineNumber: number;
      label: string;
      quantity: string;
    }[];
  };

  @ApiProperty()
  canManage: boolean;

  @ApiProperty({ type: OrderCostSummaryDto })
  summary: OrderCostSummaryDto;

  @ApiProperty({ type: [OrderCostItemDto] })
  items: OrderCostItemDto[];

  @ApiProperty()
  total: number;

  @ApiProperty()
  page: number;

  @ApiProperty()
  pageSize: number;

  @ApiProperty()
  totalPages: number;

  @ApiProperty({ type: [OrderCostReplaceableEstimateDto] })
  replaceableEstimates: OrderCostReplaceableEstimateDto[];

  @ApiProperty({ type: [OrderCostRealSourceOptionDto] })
  realSourceOptions: OrderCostRealSourceOptionDto[];

  @ApiProperty({ type: [OrderCostCurrencyOptionDto] })
  currencies: OrderCostCurrencyOptionDto[];
}

export class ResolvedOrderCostRateDto {
  @ApiPropertyOptional()
  baseCurrencyCode: string | null;

  @ApiPropertyOptional()
  exchangeRateValue: string | null;

  @ApiPropertyOptional()
  exchangeRateDate: string | null;

  @ApiPropertyOptional()
  exchangeRateSource: string | null;

  @ApiProperty()
  orderCurrencyCode: string;

  @ApiPropertyOptional()
  orderExchangeRateValue: string | null;
}

export type ProfitabilityCompletenessStatus =
  'CONFIRMED' | 'PROVISIONAL' | 'NO_COSTS' | 'INCOMPLETE_CONVERSION';

export type ProfitabilityMarginStatus =
  'POSITIVE' | 'BREAK_EVEN' | 'NEGATIVE' | 'INCOMPLETE' | 'NOT_APPLICABLE';

export class OrderProfitabilityQueryDto {
  @ApiPropertyOptional({ enum: ['ORDER', 'BASE'], default: 'ORDER' })
  @IsOptional()
  @IsIn(['ORDER', 'BASE'])
  analysisCurrency?: 'ORDER' | 'BASE';
}

export class OrderProfitabilityBreakdownItemDto {
  @ApiProperty()
  key: string;

  @ApiProperty()
  label: string;

  @ApiProperty()
  count: number;

  @ApiProperty()
  amount: string;

  @ApiProperty()
  realAmount: string;

  @ApiProperty()
  estimatedAmount: string;

  @ApiPropertyOptional()
  shareOfSalePercent: string | null;
}

export class OrderProfitabilityConversionTraceDto {
  @ApiProperty()
  label: string;

  @ApiProperty()
  sourceCurrencyCode: string;

  @ApiProperty()
  targetCurrencyCode: string;

  @ApiPropertyOptional()
  rateValue: string | null;

  @ApiPropertyOptional()
  rateDate: string | null;

  @ApiPropertyOptional()
  rateSource: string | null;
}

export class OrderProfitabilityDto {
  @ApiProperty()
  orderId: string;

  @ApiProperty()
  orderNumber: string;

  @ApiProperty()
  orderStatus: string;

  @ApiProperty()
  orderDate: string;

  @ApiProperty()
  linesCount: number;

  @ApiProperty()
  totalUnits: string;

  @ApiProperty()
  analysisCurrencyMode: 'ORDER' | 'BASE';

  @ApiProperty()
  analysisCurrencyCode: string;

  @ApiProperty()
  orderCurrencyCode: string;

  @ApiPropertyOptional()
  baseCurrencyCode: string | null;

  @ApiProperty()
  canAnalyzeInBaseCurrency: boolean;

  @ApiProperty({
    enum: ['CONFIRMED', 'PROVISIONAL', 'NO_COSTS', 'INCOMPLETE_CONVERSION'],
  })
  completenessStatus: ProfitabilityCompletenessStatus;

  @ApiProperty()
  isProvisional: boolean;

  @ApiPropertyOptional()
  statusNotice: string | null;

  // Separación explícita: Ingresos (Venta) vs Cobros (Flujo de caja)
  @ApiProperty()
  grossSubtotalAmount: string;

  @ApiProperty()
  discountAmount: string;

  @ApiProperty()
  netSaleAmount: string;

  @ApiProperty()
  collectedAmount: string;

  @ApiProperty()
  clientBalanceAmount: string;

  @ApiProperty()
  postedPaymentsCount: number;

  // Costos autoritativos (solo activos; excluye sustituidos y anulados)
  @ApiProperty()
  activeCostsCount: number;

  @ApiProperty()
  realCostsCount: number;

  @ApiProperty()
  estimatedCostsCount: number;

  @ApiProperty()
  replacedCostsCount: number;

  @ApiProperty()
  unconvertedCostsCount: number;

  @ApiProperty()
  realCostAmount: string;

  @ApiProperty()
  estimatedCostAmount: string;

  @ApiProperty()
  directCostAmount: string;

  @ApiProperty()
  indirectCostAmount: string;

  @ApiPropertyOptional()
  totalCostAmount: string | null;

  // Resultado de rentabilidad
  @ApiPropertyOptional()
  profitAmount: string | null;

  @ApiPropertyOptional()
  marginPercent: string | null;

  @ApiProperty()
  marginApplicable: boolean;

  @ApiProperty()
  marginLabel: string;

  @ApiProperty({
    enum: [
      'POSITIVE',
      'BREAK_EVEN',
      'NEGATIVE',
      'INCOMPLETE',
      'NOT_APPLICABLE',
    ],
  })
  marginStatus: ProfitabilityMarginStatus;

  // Barra visual de composición (sobre venta neta cuando aplica)
  @ApiPropertyOptional()
  realCostSharePercent: string | null;

  @ApiPropertyOptional()
  estimatedCostSharePercent: string | null;

  @ApiPropertyOptional()
  profitSharePercent: string | null;

  @ApiProperty({ type: [OrderProfitabilityBreakdownItemDto] })
  breakdownByType: OrderProfitabilityBreakdownItemDto[];

  @ApiProperty({ type: [OrderProfitabilityBreakdownItemDto] })
  breakdownByOrigin: OrderProfitabilityBreakdownItemDto[];

  @ApiProperty({ type: [OrderCostCurrencyTotalsDto] })
  totalsByOriginalCurrency: OrderCostCurrencyTotalsDto[];

  @ApiProperty({ type: [OrderProfitabilityConversionTraceDto] })
  conversionTrace: OrderProfitabilityConversionTraceDto[];
}
