import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCustomizationLocations1741000000000 implements MigrationInterface {
  name = 'AddCustomizationLocations1741000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "customization_locations" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "tenantId" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
        "name" varchar(100) NOT NULL,
        "code" varchar(30) NOT NULL,
        "description" varchar(255),
        "isActive" boolean NOT NULL DEFAULT true,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_customization_locations_tenant_id" UNIQUE ("tenantId", "id"),
        CONSTRAINT "CHK_customization_locations_name" CHECK (
          "name" <> '' AND "name" = btrim(regexp_replace("name", '[[:space:]]+', ' ', 'g'))
        ),
        CONSTRAINT "CHK_customization_locations_code" CHECK (
          "code" <> '' AND "code" = upper(btrim(regexp_replace("code", '[[:space:]]+', ' ', 'g')))
        )
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_customization_locations_tenant_name" ON "customization_locations" ("tenantId", lower("name"));
      CREATE UNIQUE INDEX "UQ_customization_locations_tenant_code" ON "customization_locations" ("tenantId", lower("code"))
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "customization_locations"');
  }
}
