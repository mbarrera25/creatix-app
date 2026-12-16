import { MigrationInterface, QueryRunner } from 'typeorm';
import { seedCurrencies } from '../seed-currencies';

export class AddCurrencies1742000000000 implements MigrationInterface {
  name = 'AddCurrencies1742000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "currencies" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "code" varchar(3) NOT NULL UNIQUE CHECK ("code" ~ '^[A-Z]{3}$'),
        "name" varchar(100) NOT NULL,
        "symbol" varchar(12) NOT NULL,
        "precision" smallint NOT NULL CHECK ("precision" >= 0),
        "isActive" boolean NOT NULL DEFAULT true,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now()
      );

      CREATE TABLE "tenant_currencies" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "tenantId" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
        "currencyId" uuid NOT NULL REFERENCES "currencies"("id") ON DELETE RESTRICT,
        "enabled" boolean NOT NULL DEFAULT true,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_tenant_currencies_currency" UNIQUE ("tenantId", "currencyId"),
        CONSTRAINT "UQ_tenant_currencies_enabled" UNIQUE ("tenantId", "currencyId", "enabled")
      );

      ALTER TABLE "tenants"
        ADD COLUMN "baseCurrencyId" uuid,
        ADD COLUMN "defaultCurrencyId" uuid,
        ADD COLUMN "currencySettingsEnabled" boolean GENERATED ALWAYS AS (true) STORED,
        ADD CONSTRAINT "CHK_tenants_currency_settings_pair"
          CHECK (("baseCurrencyId" IS NULL) = ("defaultCurrencyId" IS NULL)),
        ADD CONSTRAINT "FK_tenants_base_currency"
          FOREIGN KEY ("id", "baseCurrencyId", "currencySettingsEnabled")
          REFERENCES "tenant_currencies"("tenantId", "currencyId", "enabled"),
        ADD CONSTRAINT "FK_tenants_default_currency"
          FOREIGN KEY ("id", "defaultCurrencyId", "currencySettingsEnabled")
          REFERENCES "tenant_currencies"("tenantId", "currencyId", "enabled");
    `);
    await seedCurrencies(queryRunner);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "tenants"
        DROP CONSTRAINT "FK_tenants_base_currency",
        DROP CONSTRAINT "FK_tenants_default_currency",
        DROP CONSTRAINT "CHK_tenants_currency_settings_pair",
        DROP COLUMN "currencySettingsEnabled",
        DROP COLUMN "baseCurrencyId",
        DROP COLUMN "defaultCurrencyId";
      DROP TABLE "tenant_currencies";
      DROP TABLE "currencies";
    `);
  }
}
