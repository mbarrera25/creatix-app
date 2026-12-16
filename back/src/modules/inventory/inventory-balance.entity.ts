import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export enum InventoryOwnership {
  OWNED = 'OWNED',
}

@Entity('inventory_balances')
@Index('IDX_inventory_balances_tenant_variant', ['tenantId', 'variantId'])
@Index('IDX_inventory_balances_tenant_warehouse', ['tenantId', 'warehouseId'])
@Index('IDX_inventory_balances_tenant_location', ['tenantId', 'locationId'])
export class InventoryBalance {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  tenantId: string;

  @Column({ type: 'uuid' })
  warehouseId: string;

  @Column({ type: 'uuid' })
  locationId: string;

  @Column({ type: 'uuid' })
  variantId: string;

  @Column({ type: 'varchar', length: 16, default: InventoryOwnership.OWNED })
  ownership: InventoryOwnership;

  @Column({ type: 'numeric', precision: 30, scale: 12, default: '0' })
  physicalQuantity: string;

  @Column({ type: 'numeric', precision: 30, scale: 12, default: '0' })
  reservedQuantity: string;

  @Column({ type: 'numeric', precision: 30, scale: 12, default: '0' })
  transitQuantity: string;

  @Column({ type: 'integer', default: 1 })
  version: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
