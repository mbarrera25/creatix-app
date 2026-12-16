import { Column, Entity } from 'typeorm';
import { ProductConfiguration } from './product-configuration.entity';

@Entity('product_components')
export class ProductComponent extends ProductConfiguration {
  @Column('uuid') componentProductId: string;
  @Column('uuid', { nullable: true }) componentVariantId: string | null;
  @Column('uuid') unitId: string;
  @Column('uuid') baseUnitId: string;
  @Column('uuid', { nullable: true }) equivalenceId: string | null;
  @Column('numeric', { precision: 30, scale: 12 }) quantity: string;
  @Column('numeric', { precision: 30, scale: 12 }) factor: string;
}
