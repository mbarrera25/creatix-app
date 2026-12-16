import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddProductVariantIdentifiers1754000000000 implements MigrationInterface {
  name = 'AddProductVariantIdentifiers1754000000000';

  async up(runner: QueryRunner) {
    await runner.query(`
      CREATE TABLE product_variant_identifiers (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "tenantId" uuid NOT NULL,
        "productId" uuid NOT NULL,
        "variantId" uuid NOT NULL,
        kind varchar(7) NOT NULL CHECK (kind IN ('SKU', 'BARCODE')),
        value varchar(64) NOT NULL CHECK (value ~ '^[A-Z0-9][A-Z0-9._-]{0,63}$'),
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "retiredAt" timestamp,
        CONSTRAINT "FK_product_identifier_variant" FOREIGN KEY ("tenantId", "productId", "variantId")
          REFERENCES product_variants ("tenantId", "productId", id) ON DELETE CASCADE,
        CONSTRAINT "UQ_product_identifier_value" UNIQUE ("tenantId", kind, value)
      );
      CREATE UNIQUE INDEX "UQ_product_identifier_current"
        ON product_variant_identifiers ("tenantId", "productId", "variantId", kind)
        WHERE "retiredAt" IS NULL;
      CREATE INDEX "IDX_product_identifier_variant"
        ON product_variant_identifiers ("tenantId", "productId", "variantId");
    `);
  }

  async down(runner: QueryRunner) {
    await runner.query('DROP TABLE product_variant_identifiers');
  }
}
