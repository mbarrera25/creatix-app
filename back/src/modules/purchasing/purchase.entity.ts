import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryColumn,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export enum PurchaseStatus {
  DRAFT = 'DRAFT',
  CONFIRMED = 'CONFIRMED',
  CANCELLED = 'CANCELLED',
}

export enum PurchaseReceptionStatus {
  PENDING = 'PENDING',
  PARTIAL = 'PARTIAL',
  RECEIVED = 'RECEIVED',
  NOT_APPLICABLE = 'NOT_APPLICABLE',
}

export enum PurchasePaymentStatus {
  UNPAID = 'UNPAID',
  PARTIAL = 'PARTIAL',
  PAID = 'PAID',
}

export enum PurchaseDestination {
  INVENTORY = 'INVENTORY',
  ORDER = 'ORDER',
  INTERNAL_CONSUMPTION = 'INTERNAL_CONSUMPTION',
  UNASSIGNED = 'UNASSIGNED',
}

export enum PurchaseLineItemType {
  CATALOG = 'CATALOG',
  FREE = 'FREE',
}

export enum PurchaseLineKind {
  GOOD = 'GOOD',
  SERVICE = 'SERVICE',
}

export enum PurchaseEventType {
  PURCHASE_CREATED = 'PURCHASE_CREATED',
  PURCHASE_UPDATED = 'PURCHASE_UPDATED',
  PURCHASE_CONFIRMED = 'PURCHASE_CONFIRMED',
  PURCHASE_CANCELLED = 'PURCHASE_CANCELLED',
  PURCHASE_ALLOCATIONS_UPDATED = 'PURCHASE_ALLOCATIONS_UPDATED',
  PURCHASE_RECEPTION_CREATED = 'PURCHASE_RECEPTION_CREATED',
  PURCHASE_RECEPTION_REVERSED = 'PURCHASE_RECEPTION_REVERSED',
  PURCHASE_PAYMENT_RECORDED = 'PURCHASE_PAYMENT_RECORDED',
  PURCHASE_PAYMENT_REVERSED = 'PURCHASE_PAYMENT_REVERSED',
}

@Entity('purchase_document_sequences')
export class PurchaseDocumentSequence {
  @PrimaryColumn('uuid')
  tenantId: string;

  @Column({ type: 'varchar', length: 10, default: 'CMP' })
  prefix: string;

  @Column({ type: 'integer', default: 0 })
  lastNumber: number;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}

@Entity('purchases')
export class Purchase {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  tenantId: string;

  @Column({ type: 'varchar', length: 30 })
  purchaseNumber: string;

  @Column('uuid')
  supplierId: string;

  @Column('uuid')
  branchId: string;

  @Column({ type: 'date' })
  purchaseDate: string;

  @Column({ type: 'varchar', length: 120, nullable: true })
  supplierReference: string | null;

  @Column('uuid')
  currencyId: string;

  @Column({ type: 'varchar', length: 10 })
  currencyCode: string;

  @Column({ type: 'uuid', nullable: true })
  baseCurrencyId: string | null;

  @Column({ type: 'varchar', length: 10, nullable: true })
  baseCurrencyCode: string | null;

  @Column({ type: 'uuid', nullable: true })
  exchangeRateId: string | null;

  @Column({ type: 'numeric', precision: 24, scale: 8, nullable: true })
  exchangeRateValue: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  exchangeRateDate: Date | null;

  @Column({ type: 'varchar', length: 40, nullable: true })
  exchangeRateSource: string | null;

  @Column({ type: 'varchar', length: 20, default: PurchaseStatus.DRAFT })
  status: PurchaseStatus;

  @Column({
    type: 'varchar',
    length: 24,
    default: PurchaseReceptionStatus.NOT_APPLICABLE,
  })
  receptionStatus: PurchaseReceptionStatus;

  @Column({
    type: 'varchar',
    length: 20,
    default: PurchasePaymentStatus.UNPAID,
  })
  paymentStatus: PurchasePaymentStatus;

  @Column({
    type: 'varchar',
    length: 24,
    default: PurchaseDestination.INVENTORY,
  })
  defaultDestination: PurchaseDestination;

  @Column({ type: 'numeric', precision: 18, scale: 2, default: '0.00' })
  subtotalAmount: string;

