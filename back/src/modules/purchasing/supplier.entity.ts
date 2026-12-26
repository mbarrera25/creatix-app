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

export enum SupplierPersonType {
  NATURAL = 'NATURAL',
  LEGAL = 'LEGAL',
}

export enum SupplierDocumentType {
  V = 'V',
  E = 'E',
  J = 'J',
  G = 'G',
  P = 'P',
  OTHER = 'OTHER',
}

@Entity('suppliers')
@Index('IDX_suppliers_tenant_active', ['tenantId', 'isActive'])
@Index('IDX_suppliers_tenant_type', ['tenantId', 'personType'])
@Index('IDX_suppliers_tenant_name', ['tenantId', 'normalizedName'])
@Index('IDX_suppliers_tenant_document', ['tenantId', 'normalizedDocument'])
@Index('IDX_suppliers_tenant_phone', ['tenantId', 'normalizedPhone'])
@Index('IDX_suppliers_tenant_whatsapp', ['tenantId', 'normalizedWhatsapp'])
export class Supplier {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  tenantId: string;

  @Column({
    type: 'varchar',
    length: 16,
    default: SupplierPersonType.LEGAL,
  })
  personType: SupplierPersonType;

  @Column({ type: 'varchar', length: 180 })
  name: string;

  @Column({ type: 'varchar', length: 180 })
  normalizedName: string;

  @Column({ type: 'varchar', length: 12, nullable: true })
  documentType: SupplierDocumentType | null;

  @Column({ type: 'varchar', length: 40, nullable: true })
  documentNumber: string | null;

  @Column({ type: 'varchar', length: 40, nullable: true })
  normalizedDocument: string | null;

  @Column({ type: 'varchar', length: 40, nullable: true })
  phone: string | null;

  @Column({ type: 'varchar', length: 40, nullable: true })
  normalizedPhone: string | null;

  @Column({ type: 'varchar', length: 40, nullable: true })
  whatsapp: string | null;

  @Column({ type: 'varchar', length: 40, nullable: true })
  normalizedWhatsapp: string | null;

  @Column({ type: 'varchar', length: 160, nullable: true })
  email: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  address: string | null;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @Column({ type: 'uuid', nullable: true })
  createdByUserId: string | null;

  @Column({ type: 'uuid', nullable: true })
  updatedByUserId: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}

@Entity('supplier_contacts')
@Index('IDX_supplier_contacts_tenant_supplier', ['tenantId', 'supplierId'])
export class SupplierContact {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  tenantId: string;

  @Column({ type: 'uuid' })
  supplierId: string;

  @Column({ type: 'varchar', length: 150 })
  name: string;

  @Column({ type: 'varchar', length: 80, nullable: true })
  roleOrDepartment: string | null;

  @Column({ type: 'varchar', length: 40, nullable: true })
  phone: string | null;

  @Column({ type: 'varchar', length: 40, nullable: true })
  whatsapp: string | null;

  @Column({ type: 'varchar', length: 160, nullable: true })
  email: string | null;

  @Column({ type: 'varchar', length: 1000, nullable: true })
  notes: string | null;

  @Column({ type: 'boolean', default: false })
  isPrimary: boolean;

  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @Column({ type: 'uuid', nullable: true })
  createdByUserId: string | null;

  @Column({ type: 'uuid', nullable: true })
  updatedByUserId: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @ManyToOne(() => Supplier, { onDelete: 'CASCADE' })
  @JoinColumn([
    { name: 'tenantId', referencedColumnName: 'tenantId' },
    { name: 'supplierId', referencedColumnName: 'id' },
  ])
  supplier?: Supplier;
}
