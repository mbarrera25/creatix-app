import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { ClientDeliverySnapshotDto } from './client.dto';
import { Order, OrderLine } from './order.entity';

export enum OrderPaymentMethod {
  CASH = 'CASH',
  TRANSFER = 'TRANSFER',
  PAGO_MOVIL = 'PAGO_MOVIL',
  ZELLE = 'ZELLE',
  BINANCE = 'BINANCE',
  POS = 'POS',
  OTHER = 'OTHER',
}

export enum OrderPaymentRecordStatus {
  POSTED = 'POSTED',
  REVERSED = 'REVERSED',
}

export enum OrderDeliveryStatus {
  SCHEDULED = 'SCHEDULED',
  IN_TRANSIT = 'IN_TRANSIT',
  DELIVERED = 'DELIVERED',
  FAILED = 'FAILED',
}

@Entity('order_payments')
@Index('IDX_order_payments_order', ['tenantId', 'orderId'])
export class OrderPayment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  tenantId: string;

  @Column({ type: 'uuid' })
  orderId: string;

  @Column({ type: 'varchar', length: 40 })
  paymentMethod: OrderPaymentMethod;

  @Column({ type: 'uuid' })
  currencyId: string;

  @Column({ type: 'varchar', length: 12 })
  currencyCode: string;

  @Column({ type: 'numeric', precision: 18, scale: 2 })
  amount: string;

  @Column({ type: 'uuid', nullable: true })
  exchangeRateId: string | null;

  @Column({ type: 'numeric', precision: 24, scale: 8, default: '1.00000000' })
  exchangeRateToOrder: string;

  @Column({ type: 'numeric', precision: 18, scale: 2 })
  orderCurrencyAmount: string;

  @Column({ type: 'numeric', precision: 24, scale: 8, nullable: true })
  vesExchangeRate: string | null;

  @Column({ type: 'numeric', precision: 18, scale: 2, nullable: true })
  vesEquivalentAmount: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  reference: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  normalizedReference: string | null;

  @Column({ type: 'date' })
  paymentDate: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  notes: string | null;

  @Column({
    type: 'varchar',
    length: 24,
    default: OrderPaymentRecordStatus.POSTED,
  })
  status: OrderPaymentRecordStatus;

  @Column({ type: 'uuid' })
  recordedByUserId: string;

  @Column({ type: 'timestamptz', nullable: true })
  reversedAt: Date | null;

  @Column({ type: 'uuid', nullable: true })
  reversedByUserId: string | null;

  @Column({ type: 'varchar', length: 300, nullable: true })
  reversalReason: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @ManyToOne(() => Order, { onDelete: 'CASCADE' })
  @JoinColumn([
    { name: 'tenantId', referencedColumnName: 'tenantId' },
    { name: 'orderId', referencedColumnName: 'id' },
  ])
  order?: Order;
}

@Entity('order_deliveries')
@Index('IDX_order_deliveries_order', ['tenantId', 'orderId'])
export class OrderDelivery {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  tenantId: string;

  @Column({ type: 'uuid' })
  orderId: string;

  @Column({ type: 'integer', default: 1 })
  deliveryNumber: number;

  @Column({ type: 'uuid', nullable: true })
  deliveryMethodId: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  deliveryMethodNameSnapshot: string | null;

  @Column({ type: 'jsonb' })
  deliverySnapshot: ClientDeliverySnapshotDto;

  @Column({ type: 'date', nullable: true })
  scheduledDate: string | null;

  @Column({ type: 'date', nullable: true })
  actualDeliveryDate: string | null;

  @Column({
    type: 'varchar',
    length: 24,
    default: OrderDeliveryStatus.DELIVERED,
  })
  status: OrderDeliveryStatus;

  @Column({ type: 'varchar', length: 120, nullable: true })
  trackingNumber: string | null;

  @Column({ type: 'varchar', length: 80, nullable: true })
  courierAgency: string | null;

  @Column({ type: 'uuid', nullable: true })
  logisticsResponsibleUserId: string | null;

  @Column({ type: 'varchar', length: 140, nullable: true })
  logisticsResponsibleName: string | null;

  @Column({ type: 'varchar', length: 140, nullable: true })
  receivedByName: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  notes: string | null;

  @Column({ type: 'varchar', length: 80, nullable: true })
  idempotencyKey: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  evidenceFileName: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  evidenceMimeType: string | null;

  @Column({ type: 'integer', nullable: true })
  evidenceSizeBytes: number | null;

  @Column({ type: 'bytea', nullable: true, select: false })
  evidenceContent: Buffer | null;

  @Column({ type: 'uuid' })
  recordedByUserId: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @ManyToOne(() => Order, { onDelete: 'CASCADE' })
  @JoinColumn([
    { name: 'tenantId', referencedColumnName: 'tenantId' },
    { name: 'orderId', referencedColumnName: 'id' },
  ])
  order?: Order;
}

@Entity('order_delivery_lines')
@Index('IDX_order_delivery_lines_delivery', ['tenantId', 'deliveryId'])
export class OrderDeliveryLine {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  tenantId: string;

  @Column({ type: 'uuid' })
  deliveryId: string;

  @Column({ type: 'uuid' })
  orderLineId: string;

  @Column({ type: 'varchar', length: 140 })
  productNameSnapshot: string;

  @Column({ type: 'varchar', length: 160 })
  variantLabelSnapshot: string;

  @Column({ type: 'numeric', precision: 18, scale: 4 })
  quantity: string;

  @ManyToOne(() => OrderDelivery, { onDelete: 'CASCADE' })
  @JoinColumn([
    { name: 'tenantId', referencedColumnName: 'tenantId' },
    { name: 'deliveryId', referencedColumnName: 'id' },
  ])
  delivery?: OrderDelivery;

  @ManyToOne(() => OrderLine, { onDelete: 'CASCADE' })
  @JoinColumn([
    { name: 'tenantId', referencedColumnName: 'tenantId' },
    { name: 'orderLineId', referencedColumnName: 'id' },
  ])
  orderLine?: OrderLine;
}
