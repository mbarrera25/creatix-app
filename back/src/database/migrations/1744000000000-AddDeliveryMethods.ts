import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDeliveryMethods1744000000000 implements MigrationInterface {
  name = 'AddDeliveryMethods1744000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "delivery_methods" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "tenantId" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
        "name" varchar(100) NOT NULL,
        "code" varchar(30) NOT NULL,
        "description" varchar(255),
        "requiresAddress" boolean NOT NULL DEFAULT false,
        "requiresDate" boolean NOT NULL DEFAULT false,
        "allowsAdditionalCost" boolean NOT NULL DEFAULT false,
        "requiresTracking" boolean NOT NULL DEFAULT false,
        "isActive" boolean NOT NULL DEFAULT true,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_delivery_methods_tenant_id" UNIQUE ("tenantId", "id"),
        CONSTRAINT "CHK_delivery_methods_name" CHECK (
          "name" <> '' AND "name" = btrim(regexp_replace("name", '[[:space:]]+', ' ', 'g'))
        ),
        CONSTRAINT "CHK_delivery_methods_code" CHECK (
          "code" <> '' AND "code" = upper(btrim(regexp_replace("code", '[[:space:]]+', ' ', 'g')))
        )
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_delivery_methods_tenant_name" ON "delivery_methods" ("tenantId", lower("name"));
      CREATE UNIQUE INDEX "UQ_delivery_methods_tenant_code" ON "delivery_methods" ("tenantId", lower("code"))
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "delivery_methods"');
  }
}
