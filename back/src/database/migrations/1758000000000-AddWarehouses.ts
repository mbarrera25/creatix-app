import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddWarehouses1758000000000 implements MigrationInterface {
  name = 'AddWarehouses1758000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "branches"
      ADD CONSTRAINT "UQ_branches_tenant_id" UNIQUE ("tenantId", "id")
    `);

    await queryRunner.query(`
      CREATE TABLE "warehouses" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "tenantId" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
        "branchId" uuid NOT NULL,
        "code" varchar(30) NOT NULL,
        "name" varchar(100) NOT NULL,
        "description" varchar(255),
        "type" varchar(20) NOT NULL DEFAULT 'PHYSICAL',
        "isTransit" boolean NOT NULL DEFAULT false,
        "isDefault" boolean NOT NULL DEFAULT false,
        "isActive" boolean NOT NULL DEFAULT true,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_warehouses_tenant_id" UNIQUE ("tenantId", "id"),
        CONSTRAINT "FK_warehouses_branch" FOREIGN KEY ("tenantId", "branchId")
          REFERENCES "branches"("tenantId", "id") ON DELETE RESTRICT,
        CONSTRAINT "CHK_warehouses_name" CHECK (
          "name" <> '' AND "name" = btrim(regexp_replace("name", '[[:space:]]+', ' ', 'g'))
        ),
        CONSTRAINT "CHK_warehouses_code" CHECK (
          "code" <> '' AND "code" = upper(btrim(regexp_replace("code", '[[:space:]]+', ' ', 'g')))
        ),
        CONSTRAINT "CHK_warehouses_type" CHECK ("type" IN ('PHYSICAL', 'VIRTUAL')),
        CONSTRAINT "CHK_warehouses_transit" CHECK (NOT "isTransit" OR "type" = 'VIRTUAL'),
        CONSTRAINT "CHK_warehouses_default_active" CHECK (NOT "isDefault" OR "isActive")
      )
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_warehouses_tenant_code"
        ON "warehouses" ("tenantId", lower("code"));
      CREATE UNIQUE INDEX "UQ_warehouses_tenant_default"
        ON "warehouses" ("tenantId")
        WHERE "isDefault" = true AND "isActive" = true;
      CREATE INDEX "IDX_warehouses_tenant_branch"
        ON "warehouses" ("tenantId", "branchId")
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "warehouses"');
    await queryRunner.query(
      'ALTER TABLE "branches" DROP CONSTRAINT "UQ_branches_tenant_id"',
    );
  }
}
