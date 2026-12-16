import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddProductAttributes1736000000000 implements MigrationInterface {
  name = 'AddProductAttributes1736000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "product_attributes" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "tenantId" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
        "name" varchar(80) NOT NULL,
        "code" varchar(20) NOT NULL,
        "description" varchar(500),
        "type" varchar(12) NOT NULL,
        "unit" varchar(30),
        "generatesVariants" boolean NOT NULL DEFAULT false,
        "isActive" boolean NOT NULL DEFAULT true,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        "valueDefinition" text GENERATED ALWAYS AS ("type" || ':' || coalesce("unit", '')) STORED,
        CONSTRAINT "UQ_product_attributes_tenant_id" UNIQUE ("tenantId", "id"),
        CONSTRAINT "UQ_product_attributes_value_definition" UNIQUE ("tenantId", "id", "valueDefinition"),
        CONSTRAINT "CHK_product_attributes_type"
          CHECK ("type" IN ('TEXT', 'NUMBER', 'SELECT', 'COLOR', 'REFERENCE', 'BOOLEAN', 'MEASURE')),
        CONSTRAINT "CHK_product_attributes_unit" CHECK (
          ("type" = 'MEASURE' AND "unit" IS NOT NULL AND btrim("unit") <> '')
          OR ("type" <> 'MEASURE' AND "unit" IS NULL)
        )
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_product_attributes_tenant_code" ON "product_attributes" ("tenantId", lower("code"))
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_product_attributes_tenant_name" ON "product_attributes" ("tenantId", lower("name"))
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "product_attributes"');
  }
}
