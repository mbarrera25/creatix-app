import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export enum InventoryMovementType {
  ENTRY = 'ENTRY',
  EXIT = 'EXIT',
  REVERSAL = 'REVERSAL',
  OPENING = 'OPENING',
  ADJUSTMENT = 'ADJUSTMENT',
  TRANSFER_OUT = 'TRANSFER_OUT',
  TRANSFER_IN = 'TRANSFER_IN',
  COUNT = 'COUNT',
  CONSUMPTION = 'CONSUMPTION',
}

export enum InventoryMovementStatus {
  DRAFT = 'DRAFT',
  CONFIRMED = 'CONFIRMED',
}

export enum InventoryMovementSource {
  MANUAL = 'MANUAL',
  OPENING = 'OPENING',
  ADJUSTMENT = 'ADJUSTMENT',
  TRANSFER = 'TRANSFER',
  RESERVATION = 'RESERVATION',
  COUNT = 'COUNT',
  CONSUMPTION = 'CONSUMPTION',
  REVERSAL = 'REVERSAL',
  PURCHASE_RECEPTION = 'PURCHASE_RECEPTION',
}

export enum InventoryMovementDirection {
  IN = 'IN',
  OUT = 'OUT',
}

export enum InventoryMovementPrecision {
  REAL = 'REAL',
  ESTIMATED = 'ESTIMATED',
}

export enum InventoryAdjustmentMode {
  DELTA = 'DELTA',
  COUNTED = 'COUNTED',
  PERIODIC_REVIEW = 'PERIODIC_REVIEW',
}

/** Tipos que el usuario puede registrar manualmente desde Inventario > Movimientos. */
export const MANUAL_MOVEMENT_TYPES = [
  InventoryMovementType.ENTRY,
  InventoryMovementType.EXIT,
] as const;

@Entity('inventory_movements')
export class InventoryMovement {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') tenantId: string;
  @Column({ type: 'varchar', length: 20 }) number: string;
  @Column({ type: 'varchar', length: 20 }) type: InventoryMovementType;
  @Column({
    type: 'varchar',
    length: 12,
    default: InventoryMovementStatus.DRAFT,
  })
  status: InventoryMovementStatus;
  @Column({
    type: 'varchar',
    length: 20,
    default: InventoryMovementSource.MANUAL,
  })
  sourceType: InventoryMovementSource;
  @Column({ type: 'uuid', nullable: true }) sourceId: string | null;
  @Column('uuid') warehouseId: string;
  @Column('uuid') locationId: string;
  @Column({ type: 'varchar', length: 60, nullable: true })
  reference: string | null;
  @Column({ type: 'varchar', length: 255 }) reason: string;
  @Column({
    type: 'varchar',
    length: 12,
    default: InventoryMovementPrecision.REAL,
  })
  precision: InventoryMovementPrecision;
  @Column({ type: 'varchar', length: 20, nullable: true })
  adjustmentMode: InventoryAdjustmentMode | null;
  @Column({ type: 'varchar', length: 80, nullable: true })
  consumptionOrigin: string | null;
  @Column({ type: 'uuid', nullable: true }) reversalOfId: string | null;
  @Column({ type: 'varchar', length: 100, nullable: true })
  idempotencyKey: string | null;
  @Column('uuid') createdById: string;
  @Column({ type: 'uuid', nullable: true }) confirmedById: string | null;
  @Column({ type: 'timestamp', nullable: true }) confirmedAt: Date | null;
  @CreateDateColumn() createdAt: Date;
  @UpdateDateColumn() updatedAt: Date;
}

@Entity('inventory_movement_lines')
export class InventoryMovementLine {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') tenantId: string;
  @Column('uuid') movementId: string;
  @Column('int') lineNumber: number;
  @Column('uuid') warehouseId: string;
  @Column('uuid') locationId: string;
  @Column('uuid') productId: string;
  @Column('uuid') variantId: string;
  @Column({ type: 'varchar', length: 3 }) direction: InventoryMovementDirection;
  @Column({ type: 'numeric', precision: 30, scale: 12 }) quantity: string;
  @Column('uuid') unitId: string;
  @Column({ type: 'uuid', nullable: true }) unitEquivalenceId: string | null;
  @Column({ type: 'numeric', precision: 30, scale: 12 }) factor: string;
  @Column({ type: 'numeric', precision: 30, scale: 12 }) baseQuantity: string;
  @Column({ type: 'numeric', precision: 30, scale: 12, default: '0' })
  reservedDelta: string;
  @Column({ type: 'numeric', precision: 30, scale: 12, default: '0' })
  transitDelta: string;
  @Column({ type: 'numeric', precision: 30, scale: 12, nullable: true })
  physicalBefore: string | null;
  @Column({ type: 'numeric', precision: 30, scale: 12, nullable: true })
  physicalAfter: string | null;
  @Column({ type: 'varchar', length: 255, nullable: true }) notes:
    string | null;
  @CreateDateColumn() createdAt: Date;
}
