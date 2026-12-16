import { MigrationInterface, QueryRunner } from 'typeorm';
import { catalogTemplatesV1 } from '../template-seeds/catalog-templates-v1';

export class AddCatalogTemplates1747000000000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`
      CREATE TABLE catalog_templates (
        id uuid NOT NULL, version integer NOT NULL CHECK (version > 0),
        code varchar NOT NULL, name varchar NOT NULL, description varchar NOT NULL,
        active boolean NOT NULL DEFAULT true, "references" jsonb NOT NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (id, version), UNIQUE (code, version)
      );
      CREATE TABLE catalog_template_items (
        "templateId" uuid NOT NULL, "templateVersion" integer NOT NULL,
        "stableItemKey" varchar NOT NULL,
        "catalogType" varchar NOT NULL CHECK ("catalogType" IN (
          'CATEGORIES', 'ATTRIBUTES', 'ATTRIBUTE_VALUES', 'TECHNIQUES', 'LOCATIONS',
          'UNITS', 'DELIVERY_METHODS', 'SALES_CHANNELS', 'REASONS', 'COLORS'
        )),
        "itemData" jsonb NOT NULL, "processingOrder" integer NOT NULL,
        "dependencyKey" varchar,
        PRIMARY KEY ("templateId", "templateVersion", "stableItemKey"),
        FOREIGN KEY ("templateId", "templateVersion")
          REFERENCES catalog_templates (id, version) ON DELETE CASCADE,
        FOREIGN KEY ("templateId", "templateVersion", "dependencyKey")
          REFERENCES catalog_template_items ("templateId", "templateVersion", "stableItemKey")
          DEFERRABLE INITIALLY DEFERRED
      );
      CREATE TABLE tenant_template_applications (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "tenantId" uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
        "templateId" uuid NOT NULL, "templateVersion" integer NOT NULL, "templateName" varchar NOT NULL,
        "selectedCatalogs" jsonb NOT NULL,
        status varchar NOT NULL CHECK (status IN ('APPLIED', 'NO_CHANGES', 'APPLIED_WITH_CONFLICTS', 'FAILED')),
        "totalItems" integer NOT NULL CHECK ("totalItems" >= 0),
        "createdItems" integer NOT NULL CHECK ("createdItems" >= 0),
        "skippedItems" integer NOT NULL CHECK ("skippedItems" >= 0),
        "conflictingItems" integer NOT NULL CHECK ("conflictingItems" >= 0),
        "requestedBy" uuid REFERENCES users (id) ON DELETE SET NULL, "requestedByName" varchar NOT NULL,
        "startedAt" timestamptz NOT NULL, "completedAt" timestamptz NOT NULL, "resultDetail" jsonb NOT NULL,
        UNIQUE ("tenantId", id),
        FOREIGN KEY ("templateId", "templateVersion") REFERENCES catalog_templates (id, version),
        CHECK ("createdItems" + "skippedItems" + "conflictingItems" <= "totalItems"),
        CHECK (status <> 'FAILED' OR "createdItems" = 0)
      );
      CREATE INDEX "IDX_template_application_tenant_date"
        ON tenant_template_applications ("tenantId", "startedAt" DESC, id DESC);
      CREATE INDEX "IDX_template_application_tenant_version"
        ON tenant_template_applications ("tenantId", "templateId", "templateVersion" DESC);
      CREATE TABLE tenant_template_item_mappings (
        "tenantId" uuid NOT NULL, "stableItemKey" varchar NOT NULL, "catalogType" varchar NOT NULL,
        "targetRecordId" uuid NOT NULL, "applicationId" uuid NOT NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY ("tenantId", "catalogType", "stableItemKey"),
        UNIQUE ("tenantId", "catalogType", "targetRecordId"),
        FOREIGN KEY ("tenantId", "applicationId")
          REFERENCES tenant_template_applications ("tenantId", id) ON DELETE CASCADE
      );
    `);
    await this.seed(runner);
  }

  async seed(runner: QueryRunner) {
    for (const {
      id,
      code,
      name,
      description,
      references,
      items,
    } of catalogTemplatesV1) {
      await runner.query(
        `
        INSERT INTO catalog_templates (id, version, code, name, description, "references")
        VALUES ($1, 1, $2, $3, $4, $5) ON CONFLICT (id, version) DO NOTHING
      `,
        [id, code, name, description, references],
      );
      await runner.query(
        `
        INSERT INTO catalog_template_items ("templateId", "templateVersion", "stableItemKey",
          "catalogType", "itemData", "processingOrder", "dependencyKey")
        SELECT $1, 1, "stableItemKey", "catalogType", "itemData", "processingOrder", "dependencyKey"
        FROM jsonb_to_recordset($2::jsonb) AS item("stableItemKey" varchar, "catalogType" varchar,
          "itemData" jsonb, "processingOrder" integer, "dependencyKey" varchar)
        ON CONFLICT ("templateId", "templateVersion", "stableItemKey") DO NOTHING
      `,
        [id, JSON.stringify(items)],
      );
    }
  }

  async down(runner: QueryRunner) {
    await runner.query(`
      DROP TABLE tenant_template_item_mappings;
      DROP TABLE tenant_template_applications;
      DROP TABLE catalog_template_items;
      DROP TABLE catalog_templates;
    `);
  }
}
