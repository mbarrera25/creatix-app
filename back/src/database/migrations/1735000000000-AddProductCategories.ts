import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddProductCategories1735000000000 implements MigrationInterface {
  name = 'AddProductCategories1735000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "product_categories" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "tenantId" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
        "parentId" uuid,
        "name" varchar(80) NOT NULL,
        "code" varchar(20) NOT NULL,
        "description" varchar(500),
        "icon" varchar(60),
        "sortOrder" smallint NOT NULL DEFAULT 0,
        "isActive" boolean NOT NULL DEFAULT true,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_product_categories_tenant_id" UNIQUE ("tenantId", "id"),
        CONSTRAINT "FK_product_categories_parent" FOREIGN KEY ("tenantId", "parentId")
          REFERENCES "product_categories"("tenantId", "id") ON DELETE NO ACTION,
        CONSTRAINT "CHK_product_categories_not_self" CHECK ("id" <> "parentId"),
        CONSTRAINT "CHK_product_categories_sort_order" CHECK ("sortOrder" BETWEEN 0 AND 999)
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_product_categories_tenant_code"
      ON "product_categories" ("tenantId", lower("code"))
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_product_categories_sibling_name"
      ON "product_categories" ("tenantId", "parentId", lower("name")) NULLS NOT DISTINCT
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "product_categories"');
  }
}
