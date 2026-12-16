import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddProductAttributeValues1737000000000 implements MigrationInterface {
  name = 'AddProductAttributeValues1737000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "product_attribute_values" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "tenantId" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
        "attributeId" uuid NOT NULL,
        "valueDefinition" text GENERATED ALWAYS AS ('SELECT:'::text) STORED,
        "name" varchar(80) NOT NULL,
        "code" varchar(20) NOT NULL,
        "description" varchar(500),
        "displayOrder" integer NOT NULL CHECK ("displayOrder" >= 1),
        "isActive" boolean NOT NULL DEFAULT true,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "FK_product_attribute_values_definition"
          FOREIGN KEY ("tenantId", "attributeId", "valueDefinition")
          REFERENCES "product_attributes" ("tenantId", "id", "valueDefinition") ON UPDATE RESTRICT
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_product_attribute_values_name"
        ON "product_attribute_values" ("tenantId", "attributeId", lower("name"));
      CREATE UNIQUE INDEX "UQ_product_attribute_values_code"
        ON "product_attribute_values" ("tenantId", "attributeId", lower("code"));
      CREATE INDEX "IDX_product_attribute_values_order"
        ON "product_attribute_values" ("tenantId", "attributeId", "displayOrder", "id")
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "product_attribute_values"');
  }
}
