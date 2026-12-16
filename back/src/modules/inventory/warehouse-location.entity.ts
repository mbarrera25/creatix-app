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
import { Warehouse } from './warehouse.entity';

@Entity('warehouse_locations')
@Index('IDX_warehouse_locations_tenant_warehouse', ['tenantId', 'warehouseId'])
export class WarehouseLocation {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  tenantId: string;

  @Column({ type: 'uuid' })
  warehouseId: string;

  @ManyToOne(() => Warehouse, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'warehouseId', referencedColumnName: 'id' })
  warehouse?: Warehouse;

  @Column({ type: 'uuid', nullable: true })
  parentId: string | null;

  @ManyToOne(() => WarehouseLocation, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'parentId', referencedColumnName: 'id' })
  parent?: WarehouseLocation | null;

  @Column({ type: 'varchar', length: 30 })
  code: string;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  description: string | null;

  @Column({ type: 'boolean', default: false })
  isDefault: boolean;

  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
