import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

export enum UnitDimension {
  QUANTITY = 'QUANTITY',
  LENGTH = 'LENGTH',
  AREA = 'AREA',
  MASS = 'MASS',
  VOLUME = 'VOLUME',
  TIME = 'TIME',
}

export enum UnitOrigin {
  STANDARD = 'STANDARD',
  COMPANY = 'COMPANY',
}

@Entity('units_of_measure')
export class UnitOfMeasure {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', nullable: true })
  tenantId: string | null;

  @Column({ type: 'varchar', length: 80 })
  name: string;

  @Column({ type: 'varchar', length: 20 })
  code: string;

  @Column({ type: 'varchar', length: 15 })
  symbol: string;

  @Column({ type: 'varchar', length: 12 })
  dimension: UnitDimension;

  @Column({ type: 'varchar', length: 12 })
  origin: UnitOrigin;

  @Column({ type: 'numeric', precision: 30, scale: 12 })
  conversionFactor: string;

  @Column({ default: false })
  isBaseUnit: boolean;

  @Column({ type: 'varchar', length: 500, nullable: true })
  description: string | null;

  @Column({ default: true })
  isActive: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
