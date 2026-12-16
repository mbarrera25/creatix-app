import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddWarehouseLocations1759000000000 implements MigrationInterface {
  name = 'AddWarehouseLocations1759000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "warehouse_locations" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "tenantId" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
        "warehouseId" uuid NOT NULL,
        "parentId" uuid,
        "code" varchar(30) NOT NULL,
        "name" varchar(100) NOT NULL,
        "description" varchar(255),
        "isDefault" boolean NOT NULL DEFAULT false,
        "isActive" boolean NOT NULL DEFAULT true,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_warehouse_locations_tenant_id" UNIQUE ("tenantId", "id"),
        CONSTRAINT "UQ_warehouse_locations_tenant_warehouse_id" UNIQUE ("tenantId", "warehouseId", "id"),
        CONSTRAINT "FK_warehouse_locations_warehouse" FOREIGN KEY ("tenantId", "warehouseId")
          REFERENCES "warehouses"("tenantId", "id") ON DELETE RESTRICT,
        CONSTRAINT "FK_warehouse_locations_parent" FOREIGN KEY ("tenantId", "warehouseId", "parentId")
          REFERENCES "warehouse_locations"("tenantId", "warehouseId", "id") ON DELETE RESTRICT,
        CONSTRAINT "CHK_warehouse_locations_no_self_parent" CHECK ("parentId" IS NULL OR "parentId" <> "id"),
        CONSTRAINT "CHK_warehouse_locations_name" CHECK (
          "name" <> '' AND "name" = btrim(regexp_replace("name", '[[:space:]]+', ' ', 'g'))
        ),
        CONSTRAINT "CHK_warehouse_locations_code" CHECK (
          "code" <> '' AND "code" = upper(btrim(regexp_replace("code", '[[:space:]]+', ' ', 'g')))
        ),
        CONSTRAINT "CHK_warehouse_locations_default_rules" CHECK (
          NOT "isDefault" OR ("isActive" AND "parentId" IS NULL)
        )
      )
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_warehouse_locations_warehouse_code"
        ON "warehouse_locations" ("tenantId", "warehouseId", lower("code"));
      CREATE UNIQUE INDEX "UQ_warehouse_locations_warehouse_default"
        ON "warehouse_locations" ("tenantId", "warehouseId")
        WHERE "isDefault" = true;
      CREATE INDEX "IDX_warehouse_locations_tenant_warehouse"
        ON "warehouse_locations" ("tenantId", "warehouseId")
    `);

    // Crear de forma idempotente la ubicación lógica predeterminada GENERAL para todos los almacenes existentes
    await queryRunner.query(`
      INSERT INTO "warehouse_locations" ("tenantId", "warehouseId", "parentId", "code", "name", "description", "isDefault", "isActive")
      SELECT w."tenantId", w."id", NULL, 'GENERAL', 'Ubicación general', 'Ubicación lógica predeterminada del almacén.', true, true
      FROM "warehouses" w
      ON CONFLICT DO NOTHING
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "warehouse_locations"');
  }
}
