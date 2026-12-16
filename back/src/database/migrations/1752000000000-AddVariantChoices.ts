import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddVariantChoices1752000000000 implements MigrationInterface {
  name = 'AddVariantChoices1752000000000';

  async up(runner: QueryRunner) {
    await runner.query(`
      ALTER TABLE product_attribute_assignments ADD CONSTRAINT uq_assignment_product_id UNIQUE ("tenantId", "productId", id);
      CREATE TABLE product_variant_choices (
        "tenantId" uuid NOT NULL,
        "productId" uuid NOT NULL,
        "variantId" uuid NOT NULL,
        "assignmentId" uuid NOT NULL,
        "selectionId" uuid NOT NULL,
        PRIMARY KEY ("variantId", "assignmentId"),
        FOREIGN KEY ("tenantId", "productId", "variantId")
          REFERENCES product_variants ("tenantId", "productId", id) ON DELETE CASCADE,
        FOREIGN KEY ("tenantId", "productId", "assignmentId")
          REFERENCES product_attribute_assignments ("tenantId", "productId", id) DEFERRABLE INITIALLY DEFERRED,
        FOREIGN KEY ("tenantId", "assignmentId", "selectionId")
          REFERENCES product_attribute_assignment_values ("tenantId", "assignmentId", id) DEFERRABLE INITIALLY DEFERRED
      );
      CREATE INDEX idx_variant_choices_selection ON product_variant_choices ("tenantId", "assignmentId", "selectionId");
      CREATE INDEX idx_variant_active_product ON product_variants ("tenantId", "productId", "isActive")
        WHERE "combinationKey" <> '';
    `);
  }

  async down(runner: QueryRunner) {
    await runner.query(`
      DROP INDEX idx_variant_active_product;
      DROP TABLE product_variant_choices;
      ALTER TABLE product_attribute_assignments DROP CONSTRAINT uq_assignment_product_id;
    `);
  }
}
