import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { UnitOfMeasure } from './unit-of-measure.entity';

export enum ProductAttributeType {
  TEXT = 'TEXT',
  NUMBER = 'NUMBER',
  SELECT = 'SELECT',
  COLOR = 'COLOR',
  REFERENCE = 'REFERENCE',
  BOOLEAN = 'BOOLEAN',
  MEASURE = 'MEASURE',
}

@Entity('product_attributes')
@Index('UQ_product_attributes_tenant_code', { synchronize: false })
@Index('UQ_product_attributes_tenant_name', { synchronize: false })
export class ProductAttribute {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  tenantId: string;

  @Column({ type: 'varchar', length: 80 })
  name: string;

  @Column({ type: 'varchar', length: 20 })
  code: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  description: string | null;

  @Column({ type: 'varchar', length: 12 })
  type: ProductAttributeType;

  @Column({ type: 'varchar', length: 30, nullable: true })
  unit: string | null;

  @Column({ type: 'uuid', nullable: true })
  unitOfMeasureId: string | null;

  measureUnit?: UnitOfMeasure;

  @Column({ default: false })
  generatesVariants: boolean;

  @Column({ default: true })
  isActive: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
