import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddExpensesAndPurchasePayments1773000000000 implements MigrationInterface {
  name = 'AddExpensesAndPurchasePayments1773000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "expense_document_sequences" (
        "tenantId" uuid NOT NULL,
        "prefix" character varying(10) NOT NULL DEFAULT 'GST',
        "lastNumber" integer NOT NULL DEFAULT 0,
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_expense_document_sequences_tenant" PRIMARY KEY ("tenantId"),
        CONSTRAINT "FK_expense_document_sequences_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "expenses" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenantId" uuid NOT NULL,
        "expenseNumber" character varying(30) NOT NULL,
        "expenseDate" date NOT NULL,
        "concept" character varying(200) NOT NULL,
        "category" character varying(40) NOT NULL,
        "scope" character varying(20) NOT NULL DEFAULT 'GENERAL',
        "branchId" uuid,
        "branchNameSnapshot" character varying(120),
        "supplierId" uuid,
        "supplierNameSnapshot" character varying(160),
        "orderId" uuid,
        "orderNumberSnapshot" character varying(30),
        "currencyId" uuid NOT NULL,
        "currencyCode" character varying(10) NOT NULL,
        "baseCurrencyId" uuid,
        "baseCurrencyCode" character varying(10),
        "exchangeRateId" uuid,
        "exchangeRateValue" numeric(24,8),
        "exchangeRateDate" TIMESTAMP WITH TIME ZONE,
        "exchangeRateSource" character varying(40),
        "amount" numeric(18,2) NOT NULL,
        "baseAmount" numeric(18,2),
        "paymentMethod" character varying(40),
        "receiptReference" character varying(120),
        "notes" text,
        "status" character varying(20) NOT NULL DEFAULT 'POSTED',
        "cancelledAt" TIMESTAMP WITH TIME ZONE,
        "cancelledByUserId" uuid,
        "cancellationReason" text,
        "createdByUserId" uuid NOT NULL,
        "updatedByUserId" uuid NOT NULL,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_expenses_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_expenses_tenant_id" UNIQUE ("tenantId", "id"),
        CONSTRAINT "UQ_expenses_tenant_number" UNIQUE ("tenantId", "expenseNumber"),
        CONSTRAINT "CHK_expenses_scope" CHECK ("scope" IN ('GENERAL', 'ORDER')),
        CONSTRAINT "CHK_expenses_status" CHECK ("status" IN ('POSTED', 'CANCELLED')),
        CONSTRAINT "CHK_expenses_amount" CHECK ("amount" > 0),
        CONSTRAINT "CHK_expenses_scope_order" CHECK (
          ("scope" = 'ORDER' AND "orderId" IS NOT NULL)
          OR ("scope" = 'GENERAL' AND "orderId" IS NULL)
        ),
        CONSTRAINT "FK_expenses_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_expenses_branch" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_expenses_supplier" FOREIGN KEY ("tenantId", "supplierId") REFERENCES "suppliers"("tenantId", "id") ON DELETE RESTRICT,
        CONSTRAINT "FK_expenses_order" FOREIGN KEY ("tenantId", "orderId") REFERENCES "orders"("tenantId", "id") ON DELETE RESTRICT,
        CONSTRAINT "FK_expenses_currency" FOREIGN KEY ("currencyId") REFERENCES "currencies"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_expenses_base_currency" FOREIGN KEY ("baseCurrencyId") REFERENCES "currencies"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_expenses_created_by" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_expenses_updated_by" FOREIGN KEY ("updatedByUserId") REFERENCES "users"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_expenses_cancelled_by" FOREIGN KEY ("cancelledByUserId") REFERENCES "users"("id") ON DELETE SET NULL
      )
    `);

    await queryRunner.query(
      `CREATE INDEX "IDX_expenses_tenant_date" ON "expenses" ("tenantId", "expenseDate" DESC, "createdAt" DESC)`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_expenses_tenant_category_scope" ON "expenses" ("tenantId", "category", "scope", "status")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_expenses_tenant_order" ON "expenses" ("tenantId", "orderId")`,
    );

    await queryRunner.query(`
      CREATE TABLE "purchase_payments" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenantId" uuid NOT NULL,
        "purchaseId" uuid NOT NULL,
        "supplierId" uuid NOT NULL,
        "paymentMethod" character varying(40) NOT NULL,
        "currencyId" uuid NOT NULL,
        "currencyCode" character varying(12) NOT NULL,
        "amount" numeric(18,2) NOT NULL,
        "purchaseCurrencyCode" character varying(12) NOT NULL,
        "exchangeRateId" uuid,
        "exchangeRateValue" numeric(24,8) NOT NULL DEFAULT '1.00000000',
        "rateDirection" character varying(12) NOT NULL DEFAULT 'MULTIPLY',
        "purchaseCurrencyAmount" numeric(18,2) NOT NULL,
        "baseCurrencyCode" character varying(12),
        "baseExchangeRate" numeric(24,8),
        "baseEquivalentAmount" numeric(18,2),
        "reference" character varying(120),
        "normalizedReference" character varying(120),
        "paymentDate" date NOT NULL,
        "notes" character varying(500),
        "status" character varying(20) NOT NULL DEFAULT 'POSTED',
        "idempotencyKey" character varying(100),
        "reversedAt" TIMESTAMP WITH TIME ZONE,
        "reversedByUserId" uuid,
        "reversalReason" text,
        "recordedByUserId" uuid NOT NULL,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_purchase_payments_id" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_pp_status" CHECK ("status" IN ('POSTED', 'REVERSED')),
        CONSTRAINT "CHK_pp_rate_dir" CHECK ("rateDirection" IN ('MULTIPLY', 'DIVIDE')),
        CONSTRAINT "CHK_pp_amounts" CHECK ("amount" > 0 AND "purchaseCurrencyAmount" > 0 AND "exchangeRateValue" > 0),
        CONSTRAINT "FK_pp_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_pp_purchase" FOREIGN KEY ("tenantId", "purchaseId") REFERENCES "purchases"("tenantId", "id") ON DELETE RESTRICT,
        CONSTRAINT "FK_pp_supplier" FOREIGN KEY ("tenantId", "supplierId") REFERENCES "suppliers"("tenantId", "id") ON DELETE RESTRICT,
        CONSTRAINT "FK_pp_currency" FOREIGN KEY ("currencyId") REFERENCES "currencies"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_pp_recorded_by" FOREIGN KEY ("recordedByUserId") REFERENCES "users"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_pp_reversed_by" FOREIGN KEY ("reversedByUserId") REFERENCES "users"("id") ON DELETE SET NULL
      )
    `);

    await queryRunner.query(
      `CREATE INDEX "IDX_pp_tenant_purchase" ON "purchase_payments" ("tenantId", "purchaseId", "createdAt" DESC)`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_pp_tenant_supplier" ON "purchase_payments" ("tenantId", "supplierId", "paymentDate" DESC)`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_pp_tenant_idempotency" ON "purchase_payments" ("tenantId", "idempotencyKey") WHERE "idempotencyKey" IS NOT NULL`,
    );

    await queryRunner.query(
      `ALTER TABLE "purchase_order_allocations" ADD COLUMN IF NOT EXISTS "baseQuantity" numeric(18,4)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "purchase_order_allocations" DROP COLUMN IF EXISTS "baseQuantity"`,
    );
    await queryRunner.query(`DROP INDEX "public"."UQ_pp_tenant_idempotency"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_pp_tenant_supplier"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_pp_tenant_purchase"`);
    await queryRunner.query(`DROP TABLE "purchase_payments"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_expenses_tenant_order"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_expenses_tenant_category_scope"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_expenses_tenant_date"`);
    await queryRunner.query(`DROP TABLE "expenses"`);
    await queryRunner.query(`DROP TABLE "expense_document_sequences"`);
  }
}
