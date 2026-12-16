import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('currencies')
export class Currency {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ length: 12, unique: true })
  code: string;

  @Column({ length: 6, default: 'FIAT' })
  kind: 'FIAT' | 'CRYPTO';

  @Column({ length: 100 })
  name: string;

  @Column({ length: 12 })
  symbol: string;

  @Column({ type: 'smallint' })
  precision: number;

  @Column({ default: true })
  isActive: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
