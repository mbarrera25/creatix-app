import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export enum ProductType {
  RAW_MATERIAL = 'RAW_MATERIAL',
  SUPPLY = 'SUPPLY',
  BASE = 'BASE',
  FINISHED = 'FINISHED',
  KIT = 'KIT',
  SERVICE = 'SERVICE',
}

export enum InventoryControl {
  EXACT = 'EXACT',
  ESTIMATED = 'ESTIMATED',
  PERIODIC = 'PERIODIC',
  NONE = 'NONE',
}

export enum SupplyPreference {
  STOCK = 'STOCK',
  ON_DEMAND = 'ON_DEMAND',
  HYBRID = 'HYBRID',
}

@Entity('products')
export class Product {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') tenantId: string;
  @Column({ length: 20 }) code: string;
  @Column({ length: 80 }) name: string;
  @Column({ type: 'varchar', length: 500, nullable: true }) description:
    string | null;
  @Column({ type: 'uuid', nullable: true }) categoryId: string | null;
  @Column({ type: 'varchar', length: 100, nullable: true }) material:
    string | null;
  @Column('uuid') baseUnitId: string;
  @Column({ type: 'varchar', length: 12 }) type: ProductType;
  @Column({ type: 'varchar', length: 12 }) inventoryControl: InventoryControl;
  @Column({ type: 'varchar', length: 12 }) supplyPreference: SupplyPreference;
  @Column({ default: true }) sellable: boolean;
  @Column({ default: false }) purchasable: boolean;
  @Column({ default: false }) customizable: boolean;
  @Column({ default: false }) manufacturable: boolean;
  @Column({ default: true }) isActive: boolean;
  @CreateDateColumn() createdAt: Date;
  @UpdateDateColumn() updatedAt: Date;
}

@Entity('product_variants')
export class ProductVariant {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') tenantId: string;
  @Column('uuid') productId: string;
  @Column({ type: 'text' }) combinationKey: string;
  @Column({ default: true }) isActive: boolean;
  @CreateDateColumn() createdAt: Date;
  @UpdateDateColumn() updatedAt: Date;
}
