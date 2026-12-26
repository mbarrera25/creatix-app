import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryColumn,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export enum ExpenseCategory {
  ELECTRICITY = 'ELECTRICITY',
  TRANSPORT = 'TRANSPORT',
  CONSUMABLES = 'CONSUMABLES',
  INK = 'INK',
  PACKAGING = 'PACKAGING',
  EXTERNAL_SERVICES = 'EXTERNAL_SERVICES',
  MAINTENANCE = 'MAINTENANCE',
  ADVERTISING = 'ADVERTISING',
  RENT = 'RENT',
  OTHER = 'OTHER',
}

export enum ExpenseScope {
  GENERAL = 'GENERAL',
  ORDER = 'ORDER',
}

export enum ExpenseStatus {
  POSTED = 'POSTED',
  CANCELLED = 'CANCELLED',
}

export enum PurchasingPaymentMethod {
  CASH = 'CASH',
  TRANSFER = 'TRANSFER',
  PAGO_MOVIL = 'PAGO_MOVIL',
  ZELLE = 'ZELLE',
  BINANCE = 'BINANCE',
  POS = 'POS',
  OTHER = 'OTHER',
}

export enum PurchasePaymentRecordStatus {
  POSTED = 'POSTED',
  REVERSED = 'REVERSED',
}

export enum PaymentRateDirection {
  MULTIPLY = 'MULTIPLY',
  DIVIDE = 'DIVIDE',
}

@Entity('expense_document_sequences')
export class ExpenseDocumentSequence {
  @PrimaryColumn('uuid')
  tenantId: string;

  @Column({ type: 'varchar', length: 10, default: 'GST' })
  prefix: string;

  @Column({ type: 'integer', default: 0 })
  lastNumber: number;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}

@Entity('expenses')
export class Expense {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  tenantId: string;

  @Column({ type: 'varchar', length: 30 })
  expenseNumber: string;

  @Column({ type: 'date' })
  expenseDate: string;

  @Column({ type: 'varchar', length: 200 })
  concept: string;

  @Column({ type: 'varchar', length: 40 })
  category: ExpenseCategory;

  @Column({ type: 'varchar', length: 20, default: ExpenseScope.GENERAL })
  scope: ExpenseScope;

  @Column({ type: 'uuid', nullable: true })
  branchId: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  branchNameSnapshot: string | null;

  @Column({ type: 'uuid', nullable: true })
  supplierId: string | null;

  @Column({ type: 'varchar', length: 160, nullable: true })
  supplierNameSnapshot: string | null;

  @Column({ type: 'uuid', nullable: true })
  orderId: string | null;

  @Column({ type: 'varchar', length: 30, nullable: true })
  orderNumberSnapshot: string | null;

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

  @Column({ type: 'numeric', precision: 18, scale: 2 })
  amount: string;

  @Column({ type: 'numeric', precision: 18, scale: 2, nullable: true })
  baseAmount: string | null;

  @Column({ type: 'varchar', length: 40, nullable: true })
  paymentMethod: PurchasingPaymentMethod | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  receiptReference: string | null;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({ type: 'varchar', length: 20, default: ExpenseStatus.POSTED })
  status: ExpenseStatus;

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

@Entity('purchase_payments')
export class PurchasePayment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  tenantId: string;

  @Column('uuid')
  purchaseId: string;

  @Column('uuid')
  supplierId: string;

  @Column({ type: 'varchar', length: 40 })
  paymentMethod: PurchasingPaymentMethod;

  @Column('uuid')
  currencyId: string;

  @Column({ type: 'varchar', length: 12 })
  currencyCode: string;

  @Column({ type: 'numeric', precision: 18, scale: 2 })
  amount: string;

  @Column({ type: 'varchar', length: 12 })
  purchaseCurrencyCode: string;

  @Column({ type: 'uuid', nullable: true })
  exchangeRateId: string | null;

  @Column({ type: 'numeric', precision: 24, scale: 8, default: '1.00000000' })
  exchangeRateValue: string;

  @Column({
    type: 'varchar',
    length: 12,
    default: PaymentRateDirection.MULTIPLY,
  })
  rateDirection: PaymentRateDirection;

  @Column({ type: 'numeric', precision: 18, scale: 2 })
  purchaseCurrencyAmount: string;

  @Column({ type: 'varchar', length: 12, nullable: true })
  baseCurrencyCode: string | null;

  @Column({ type: 'numeric', precision: 24, scale: 8, nullable: true })
  baseExchangeRate: string | null;

  @Column({ type: 'numeric', precision: 18, scale: 2, nullable: true })
  baseEquivalentAmount: string | null;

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
    length: 20,
    default: PurchasePaymentRecordStatus.POSTED,
  })
  status: PurchasePaymentRecordStatus;

  @Column({ type: 'varchar', length: 100, nullable: true })
  idempotencyKey: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  reversedAt: Date | null;

  @Column({ type: 'uuid', nullable: true })
  reversedByUserId: string | null;

  @Column({ type: 'text', nullable: true })
  reversalReason: string | null;

  @Column('uuid')
  recordedByUserId: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
