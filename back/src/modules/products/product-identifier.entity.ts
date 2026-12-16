import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

export enum ProductIdentifierKind {
  SKU = 'SKU',
  BARCODE = 'BARCODE',
}

@Entity('product_variant_identifiers')
export class ProductVariantIdentifier {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') tenantId: string;
  @Column('uuid') productId: string;
  @Column('uuid') variantId: string;
  @Column({ length: 7 }) kind: ProductIdentifierKind;
  @Column({ length: 64 }) value: string;
  @CreateDateColumn() createdAt: Date;
  @Column({ type: 'timestamp', nullable: true }) retiredAt: Date | null;
}