  @Column({ type: 'numeric', precision: 18, scale: 2, default: '0.00' })
  lineDiscountsTotal: string;

  @Column({ type: 'numeric', precision: 18, scale: 2, default: '0.00' })
  purchaseDiscountAmount: string;

  @Column({ type: 'numeric', precision: 18, scale: 2, default: '0.00' })
  discountAmount: string;

  @Column({ type: 'numeric', precision: 18, scale: 2, default: '0.00' })
  totalAmount: string;

  @Column({ type: 'numeric', precision: 18, scale: 2, nullable: true })
  baseTotalAmount: string | null;

  @Column({ type: 'numeric', precision: 18, scale: 2, default: '0.00' })
  paidAmount: string;

  @Column({ type: 'numeric', precision: 18, scale: 2, default: '0.00' })
  balanceAmount: string;

  @Column({ type: 'varchar', length: 160 })
  supplierNameSnapshot: string;

  @Column({ type: 'varchar', length: 60, nullable: true })
  supplierDocumentSnapshot: string | null;

  @Column({ type: 'varchar', length: 120 })
  branchNameSnapshot: string;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  confirmedAt: Date | null;

  @Column({ type: 'uuid', nullable: true })
  confirmedByUserId: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  cancelledAt: Date | null;

  @Column({ type: 'uuid', nullable: true })
  cancelledByUserId: string | null;

  @Column({ type: 'text', nullable: true })
  cancellationReason: string | null;

  @Column('uuid')
  createdByUserId: string;

  @Column('uuid')
  updatedByUserId: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}

@Entity('purchase_lines')
export class PurchaseLine {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  tenantId: string;

  @Column('uuid')
  purchaseId: string;

  @Column({ type: 'integer' })
  lineNumber: number;

  @Column({ type: 'varchar', length: 16 })
  itemType: PurchaseLineItemType;

  @Column({ type: 'varchar', length: 16, default: PurchaseLineKind.GOOD })
  lineKind: PurchaseLineKind;

  @Column({ type: 'uuid', nullable: true })
  productId: string | null;

  @Column({ type: 'uuid', nullable: true })
  variantId: string | null;

  @Column({ type: 'varchar', length: 40, nullable: true })
  productCodeSnapshot: string | null;

  @Column({ type: 'varchar', length: 240 })
  descriptionSnapshot: string;

  @Column({ type: 'varchar', length: 240, nullable: true })
  variantLabelSnapshot: string | null;

  @Column({ type: 'varchar', length: 80, nullable: true })
  skuSnapshot: string | null;

  @Column({ type: 'varchar', length: 20, default: 'NONE' })
  inventoryControlSnapshot: string;

  @Column({ type: 'uuid', nullable: true })
  unitOfMeasureId: string | null;

  @Column({ type: 'varchar', length: 30, default: 'ud' })
  unitSymbolSnapshot: string;

  @Column({ type: 'varchar', length: 80, nullable: true })
  unitNameSnapshot: string | null;

  @Column({ type: 'numeric', precision: 18, scale: 4 })
  quantity: string;

  @Column({ type: 'numeric', precision: 18, scale: 4, default: '0.0000' })
  receivedQuantity: string;

  @Column({ type: 'numeric', precision: 18, scale: 4, default: '0.0000' })
  assignedQuantity: string;

  @Column({ type: 'numeric', precision: 18, scale: 2 })
  unitPrice: string;

  @Column({ type: 'numeric', precision: 18, scale: 2, default: '0.00' })
  lineDiscountAmount: string;

  @Column({ type: 'numeric', precision: 18, scale: 2 })
  lineSubtotal: string;

  @Column({ type: 'numeric', precision: 18, scale: 2, nullable: true })
  baseLineSubtotal: string | null;

  @Column({
    type: 'varchar',
    length: 24,
    default: PurchaseDestination.INVENTORY,
  })
  destination: PurchaseDestination;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}

@Entity('purchase_events')
export class PurchaseEvent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  tenantId: string;

  @Column('uuid')
  purchaseId: string;

  @Column({ type: 'varchar', length: 40 })
  eventType: PurchaseEventType;

  @Column('uuid')
  actorUserId: string;

  @Column({ type: 'text' })
  summary: string;

  @Column({ type: 'jsonb', default: {} })
  metadata: Record<string, unknown>;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
