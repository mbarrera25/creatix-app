import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddInventoryBalances1760000000000 implements MigrationInterface {
  name = 'AddInventoryBalances1760000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "inventory_balances" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "tenantId" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
        "warehouseId" uuid NOT NULL,
        "locationId" uuid NOT NULL,
        "variantId" uuid NOT NULL,
        "ownership" varchar(16) NOT NULL DEFAULT 'OWNED',
        "physicalQuantity" numeric(30, 12) NOT NULL DEFAULT 0,
        "reservedQuantity" numeric(30, 12) NOT NULL DEFAULT 0,
        "transitQuantity" numeric(30, 12) NOT NULL DEFAULT 0,
        "version" integer NOT NULL DEFAULT 1,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_inventory_balances_identity" UNIQUE ("tenantId", "warehouseId", "locationId", "variantId"),
        CONSTRAINT "FK_inventory_balances_location" FOREIGN KEY ("tenantId", "warehouseId", "locationId")
          REFERENCES "warehouse_locations"("tenantId", "warehouseId", "id") ON DELETE RESTRICT,
        CONSTRAINT "FK_inventory_balances_variant" FOREIGN KEY ("tenantId", "variantId")
          REFERENCES "product_variants"("tenantId", "id") ON DELETE RESTRICT,
        CONSTRAINT "CHK_inventory_balances_ownership" CHECK ("ownership" = 'OWNED'),
        CONSTRAINT "CHK_inventory_balances_physical_non_neg" CHECK ("physicalQuantity" >= 0 AND "physicalQuantity" <> 'NaN'),
        CONSTRAINT "CHK_inventory_balances_reserved_non_neg" CHECK ("reservedQuantity" >= 0 AND "reservedQuantity" <> 'NaN'),
        CONSTRAINT "CHK_inventory_balances_transit_non_neg" CHECK ("transitQuantity" >= 0 AND "transitQuantity" <> 'NaN'),
        CONSTRAINT "CHK_inventory_balances_reserved_lte_physical" CHECK ("reservedQuantity" <= "physicalQuantity")
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_inventory_balances_tenant_variant"
        ON "inventory_balances" ("tenantId", "variantId");
      CREATE INDEX "IDX_inventory_balances_tenant_warehouse"
        ON "inventory_balances" ("tenantId", "warehouseId");
      CREATE INDEX "IDX_inventory_balances_tenant_location"
        ON "inventory_balances" ("tenantId", "locationId")
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "inventory_balances"');
  }
}
