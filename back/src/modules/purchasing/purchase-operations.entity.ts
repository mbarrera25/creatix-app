import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryColumn,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export enum PurchaseReceptionRecordStatus {
  POSTED = 'POSTED',
  REVERSED = 'REVERSED',
}

@Entity('purchase_order_allocations')
export class PurchaseOrderAllocation {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  tenantId: string;

  @Column('uuid')
  purchaseId: string;

  @Column('uuid')
  purchaseLineId: string;

  @Column('uuid')
  orderId: string;

  @Column({ type: 'uuid', nullable: true })
  orderLineId: string | null;

  @Column({ type: 'numeric', precision: 18, scale: 4 })
  quantity: string;

  @Column({ type: 'numeric', precision: 18, scale: 4, nullable: true })
  baseQuantity: string | null;

  @Column({ type: 'numeric', precision: 18, scale: 2 })
  allocatedAmount: string;

  @Column({ type: 'numeric', precision: 18, scale: 2, nullable: true })
  baseAllocatedAmount: string | null;

  @Column({ type: 'varchar', length: 10 })
  currencyCode: string;

  @Column({ type: 'varchar', length: 10, nullable: true })
  baseCurrencyCode: string | null;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column('uuid')
  createdByUserId: string;

  @Column('uuid')
  updatedByUserId: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}

@Entity('purchase_reception_sequences')
export class PurchaseReceptionSequence {
  @PrimaryColumn('uuid')
  tenantId: string;

  @Column({ type: 'varchar', length: 10, default: 'REC' })
  prefix: string;

  @Column({ type: 'integer', default: 0 })
  lastNumber: number;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}

@Entity('purchase_receptions')
export class PurchaseReception {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  tenantId: string;

  @Column('uuid')
  purchaseId: string;

  @Column({ type: 'varchar', length: 30 })
  receptionNumber: string;

  @Column('uuid')
  warehouseId: string;

  @Column({ type: 'uuid', nullable: true })
  locationId: string | null;

  @Column({ type: 'varchar', length: 120 })
  warehouseNameSnapshot: string;

  @Column({ type: 'date' })
  receptionDate: string;

  @Column({ type: 'varchar', length: 120, nullable: true })
  reference: string | null;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({
    type: 'varchar',
    length: 20,
    default: PurchaseReceptionRecordStatus.POSTED,
  })
  status: PurchaseReceptionRecordStatus;

  @Column({ type: 'uuid', nullable: true })
  inventoryMovementId: string | null;

  @Column({ type: 'varchar', length: 30, nullable: true })
  inventoryMovementNumber: string | null;

  @Column({ type: 'uuid', nullable: true })
  reversalMovementId: string | null;

  @Column({ type: 'varchar', length: 30, nullable: true })
  reversalMovementNumber: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  idempotencyKey: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  reversedAt: Date | null;

  @Column({ type: 'uuid', nullable: true })
  reversedByUserId: string | null;

  @Column({ type: 'text', nullable: true })
  reversalReason: string | null;

  @Column('uuid')
  createdByUserId: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}

@Entity('purchase_reception_lines')
export class PurchaseReceptionLine {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  tenantId: string;

  @Column('uuid')
  receptionId: string;

  @Column('uuid')
  purchaseLineId: string;

  @Column({ type: 'uuid', nullable: true })
  productId: string | null;

  @Column({ type: 'uuid', nullable: true })
  variantId: string | null;

  @Column({ type: 'varchar', length: 240 })
  descriptionSnapshot: string;

  @Column({ type: 'varchar', length: 240, nullable: true })
  variantLabelSnapshot: string | null;

  @Column({ type: 'uuid', nullable: true })
  unitOfMeasureId: string | null;

  @Column({ type: 'varchar', length: 30, default: 'ud' })
  unitSymbolSnapshot: string;

  @Column({ type: 'numeric', precision: 18, scale: 4 })
  quantity: string;

  @Column({ default: false })
  generatedStock: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
