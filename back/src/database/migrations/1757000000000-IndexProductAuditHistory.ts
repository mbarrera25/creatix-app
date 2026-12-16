import { MigrationInterface, QueryRunner } from 'typeorm';

export class IndexProductAuditHistory1757000000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE audit_logs ADD COLUMN "productId" uuid',
    );
    await queryRunner.query(`
      WITH subjects AS (
        SELECT "id", "tenantId",
          CASE
            WHEN "entityType" = 'Product' THEN "entityId"
            WHEN pg_input_is_valid(metadata, 'jsonb') THEN metadata::jsonb ->> 'productId'
          END AS subject
        FROM audit_logs
        WHERE left(action, 8) = 'PRODUCT_'
          AND "entityType" IN ('Product', 'ProductVariant', 'ProductAttributeAssignment',
            'ProductCustomization', 'ProductUnitEquivalence', 'ProductImage', 'ProductComponent')
      )
      UPDATE audit_logs audit
      SET "productId" = product.id
      FROM subjects JOIN products product
        ON product."tenantId" = subjects."tenantId"
        AND product.id = CASE WHEN pg_input_is_valid(subjects.subject, 'uuid') THEN subjects.subject::uuid END
      WHERE audit.id = subjects.id
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_audit_logs_product_history"
      ON audit_logs ("tenantId", "productId", "createdAt" DESC, id DESC)
      WHERE "productId" IS NOT NULL
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX "IDX_audit_logs_product_history"');
    await queryRunner.query('ALTER TABLE audit_logs DROP COLUMN "productId"');
  }
}
