import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
  VirtualColumn,
} from 'typeorm';

export enum CancellationReturnReasonType {
  CANCELLATION = 'CANCELLATION',
  RETURN = 'RETURN',
}

@Entity('cancellation_return_reasons')
@Unique('UQ_cancellation_return_reasons_reference', ['tenantId', 'id', 'type'])
@Index('UQ_cancellation_return_reasons_tenant_type_name', {
  synchronize: false,
})
@Index('UQ_cancellation_return_reasons_tenant_type_code', {
  synchronize: false,
})
export class CancellationReturnReason {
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

  @Column({ type: 'varchar', length: 12 })
  type: CancellationReturnReasonType;

  @Column({ default: false })
  requiresObservations: boolean;

  @VirtualColumn({
    type: 'boolean',
    query: (alias) => `SELECT EXISTS (
      SELECT 1 FROM cancellation_return_reason_uses AS used
      WHERE used."tenantId" = ${alias}."tenantId"
        AND used."reasonId" = ${alias}."id"
        AND used."type" = ${alias}."type"
    )`,
  })
  isTypeLocked = false;

  @Column({ default: true })
  isActive: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
