import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export enum AttributePurpose {
  DESCRIPTIVE = 'DESCRIPTIVE',
  VARIANT = 'VARIANT',
}

export enum UnitUse {
  PURCHASE = 'PURCHASE',
  SALE = 'SALE',
  CONSUMPTION = 'CONSUMPTION',
}

export enum EquivalenceKind {
  DIMENSIONAL = 'DIMENSIONAL',
  COMMERCIAL = 'COMMERCIAL',
}

export abstract class ProductConfiguration {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') tenantId: string;
  @Column('uuid') productId: string;
  @Column({ default: true }) isActive: boolean;
  @CreateDateColumn() createdAt: Date;
  @UpdateDateColumn() updatedAt: Date;
}

@Entity('product_attribute_assignments')
export class ProductAttributeAssignment extends ProductConfiguration {
  @Column('uuid') attributeId: string;
  @Column('text') attributeDefinition: string;
  @Column('varchar', { length: 12 }) purpose: AttributePurpose;
  @Column('text', { nullable: true }) freeValue: string | null;
}

@Entity('product_attribute_assignment_values')
export class ProductAttributeAssignmentValue {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') tenantId: string;
  @Column('uuid') assignmentId: string;
  @Column('uuid') attributeId: string;
  @Column('uuid', { nullable: true }) attributeValueId: string | null;
  @Column('uuid', { nullable: true }) colorId: string | null;
  @Column({ default: true }) isActive: boolean;
}

@Entity('product_customizations')
export class ProductCustomization extends ProductConfiguration {
  @Column('uuid') locationId: string;
  @Column('uuid') techniqueId: string;
  @Column('numeric', { precision: 30, scale: 12, nullable: true }) minWidth:
    string | null;
  @Column('numeric', { precision: 30, scale: 12, nullable: true }) maxWidth:
    string | null;
  @Column('numeric', { precision: 30, scale: 12, nullable: true }) minHeight:
    string | null;
  @Column('numeric', { precision: 30, scale: 12, nullable: true }) maxHeight:
    string | null;
  @Column('uuid', { nullable: true }) dimensionUnitId: string | null;
  @Column('varchar', { length: 500, nullable: true }) dimensionNotes:
    string | null;
}

@Entity('product_unit_equivalences')
export class ProductUnitEquivalence extends ProductConfiguration {
  @Column('uuid') baseUnitId: string;
  @Column('uuid') unitId: string;
  @Column('varchar', { length: 12 }) use: UnitUse;
  @Column('varchar', { length: 12 }) kind: EquivalenceKind;
  @Column('numeric', { precision: 30, scale: 12 }) factor: string;
  @Column({ default: true }) allowsFractional: boolean;
}

export const productConfigurationEntities = [
  ProductAttributeAssignment,
  ProductAttributeAssignmentValue,
  ProductCustomization,
  ProductUnitEquivalence,
];
