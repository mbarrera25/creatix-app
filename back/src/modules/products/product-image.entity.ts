import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('product_images')
export class ProductImage {
  // Images keep their own deletion timestamp after binary content is removed.
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') tenantId: string;
  @Column('uuid') productId: string;
  @Column('uuid', { nullable: true }) variantId: string | null;
  @Column({ length: 100 }) name: string;
  @Column({ default: false }) isPrimary: boolean;
  @Column('integer') displayOrder: number;
  @Column('integer') width: number;
  @Column('integer') height: number;
  @Column('bytea', { nullable: true, select: false }) content: Buffer | null;
  @Column('bytea', { nullable: true, select: false }) preview: Buffer | null;
  @Column('timestamp', { nullable: true }) removedAt: Date | null;
  @CreateDateColumn() createdAt: Date;
  @UpdateDateColumn() updatedAt: Date;
}
