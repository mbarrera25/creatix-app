import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddProductImages1755000000000 implements MigrationInterface {
  name = 'AddProductImages1755000000000';

  async up(runner: QueryRunner) {
    await runner.query(`
      CREATE TABLE product_images (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "tenantId" uuid NOT NULL,
        "productId" uuid NOT NULL,
        "variantId" uuid,
        name varchar(100) NOT NULL CHECK (btrim(name) <> ''),
        "isPrimary" boolean NOT NULL DEFAULT false,
        "displayOrder" integer NOT NULL CHECK ("displayOrder" BETWEEN 1 AND 9999),
        width integer NOT NULL CHECK (width BETWEEN 1 AND 2048),
        height integer NOT NULL CHECK (height BETWEEN 1 AND 2048),
        content bytea,
        preview bytea,
        "removedAt" timestamp,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "FK_product_images_product" FOREIGN KEY ("tenantId", "productId")
          REFERENCES products ("tenantId", id) ON DELETE CASCADE,
        CONSTRAINT "FK_product_images_variant" FOREIGN KEY ("tenantId", "productId", "variantId")
          REFERENCES product_variants ("tenantId", "productId", id) ON DELETE CASCADE,
        CONSTRAINT "CHK_product_images_content" CHECK (
          ("removedAt" IS NULL AND content IS NOT NULL AND octet_length(content) BETWEEN 1 AND 5242880
            AND preview IS NOT NULL AND octet_length(preview) BETWEEN 1 AND 262144)
          OR ("removedAt" IS NOT NULL AND content IS NULL AND preview IS NULL AND NOT "isPrimary")
        )
      );
      CREATE UNIQUE INDEX "UQ_product_images_primary_scope" ON product_images
        ("tenantId", "productId", "variantId") NULLS NOT DISTINCT
        WHERE "removedAt" IS NULL AND "isPrimary";
      CREATE INDEX "IDX_product_images_product" ON product_images ("tenantId", "productId");
      CREATE INDEX "IDX_product_images_scope_order" ON product_images
        ("tenantId", "productId", "variantId", "isPrimary" DESC, "displayOrder", id)
        WHERE "removedAt" IS NULL;
    `);
  }

  async down(runner: QueryRunner) {
    await runner.query('DROP TABLE product_images');
  }
}
