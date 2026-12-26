import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddOrderCosts1775000000000 implements MigrationInterface {
  name = 'AddOrderCosts1775000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "order_costs" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenantId" uuid NOT NULL,
        "orderId" uuid NOT NULL,
        "orderLineId" uuid,
        "concept" character varying(200) NOT NULL,
        "costClass" character varying(20) NOT NULL,
        "costType" character varying(40) NOT NULL,
        "precision" character varying(20) NOT NULL,
        "sourceKind" character varying(30) NOT NULL DEFAULT 'MANUAL',
        "status" character varying(20) NOT NULL DEFAULT 'ACTIVE',
        "costDate" date NOT NULL,
        "currencyId" uuid NOT NULL,
        "currencyCode" character varying(10) NOT NULL,
        "amount" numeric(18,2) NOT NULL,
        "baseCurrencyId" uuid,
        "baseCurrencyCode" character varying(10),
        "exchangeRateId" uuid,
        "exchangeRateValue" numeric(24,8),
        "exchangeRateDate" TIMESTAMP WITH TIME ZONE,
        "exchangeRateSource" character varying(40),
        "baseAmount" numeric(18,2),
        "orderCurrencyCode" character varying(10) NOT NULL,
        "orderExchangeRateValue" numeric(24,8),
        "orderCurrencyAmount" numeric(18,2),
        "replacedByKind" character varying(30),
        "replacedById" uuid,
        "replacedAt" TIMESTAMP WITH TIME ZONE,
        "replacedByUserId" uuid,
        "replacementNotes" text,
        "voidedAt" TIMESTAMP WITH TIME ZONE,
        "voidedByUserId" uuid,
        "voidReason" text,
        "notes" text,
        "createdByUserId" uuid NOT NULL,
        "updatedByUserId" uuid NOT NULL,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_order_costs" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_order_costs_tenant_id" UNIQUE ("tenantId", "id"),
        CONSTRAINT "CHK_order_costs_amount_positive" CHECK ("amount" > 0),
        CONSTRAINT "CHK_order_costs_class" CHECK ("costClass" IN ('DIRECT', 'INDIRECT')),
        CONSTRAINT "CHK_order_costs_precision" CHECK ("precision" IN ('REAL', 'ESTIMATED')),
        CONSTRAINT "CHK_order_costs_source" CHECK ("sourceKind" IN ('MANUAL', 'STOCK_MANUAL')),
        CONSTRAINT "CHK_order_costs_status" CHECK ("status" IN ('ACTIVE', 'REPLACED', 'VOIDED')),
        CONSTRAINT "CHK_order_costs_replaced_kind" CHECK (
          "replacedByKind" IS NULL OR "replacedByKind" IN ('MANUAL_COST', 'PURCHASE_ALLOCATION', 'EXPENSE')
        ),
        CONSTRAINT "FK_order_costs_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_order_costs_order" FOREIGN KEY ("tenantId", "orderId") REFERENCES "orders"("tenantId", "id") ON DELETE CASCADE,
        CONSTRAINT "FK_order_costs_order_line" FOREIGN KEY ("tenantId", "orderLineId") REFERENCES "order_lines"("tenantId", "id") ON DELETE SET NULL,
        CONSTRAINT "FK_order_costs_currency" FOREIGN KEY ("currencyId") REFERENCES "currencies"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_order_costs_base_currency" FOREIGN KEY ("baseCurrencyId") REFERENCES "currencies"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_order_costs_created_by" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_order_costs_updated_by" FOREIGN KEY ("updatedByUserId") REFERENCES "users"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_order_costs_replaced_by_user" FOREIGN KEY ("replacedByUserId") REFERENCES "users"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_order_costs_voided_by_user" FOREIGN KEY ("voidedByUserId") REFERENCES "users"("id") ON DELETE SET NULL
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_order_costs_tenant_order_status"
      ON "order_costs" ("tenantId", "orderId", "status")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_order_costs_tenant_order_class_precision"
      ON "order_costs" ("tenantId", "orderId", "costClass", "precision")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_order_costs_tenant_replacement"
      ON "order_costs" ("tenantId", "replacedByKind", "replacedById")
      WHERE "replacedById" IS NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_order_costs_tenant_replacement"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_order_costs_tenant_order_class_precision"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_order_costs_tenant_order_status"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "order_costs"`);
  }
}
