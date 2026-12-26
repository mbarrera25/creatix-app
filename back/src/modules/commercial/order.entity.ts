import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { ClientDeliverySnapshotDto } from './client.dto';

export enum OrderStatus {
  DRAFT = 'DRAFT',
  CONFIRMED = 'CONFIRMED',
  DELIVERED = 'DELIVERED',
  CANCELLED = 'CANCELLED',
}

export enum OrderPaymentStatus {
  UNPAID = 'UNPAID',
  PARTIAL = 'PARTIAL',
  PAID = 'PAID',
  REFUNDED = 'REFUNDED',
}

export enum OrderProductionStatus {
  PENDING = 'PENDING',
  IN_DESIGN = 'IN_DESIGN',
  IN_PRODUCTION = 'IN_PRODUCTION',
  READY = 'READY',
  NOT_APPLICABLE = 'NOT_APPLICABLE',
}

export enum OrderEventType {
  ORDER_CREATED = 'ORDER_CREATED',
  ORDER_UPDATED = 'ORDER_UPDATED',
  ORDER_CONFIRMED = 'ORDER_CONFIRMED',
  ORDER_OWNER_REASSIGNED = 'ORDER_OWNER_REASSIGNED',
  ORDER_STATUS_CHANGED = 'ORDER_STATUS_CHANGED',
  ORDER_CANCELLED = 'ORDER_CANCELLED',
  ORDER_PAYMENT_RECORDED = 'ORDER_PAYMENT_RECORDED',
  ORDER_PAYMENT_REVERSED = 'ORDER_PAYMENT_REVERSED',
  ORDER_DELIVERY_RECORDED = 'ORDER_DELIVERY_RECORDED',
}

export interface OrderDeliveryMethodSnapshot {
  id: string;
  name: string;
  code: string;
  requiresAddress: boolean;
  requiresDate: boolean;
  allowsAdditionalCost: boolean;
  requiresTracking: boolean;
}

@Entity('order_document_sequences')
export class OrderDocumentSequence {
  @PrimaryColumn('uuid')
  tenantId: string;

  @Column({ type: 'varchar', length: 12, default: 'PED' })
  prefix: string;

  @Column({ type: 'integer', default: 0 })
  lastNumber: number;

  @UpdateDateColumn()
  updatedAt: Date;
}

@Entity('orders')
@Index('IDX_orders_tenant_status', ['tenantId', 'status'])
@Index('IDX_orders_tenant_owner', ['tenantId', 'ownerUserId'])
@Index('IDX_orders_tenant_client', ['tenantId', 'clientId'])
export class Order {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  tenantId: string;

  @Column({ type: 'varchar', length: 32 })
  orderNumber: string;

  @Column({ type: 'uuid' })
  clientId: string;

  @Column({ type: 'uuid' })
  branchId: string;

  @Column({ type: 'uuid', nullable: true })
  campaignId: string | null;

  @Column({ type: 'uuid', nullable: true })
  salesChannelId: string | null;

  @Column({ type: 'uuid', nullable: true })
  deliveryMethodId: string | null;

  @Column({ type: 'uuid' })
  currencyId: string;

  @Column({ type: 'varchar', length: 12 })
  currencyCode: string;

  @Column({ type: 'date' })
  orderDate: string;

  @Column({ type: 'date', nullable: true })
  estimatedDeliveryDate: string | null;

  @Column({ type: 'varchar', length: 24, default: OrderStatus.DRAFT })
  status: OrderStatus;

  @Column({ type: 'varchar', length: 24, default: OrderPaymentStatus.UNPAID })
  paymentStatus: OrderPaymentStatus;

  @Column({
    type: 'varchar',
    length: 24,
    default: OrderProductionStatus.PENDING,
  })
  productionStatus: OrderProductionStatus;

  @Column({ type: 'uuid', nullable: true })
  deliveryAddressId: string | null;

  @Column({ type: 'uuid', nullable: true })
  deliveryContactId: string | null;

  @Column({ type: 'jsonb', nullable: true })
  deliveryMethodSnapshot: OrderDeliveryMethodSnapshot | null;

  @Column({ type: 'jsonb' })
  deliverySnapshot: ClientDeliverySnapshotDto;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({ type: 'numeric', precision: 18, scale: 2, default: '0.00' })
  subtotalAmount: string;

  @Column({ type: 'numeric', precision: 18, scale: 2, default: '0.00' })
  lineDiscountsTotal: string;

  @Column({ type: 'numeric', precision: 18, scale: 2, default: '0.00' })
  orderDiscountAmount: string;

