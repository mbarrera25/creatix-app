import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddInventoryOperationsMetadata1762000000000 implements MigrationInterface {
  name = 'AddInventoryOperationsMetadata1762000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "inventory_movements"
        ADD COLUMN "precision" varchar(12) NOT NULL DEFAULT 'REAL',
        ADD COLUMN "adjustmentMode" varchar(20),
        ADD COLUMN "consumptionOrigin" varchar(80);

      ALTER TABLE "inventory_movements"
        ADD CONSTRAINT "CHK_inventory_movements_precision"
          CHECK ("precision" IN ('REAL', 'ESTIMATED')),
        ADD CONSTRAINT "CHK_inventory_movements_adjustment_mode"
          CHECK ("adjustmentMode" IS NULL OR "adjustmentMode" IN ('DELTA', 'COUNTED', 'PERIODIC_REVIEW'));

      ALTER TABLE "inventory_movement_lines"
        ADD COLUMN "physicalBefore" numeric(30, 12);

      ALTER TABLE "inventory_movement_lines"
        ADD CONSTRAINT "CHK_inventory_movement_lines_physical_before"
          CHECK ("physicalBefore" IS NULL OR ("physicalBefore" >= 0 AND "physicalBefore" <> 'NaN'));

      CREATE INDEX "IDX_inventory_movements_tenant_confirmed"
        ON "inventory_movements" ("tenantId", "confirmedAt" ASC, "id" ASC)
        WHERE "status" = 'CONFIRMED';
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX "IDX_inventory_movements_tenant_confirmed";

      ALTER TABLE "inventory_movement_lines"
        DROP CONSTRAINT "CHK_inventory_movement_lines_physical_before",
        DROP COLUMN "physicalBefore";

      ALTER TABLE "inventory_movements"
        DROP CONSTRAINT "CHK_inventory_movements_adjustment_mode",
        DROP CONSTRAINT "CHK_inventory_movements_precision",
        DROP COLUMN "consumptionOrigin",
        DROP COLUMN "adjustmentMode",
        DROP COLUMN "precision";
    `);
  }
}
