import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export enum OrderCostClass {
  DIRECT = 'DIRECT',
  INDIRECT = 'INDIRECT',
}

export enum OrderCostType {
  MATERIALS = 'MATERIALS',
  EXTERNAL_SERVICES = 'EXTERNAL_SERVICES',
  LABOR = 'LABOR',
  PACKAGING = 'PACKAGING',
  CONSUMABLES = 'CONSUMABLES',
  STOCK_USAGE = 'STOCK_USAGE',
  INDIRECT_OVERHEAD = 'INDIRECT_OVERHEAD',
  TRANSPORT = 'TRANSPORT',
  OTHER = 'OTHER',
}

export enum OrderCostPrecision {
  REAL = 'REAL',
  ESTIMATED = 'ESTIMATED',
}

export enum OrderCostSourceKind {
  MANUAL = 'MANUAL',
  STOCK_MANUAL = 'STOCK_MANUAL',
}

export enum OrderCostStatus {
  ACTIVE = 'ACTIVE',
  REPLACED = 'REPLACED',
  VOIDED = 'VOIDED',
}

export enum OrderCostReplacementKind {
  MANUAL_COST = 'MANUAL_COST',
  PURCHASE_ALLOCATION = 'PURCHASE_ALLOCATION',
  EXPENSE = 'EXPENSE',
}

@Entity('order_costs')
export class OrderCost {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  tenantId: string;

  @Column('uuid')
  orderId: string;

  @Column({ type: 'uuid', nullable: true })
  orderLineId: string | null;

  @Column({ type: 'varchar', length: 200 })
  concept: string;

  @Column({ type: 'varchar', length: 20 })
  costClass: OrderCostClass;

  @Column({ type: 'varchar', length: 40 })
  costType: OrderCostType;

  @Column({ type: 'varchar', length: 20 })
  precision: OrderCostPrecision;

  @Column({
    type: 'varchar',
    length: 30,
    default: OrderCostSourceKind.MANUAL,
  })
  sourceKind: OrderCostSourceKind;

  @Column({
    type: 'varchar',
    length: 20,
    default: OrderCostStatus.ACTIVE,
  })
  status: OrderCostStatus;

  @Column({ type: 'date' })
  costDate: string;

  @Column('uuid')
  currencyId: string;

  @Column({ type: 'varchar', length: 10 })
  currencyCode: string;

  @Column({ type: 'numeric', precision: 18, scale: 2 })
  amount: string;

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

  @Column({ type: 'numeric', precision: 18, scale: 2, nullable: true })
  baseAmount: string | null;

  @Column({ type: 'varchar', length: 10 })
  orderCurrencyCode: string;

  @Column({ type: 'numeric', precision: 24, scale: 8, nullable: true })
  orderExchangeRateValue: string | null;

  @Column({ type: 'numeric', precision: 18, scale: 2, nullable: true })
  orderCurrencyAmount: string | null;

  @Column({ type: 'varchar', length: 30, nullable: true })
  replacedByKind: OrderCostReplacementKind | null;

  @Column({ type: 'uuid', nullable: true })
  replacedById: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  replacedAt: Date | null;

  @Column({ type: 'uuid', nullable: true })
  replacedByUserId: string | null;

  @Column({ type: 'text', nullable: true })
  replacementNotes: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  voidedAt: Date | null;

  @Column({ type: 'uuid', nullable: true })
  voidedByUserId: string | null;

  @Column({ type: 'text', nullable: true })
  voidReason: string | null;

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
