import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

@Entity('tenant_currencies')
@Unique('UQ_tenant_currencies_currency', ['tenantId', 'currencyId'])
@Unique('UQ_tenant_currencies_enabled', ['tenantId', 'currencyId', 'enabled'])
export class TenantCurrency {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  tenantId: string;

  @Column('uuid')
  currencyId: string;

  @Column({ default: true })
  enabled: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
