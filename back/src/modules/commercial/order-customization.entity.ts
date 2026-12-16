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
import { Order, OrderLine } from './order.entity';

export enum CustomizationApprovalStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  CHANGES_REQUESTED = 'CHANGES_REQUESTED',
}

export enum CustomizationAttachmentKind {
  ORIGINAL = 'ORIGINAL',
  PRINTABLE = 'PRINTABLE',
}

@Entity('order_line_customizations')
@Index('IDX_order_line_customizations_line', ['tenantId', 'orderLineId'])
@Index('IDX_order_line_customizations_order', ['tenantId', 'orderId'])
export class OrderLineCustomization {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  tenantId: string;

  @Column({ type: 'uuid' })
  orderId: string;

  @Column({ type: 'uuid' })
  orderLineId: string;

  @Column({ type: 'integer', default: 1 })
  sequenceNumber: number;

  @Column({ type: 'uuid' })
  techniqueId: string;

  @Column({ type: 'varchar', length: 120 })
  techniqueNameSnapshot: string;

  @Column({ type: 'uuid' })
  locationId: string;

  @Column({ type: 'varchar', length: 120 })
  locationNameSnapshot: string;

  @Column({ type: 'numeric', precision: 10, scale: 2, nullable: true })
  widthCm: string | null;

  @Column({ type: 'numeric', precision: 10, scale: 2, nullable: true })
  heightCm: string | null;

  @Column({ type: 'integer', default: 1 })
  printCount: number;

  @Column({ type: 'integer', nullable: true })
  unitIndex: number | null;

  @Column({
    type: 'varchar',
    length: 24,
    default: CustomizationApprovalStatus.PENDING,
  })
  approvalStatus: CustomizationApprovalStatus;

  @Column({ type: 'timestamptz', nullable: true })
  approvedAt: Date | null;

  @Column({ type: 'uuid', nullable: true })
  approvedByUserId: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  notes: string | null;

  @Column({ type: 'varchar', length: 80, nullable: true })
  productionBatchRef: string | null;

  @Column({ type: 'boolean', default: false })
  dtfReady: boolean;

  @Column({ type: 'uuid' })
  createdByUserId: string;

  @Column({ type: 'uuid' })
  updatedByUserId: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @ManyToOne(() => Order, { onDelete: 'CASCADE' })
  @JoinColumn([
    { name: 'tenantId', referencedColumnName: 'tenantId' },
    { name: 'orderId', referencedColumnName: 'id' },
  ])
  order?: Order;

  @ManyToOne(() => OrderLine, { onDelete: 'CASCADE' })
  @JoinColumn([
    { name: 'tenantId', referencedColumnName: 'tenantId' },
    { name: 'orderLineId', referencedColumnName: 'id' },
  ])
  orderLine?: OrderLine;
}

@Entity('order_customization_attachments')
@Index('IDX_order_customization_attachments_cust', [
  'tenantId',
  'customizationId',
])
export class OrderCustomizationAttachment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  tenantId: string;

  @Column({ type: 'uuid' })
  orderId: string;

  @Column({ type: 'uuid' })
  customizationId: string;

  @Column({ type: 'varchar', length: 24 })
  kind: CustomizationAttachmentKind;

  @Column({ type: 'varchar', length: 255 })
  originalFileName: string;

  @Column({ type: 'varchar', length: 120 })
  mimeType: string;

  @Column({ type: 'integer' })
  sizeBytes: number;

  @Column({ type: 'varchar', length: 64 })
  sha256: string;

  @Column({ type: 'bytea', nullable: true, select: false })
  content: Buffer | null;

  @Column({ type: 'uuid' })
  uploadedByUserId: string;

  @CreateDateColumn()
  createdAt: Date;

  @Column({ type: 'timestamp', nullable: true })
  removedAt: Date | null;

  @ManyToOne(() => OrderLineCustomization, { onDelete: 'CASCADE' })
  @JoinColumn([
    { name: 'tenantId', referencedColumnName: 'tenantId' },
    { name: 'customizationId', referencedColumnName: 'id' },
  ])
  customization?: OrderLineCustomization;
}
