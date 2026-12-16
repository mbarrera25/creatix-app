import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryColumn,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

export enum CatalogType {
  Categories = 'CATEGORIES',
  Attributes = 'ATTRIBUTES',
  AttributeValues = 'ATTRIBUTE_VALUES',
  Techniques = 'TECHNIQUES',
  Locations = 'LOCATIONS',
  Units = 'UNITS',
  Delivery = 'DELIVERY_METHODS',
  Channels = 'SALES_CHANNELS',
  Reasons = 'REASONS',
  Colors = 'COLORS',
}

export enum ApplicationStatus {
  Applied = 'APPLIED',
  Unchanged = 'NO_CHANGES',
  Conflicts = 'APPLIED_WITH_CONFLICTS',
  Failed = 'FAILED',
}

export interface TemplateItemData {
  name: string;
  code: string;
  type?: string;
  parentId?: string | null;
  standard?: boolean;
  symbol?: string;
  dimension?: string;
  conversionFactor?: string;
  generatesVariants?: boolean;
  tones?: string[];
  requiresAddress?: boolean;
  requiresDate?: boolean;
  allowsAdditionalCost?: boolean;
  requiresTracking?: boolean;
  requiresObservations?: boolean;
}

export type PlanStatus =
  'NEW' | 'EXISTING' | 'PROVISIONED' | 'CONFLICT' | 'DEPENDENCY';
export interface PlanItem {
  stableItemKey: string;
  catalogType: CatalogType;
  name: string;
  status: PlanStatus;
  targetRecordId?: string;
  targetName?: string;
  isActive?: boolean;
  message?: string;
}

export interface ApplicationResultItem extends Omit<PlanItem, 'status'> {
  status: Exclude<PlanStatus, 'NEW'> | 'CREATED' | 'ROLLED_BACK';
}

@Entity('catalog_templates')
@Unique(['code', 'version'])
export class CatalogTemplate {
  @PrimaryColumn('uuid') id: string;
  @PrimaryColumn('int') version: number;
  @Column() code: string;
  @Column() name: string;
  @Column() description: string;
  @Column({ default: true }) active: boolean;
  @Column('jsonb') references: Record<string, string[]>;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}

@Entity('catalog_template_items')
export class CatalogTemplateItem {
  @PrimaryColumn('uuid') templateId: string;
  @PrimaryColumn('int') templateVersion: number;
  @PrimaryColumn() stableItemKey: string;
  @Column('varchar') catalogType: CatalogType;
  @Column('jsonb') itemData: TemplateItemData;
  @Column('int') processingOrder: number;
  @Column('varchar', { nullable: true }) dependencyKey: string | null;
}

@Entity('tenant_template_applications')
export class TenantTemplateApplication {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') tenantId: string;
  @Column('uuid') templateId: string;
  @Column('int') templateVersion: number;
  @Column() templateName: string;
  @Column('jsonb') selectedCatalogs: CatalogType[];
  @Column('varchar') status: ApplicationStatus;
  @Column('int') totalItems: number;
  @Column('int') createdItems: number;
  @Column('int') skippedItems: number;
  @Column('int') conflictingItems: number;
  @Column('uuid', { nullable: true }) requestedBy: string | null;
  @Column() requestedByName: string;
  @Column('timestamptz') startedAt: Date;
  @Column('timestamptz') completedAt: Date;
  @Column('jsonb') resultDetail: {
    items: ApplicationResultItem[];
    error?: string;
  };
}

@Entity('tenant_template_item_mappings')
export class TenantTemplateItemMapping {
  @PrimaryColumn('uuid') tenantId: string;
  @PrimaryColumn('varchar') catalogType: CatalogType;
  @PrimaryColumn() stableItemKey: string;
  @Column('uuid') targetRecordId: string;
  @Column('uuid') applicationId: string;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}

export const catalogTemplateEntities = [
  CatalogTemplate,
  CatalogTemplateItem,
  TenantTemplateApplication,
  TenantTemplateItemMapping,
];
