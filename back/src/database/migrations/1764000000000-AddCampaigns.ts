import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCampaigns1764000000000 implements MigrationInterface {
  name = 'AddCampaigns1764000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "campaigns" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "tenantId" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
        "name" varchar(160) NOT NULL,
        "normalizedName" varchar(160) NOT NULL,
        "description" text,
        "startDate" date,
        "endDate" date,
        "isPermanent" boolean NOT NULL DEFAULT false,
        "status" varchar(20) NOT NULL DEFAULT 'ACTIVE',
        "createdByUserId" uuid REFERENCES "users"("id") ON DELETE SET NULL,
        "updatedByUserId" uuid REFERENCES "users"("id") ON DELETE SET NULL,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_campaigns_tenant_id" UNIQUE ("tenantId", "id"),
        CONSTRAINT "CHK_campaigns_name" CHECK (
          "name" <> '' AND "name" = btrim(regexp_replace("name", '[[:space:]]+', ' ', 'g'))
        ),
        CONSTRAINT "CHK_campaigns_status" CHECK (
          "status" IN ('PLANNED', 'ACTIVE', 'FINISHED', 'INACTIVE')
        ),
        CONSTRAINT "CHK_campaigns_dates" CHECK (
          "endDate" IS NULL OR "startDate" IS NULL OR "endDate" >= "startDate"
        ),
        CONSTRAINT "CHK_campaigns_permanent_dates" CHECK (
          NOT "isPermanent" OR ("startDate" IS NULL AND "endDate" IS NULL)
        )
      )
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_campaigns_tenant_norm_name"
        ON "campaigns" ("tenantId", "normalizedName");
      CREATE INDEX "IDX_campaigns_tenant_status"
        ON "campaigns" ("tenantId", "status");
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "campaigns"');
  }
}