  @Column({ type: 'numeric', precision: 18, scale: 2, default: '0.00' })
  discountAmount: string;

  @Column({ type: 'numeric', precision: 18, scale: 2, default: '0.00' })
  totalAmount: string;

  @Column({ type: 'numeric', precision: 18, scale: 2, default: '0.00' })
  paidAmount: string;

  @Column({ type: 'numeric', precision: 18, scale: 2, default: '0.00' })
  balanceAmount: string;

  @Column({ type: 'uuid', nullable: true })
  baseCurrencyId: string | null;

  @Column({ type: 'varchar', length: 12, nullable: true })
  baseCurrencyCode: string | null;

  @Column({ type: 'uuid', nullable: true })
  exchangeRateId: string | null;

  @Column({ type: 'numeric', precision: 24, scale: 8, nullable: true })
  exchangeRateValue: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  exchangeRateDate: Date | null;

  @Column({ type: 'varchar', length: 40, nullable: true })
  exchangeRateSource: string | null;

  @Column({ type: 'numeric', precision: 18, scale: 2, nullable: true })
  baseTotalAmount: string | null;

  @Column({ type: 'uuid' })
  createdByUserId: string;

  @Column({ type: 'uuid' })
  ownerUserId: string;

  @Column({ type: 'uuid' })
  updatedByUserId: string;

  @Column({ type: 'timestamp', nullable: true })
  confirmedAt: Date | null;

  @Column({ type: 'uuid', nullable: true })
  confirmedByUserId: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  cancelledAt: Date | null;

  @Column({ type: 'uuid', nullable: true })
  cancelledByUserId: string | null;

  @Column({ type: 'uuid', nullable: true })
  cancellationReasonId: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  cancellationReasonNameSnapshot: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  cancellationObservations: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  deliveredAt: Date | null;

  @Column({ type: 'uuid', nullable: true })
  deliveredByUserId: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}

@Entity('order_lines')
@Index('IDX_order_lines_tenant_order', ['tenantId', 'orderId'])
@Index('IDX_order_lines_tenant_variant', ['tenantId', 'variantId'])
export class OrderLine {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  tenantId: string;

  @Column({ type: 'uuid' })
  orderId: string;

  @ManyToOne(() => Order, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'orderId', referencedColumnName: 'id' })
  order?: Order;

  @Column({ type: 'integer' })
  lineNumber: number;

  @Column({ type: 'uuid' })
  productId: string;

  @Column({ type: 'uuid' })
  variantId: string;

  @Column({ type: 'varchar', length: 30 })
  productCodeSnapshot: string;

  @Column({ type: 'varchar', length: 120 })
  productNameSnapshot: string;

  @Column({ type: 'varchar', length: 255 })
  variantLabelSnapshot: string;

  @Column({ type: 'varchar', length: 80, nullable: true })
  skuSnapshot: string | null;

  @Column({ type: 'varchar', length: 20 })
  productTypeSnapshot: string;

  @Column({ type: 'varchar', length: 20 })
  inventoryControlSnapshot: string;

  @Column({ type: 'boolean', default: false })
  isCustomizable: boolean;

  @Column({ type: 'boolean', default: false })
  requiresCustomization: boolean;

  @Column({ type: 'numeric', precision: 18, scale: 4 })
  quantity: string;

  @Column({ type: 'numeric', precision: 18, scale: 2 })
  unitPrice: string;

  @Column({ type: 'numeric', precision: 18, scale: 2, default: '0.00' })
  lineDiscountAmount: string;

  @Column({ type: 'numeric', precision: 18, scale: 2 })
  lineSubtotal: string;

  @Column({ type: 'numeric', precision: 18, scale: 4, default: '0' })
  deliveredQuantity: string;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}

@Entity('order_events')
@Index('IDX_order_events_tenant_order', ['tenantId', 'orderId'])
export class OrderEvent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  tenantId: string;

  @Column({ type: 'uuid' })
  orderId: string;

  @Column({ type: 'varchar', length: 40 })
  eventType: OrderEventType;

  @Column({ type: 'uuid' })
  actorUserId: string;

  @Column({ type: 'uuid', nullable: true })
  previousOwnerUserId: string | null;

  @Column({ type: 'uuid', nullable: true })
  newOwnerUserId: string | null;

  @Column({ type: 'varchar', length: 255 })
  summary: string;

  @Column({ type: 'jsonb', nullable: true })
  metadata: Record<string, unknown> | null;

  @CreateDateColumn()
  createdAt: Date;
}
