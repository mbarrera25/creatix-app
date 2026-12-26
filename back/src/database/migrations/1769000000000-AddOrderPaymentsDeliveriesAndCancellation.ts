import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddOrderPaymentsDeliveriesAndCancellation1769000000000 implements MigrationInterface {
  name = 'AddOrderPaymentsDeliveriesAndCancellation1769000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "orders"
        ADD COLUMN "cancelledAt" timestamptz,
        ADD COLUMN "cancelledByUserId" uuid,
        ADD COLUMN "cancellationReasonId" uuid,
        ADD COLUMN "cancellationReasonNameSnapshot" varchar(120),
        ADD COLUMN "cancellationObservations" varchar(500),
        ADD COLUMN "deliveredAt" timestamptz,
        ADD COLUMN "deliveredByUserId" uuid
    `);

    await queryRunner.query(`
      CREATE TABLE "order_payments" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenantId" uuid NOT NULL,
        "orderId" uuid NOT NULL,
        "paymentMethod" varchar(40) NOT NULL,
        "currencyId" uuid NOT NULL,
        "currencyCode" varchar(12) NOT NULL,
        "amount" numeric(18,2) NOT NULL,
        "exchangeRateId" uuid,
        "exchangeRateToOrder" numeric(24,8) NOT NULL DEFAULT 1.00000000,
        "orderCurrencyAmount" numeric(18,2) NOT NULL,
        "vesExchangeRate" numeric(24,8),
        "vesEquivalentAmount" numeric(18,2),
        "reference" varchar(120),
        "normalizedReference" varchar(120),
        "paymentDate" date NOT NULL,
        "notes" varchar(500),
        "status" varchar(24) NOT NULL DEFAULT 'POSTED',
        "recordedByUserId" uuid NOT NULL,
        "reversedAt" timestamptz,
        "reversedByUserId" uuid,
        "reversalReason" varchar(300),
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_order_payments" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_order_payments_amount" CHECK ("amount" > 0 AND "orderCurrencyAmount" > 0),
        CONSTRAINT "CHK_order_payments_rate" CHECK ("exchangeRateToOrder" > 0),
        CONSTRAINT "CHK_order_payments_status" CHECK ("status" IN ('POSTED', 'REVERSED')),
        CONSTRAINT "CHK_order_payments_method" CHECK (
          "paymentMethod" IN ('CASH', 'TRANSFER', 'PAGO_MOVIL', 'ZELLE', 'BINANCE', 'POS', 'OTHER')
        ),
        CONSTRAINT "FK_order_payments_order" FOREIGN KEY ("tenantId", "orderId")
          REFERENCES "orders"("tenantId", "id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_order_payments_order"
        ON "order_payments" ("tenantId", "orderId")
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_order_payments_active_reference"
        ON "order_payments" ("tenantId", "orderId", "paymentMethod", "normalizedReference")
        WHERE "status" = 'POSTED' AND "normalizedReference" IS NOT NULL
    `);

    await queryRunner.query(`
      CREATE TABLE "order_deliveries" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenantId" uuid NOT NULL,
        "orderId" uuid NOT NULL,
        "deliveryNumber" integer NOT NULL DEFAULT 1,
        "deliveryMethodId" uuid,
        "deliveryMethodNameSnapshot" varchar(120),
        "deliverySnapshot" jsonb NOT NULL,
        "scheduledDate" date,
        "actualDeliveryDate" date,
        "status" varchar(24) NOT NULL DEFAULT 'DELIVERED',
        "trackingNumber" varchar(120),
        "courierAgency" varchar(80),
        "logisticsResponsibleUserId" uuid,
        "logisticsResponsibleName" varchar(140),
        "receivedByName" varchar(140),
        "notes" varchar(500),
        "idempotencyKey" varchar(80),
        "evidenceFileName" varchar(255),
        "evidenceMimeType" varchar(120),
        "evidenceSizeBytes" integer,
        "evidenceContent" bytea,
        "recordedByUserId" uuid NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_order_deliveries" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_order_deliveries_tenant_id" UNIQUE ("tenantId", "id"),
        CONSTRAINT "CHK_order_deliveries_status" CHECK (
          "status" IN ('SCHEDULED', 'IN_TRANSIT', 'DELIVERED', 'FAILED')
        ),
        CONSTRAINT "FK_order_deliveries_order" FOREIGN KEY ("tenantId", "orderId")
          REFERENCES "orders"("tenantId", "id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_order_deliveries_order"
        ON "order_deliveries" ("tenantId", "orderId")
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_order_deliveries_idempotency"
        ON "order_deliveries" ("tenantId", "orderId", "idempotencyKey")
        WHERE "idempotencyKey" IS NOT NULL
    `);

    await queryRunner.query(`
      CREATE TABLE "order_delivery_lines" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenantId" uuid NOT NULL,
        "deliveryId" uuid NOT NULL,
        "orderLineId" uuid NOT NULL,
        "productNameSnapshot" varchar(140) NOT NULL,
        "variantLabelSnapshot" varchar(160) NOT NULL,
        "quantity" numeric(18,4) NOT NULL,
        CONSTRAINT "PK_order_delivery_lines" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_order_delivery_lines_qty" CHECK ("quantity" > 0),
        CONSTRAINT "FK_order_delivery_lines_delivery" FOREIGN KEY ("tenantId", "deliveryId")
          REFERENCES "order_deliveries"("tenantId", "id") ON DELETE CASCADE,
        CONSTRAINT "FK_order_delivery_lines_order_line" FOREIGN KEY ("tenantId", "orderLineId")
          REFERENCES "order_lines"("tenantId", "id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_order_delivery_lines_delivery"
        ON "order_delivery_lines" ("tenantId", "deliveryId")
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_order_delivery_lines_delivery"`,
    );
    await queryRunner.query(`DROP TABLE "order_delivery_lines"`);
    await queryRunner.query(
      `DROP INDEX "public"."UQ_order_deliveries_idempotency"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_order_deliveries_order"`);
    await queryRunner.query(`DROP TABLE "order_deliveries"`);
    await queryRunner.query(
      `DROP INDEX "public"."UQ_order_payments_active_reference"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_order_payments_order"`);
    await queryRunner.query(`DROP TABLE "order_payments"`);
    await queryRunner.query(`
      ALTER TABLE "orders"
        DROP COLUMN "deliveredByUserId",
        DROP COLUMN "deliveredAt",
        DROP COLUMN "cancellationObservations",
        DROP COLUMN "cancellationReasonNameSnapshot",
        DROP COLUMN "cancellationReasonId",
        DROP COLUMN "cancelledByUserId",
        DROP COLUMN "cancelledAt"
    `);
  }
}
