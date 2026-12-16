import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, Unique, UpdateDateColumn } from 'typeorm';

@Entity('personalization_techniques')
@Unique('UQ_personalization_techniques_tenant_id', ['tenantId', 'id'])
@Index('UQ_personalization_techniques_tenant_name', { synchronize: false })
@Index('UQ_personalization_techniques_tenant_code', { synchronize: false })
export class PersonalizationTechnique {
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

  @Column({ default: true })
  isActive: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
