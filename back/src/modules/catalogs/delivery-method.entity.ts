import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

@Entity('delivery_methods')
@Unique('UQ_delivery_methods_tenant_id', ['tenantId', 'id'])
@Index('UQ_delivery_methods_tenant_name', { synchronize: false })
@Index('UQ_delivery_methods_tenant_code', { synchronize: false })
export class DeliveryMethod {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  tenantId: string;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Column({ type: 'varchar', length: 30 })
  code: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  description: string | null;

  @Column({ default: false })
  requiresAddress: boolean;

  @Column({ default: false })
  requiresDate: boolean;

  @Column({ default: false })
  allowsAdditionalCost: boolean;

  @Column({ default: false })
  requiresTracking: boolean;

  @Column({ default: true })
  isActive: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
