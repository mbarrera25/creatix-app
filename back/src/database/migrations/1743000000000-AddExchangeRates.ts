import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddExchangeRates1743000000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      ALTER TABLE currencies DROP CONSTRAINT currencies_code_check,
        ALTER COLUMN code TYPE varchar(12),
        ADD COLUMN kind varchar(6) NOT NULL DEFAULT 'FIAT',
        ADD CONSTRAINT currencies_code_kind_check CHECK (
          (kind = 'FIAT' AND code ~ '^[A-Z]{3}$') OR
          (kind = 'CRYPTO' AND code ~ '^[A-Z][A-Z0-9]{2,11}$')
        );
      INSERT INTO currencies (code, name, symbol, precision, kind)
      VALUES ('USDT', 'Tether', 'USDT', 6, 'CRYPTO');

      CREATE TABLE exchange_rate_settings (
        "tenantId" uuid PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
        mode varchar NOT NULL CHECK (mode IN ('MANUAL', 'AUTOMATIC')),
        pairs varchar[] NOT NULL CHECK (pairs <@ ARRAY['USD/VES','EUR/VES','USDT/VES']::varchar[])
      );
      CREATE TABLE exchange_rate_runs (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        slot varchar UNIQUE,
        "startedAt" timestamptz NOT NULL,
        "finishedAt" timestamptz,
        state varchar NOT NULL CHECK (state IN ('RUNNING', 'COMPLETED', 'FAILED', 'INTERRUPTED')),
        "failureReason" varchar,
        CHECK ((state = 'RUNNING') = ("finishedAt" IS NULL)),
        results jsonb NOT NULL
      );
      CREATE INDEX exchange_rate_runs_in_progress ON exchange_rate_runs (id) WHERE state = 'RUNNING';
      CREATE TABLE tenant_exchange_rate_runs (
        "tenantId" uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        "runId" uuid NOT NULL REFERENCES exchange_rate_runs(id),
        "finishedAt" timestamptz NOT NULL,
        results jsonb NOT NULL,
        PRIMARY KEY ("tenantId", "runId")
      );
      CREATE INDEX tenant_exchange_rate_runs_latest
        ON tenant_exchange_rate_runs ("tenantId", "finishedAt" DESC, "runId" DESC);

      CREATE TABLE exchange_rate_readings (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        revision bigint GENERATED ALWAYS AS IDENTITY,
        "runId" uuid NOT NULL REFERENCES exchange_rate_runs(id),
        "sourceCurrencyId" uuid NOT NULL REFERENCES currencies(id),
        "targetCurrencyId" uuid NOT NULL REFERENCES currencies(id),
        provider varchar NOT NULL CHECK (provider IN ('BCV', 'BINANCE_P2P')),
        rate numeric(30,8) NOT NULL CHECK (rate > 0 AND rate < 'Infinity'::numeric),
        "effectiveAt" timestamptz NOT NULL,
        "capturedAt" timestamptz NOT NULL,
        "sourceReference" text NOT NULL,
        metadata jsonb NOT NULL,
        CHECK ("sourceCurrencyId" <> "targetCurrencyId"),
        UNIQUE ("runId", provider, "sourceCurrencyId", "targetCurrencyId")
      );
      CREATE INDEX exchange_rate_readings_latest ON exchange_rate_readings
        (provider, "sourceCurrencyId", "targetCurrencyId", "effectiveAt", revision DESC);

      CREATE TABLE tenant_exchange_rates (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        revision bigint GENERATED ALWAYS AS IDENTITY,
        "tenantId" uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        "sourceCurrencyId" uuid NOT NULL,
        "targetCurrencyId" uuid NOT NULL,
        provider varchar NOT NULL CHECK (provider IN ('MANUAL', 'BCV', 'BINANCE_P2P', 'OTHER')),
        "captureMethod" varchar NOT NULL CHECK ("captureMethod" IN ('MANUAL', 'AUTOMATIC')),
        rate numeric(30,8) NOT NULL CHECK (rate > 0 AND rate < 'Infinity'::numeric),
        "effectiveAt" timestamptz NOT NULL,
        "capturedAt" timestamptz NOT NULL,
        "sourceReference" text,
        notes text,
        "createdBy" uuid REFERENCES users(id) ON DELETE SET NULL,
        "createdAt" timestamptz NOT NULL DEFAULT clock_timestamp(),
        "readingId" uuid REFERENCES exchange_rate_readings(id),
        CHECK ("sourceCurrencyId" <> "targetCurrencyId"),
        CHECK (("captureMethod" = 'AUTOMATIC') = ("readingId" IS NOT NULL)),
        FOREIGN KEY ("tenantId", "sourceCurrencyId") REFERENCES tenant_currencies ("tenantId", "currencyId"),
        FOREIGN KEY ("tenantId", "targetCurrencyId") REFERENCES tenant_currencies ("tenantId", "currencyId"),
        UNIQUE ("tenantId", "readingId")
      );
      CREATE INDEX tenant_exchange_rates_resolution ON tenant_exchange_rates
        ("tenantId", "sourceCurrencyId", "targetCurrencyId", provider, "captureMethod", "effectiveAt" DESC, revision DESC);
      CREATE INDEX tenant_exchange_rates_history ON tenant_exchange_rates ("tenantId", revision DESC);
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`
      DROP TABLE tenant_exchange_rates, exchange_rate_readings, tenant_exchange_rate_runs,
        exchange_rate_runs, exchange_rate_settings;
      DELETE FROM currencies WHERE code = 'USDT' AND kind = 'CRYPTO';
      ALTER TABLE currencies DROP CONSTRAINT currencies_code_kind_check, DROP COLUMN kind,
        ALTER COLUMN code TYPE varchar(3),
        ADD CONSTRAINT currencies_code_check CHECK (code ~ '^[A-Z]{3}$');
    `);
  }
}
