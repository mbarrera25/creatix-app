import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSalesChannels1745000000000 implements MigrationInterface {
  name = 'AddSalesChannels1745000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "sales_channels" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "tenantId" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
        "name" varchar(100) NOT NULL,
        "code" varchar(30) NOT NULL,
        "description" varchar(255),
        "isActive" boolean NOT NULL DEFAULT true,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_sales_channels_tenant_id" UNIQUE ("tenantId", "id"),
        CONSTRAINT "CHK_sales_channels_name" CHECK (
          "name" <> '' AND "name" = btrim(regexp_replace("name", '[[:space:]]+', ' ', 'g'))
        ),
        CONSTRAINT "CHK_sales_channels_code" CHECK (
          "code" <> '' AND "code" = upper(btrim(regexp_replace("code", '[[:space:]]+', ' ', 'g')))
        )
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_sales_channels_tenant_name" ON "sales_channels" ("tenantId", lower("name"));
      CREATE UNIQUE INDEX "UQ_sales_channels_tenant_code" ON "sales_channels" ("tenantId", lower("code"))
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "sales_channels"');
  }
}
