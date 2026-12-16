import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, Unique, UpdateDateColumn } from 'typeorm';

export enum ProductColorType {
  SOLID = 'SOLID',
  MULTICOLOR = 'MULTICOLOR',
  PATTERN = 'PATTERN',
}

@Entity('product_colors')
@Unique('UQ_product_colors_tenant_id', ['tenantId', 'id'])
@Index('UQ_product_colors_tenant_name', { synchronize: false })
@Index('UQ_product_colors_tenant_code', { synchronize: false })
export class ProductColor {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  tenantId: string;

  @Column({ type: 'varchar', length: 80 })
  name: string;

  @Column({ type: 'varchar', length: 20 })
  code: string;

  @Column({ type: 'varchar', length: 12 })
  type: ProductColorType;

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  tones: string[];

  @Column({ type: 'varchar', length: 100, nullable: true })
  patternName: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  description: string | null;

  @Column({ default: true })
  isActive: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
