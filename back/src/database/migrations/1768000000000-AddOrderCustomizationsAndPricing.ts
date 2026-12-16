import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddOrderCustomizationsAndPricing1768000000000 implements MigrationInterface {
  name = 'AddOrderCustomizationsAndPricing1768000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "orders"
        ADD COLUMN "lineDiscountsTotal" numeric(18,2) NOT NULL DEFAULT 0.00,
        ADD COLUMN "orderDiscountAmount" numeric(18,2) NOT NULL DEFAULT 0.00,
        ADD COLUMN "baseCurrencyId" uuid,
        ADD COLUMN "baseCurrencyCode" varchar(12),
        ADD COLUMN "exchangeRateId" uuid,
        ADD COLUMN "exchangeRateValue" numeric(24,8),
        ADD COLUMN "exchangeRateDate" timestamptz,
        ADD COLUMN "exchangeRateSource" varchar(40),
        ADD COLUMN "baseTotalAmount" numeric(18,2)
    `);

    await queryRunner.query(`
      CREATE TABLE "order_line_customizations" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenantId" uuid NOT NULL,
        "orderId" uuid NOT NULL,
        "orderLineId" uuid NOT NULL,
        "sequenceNumber" integer NOT NULL DEFAULT 1,
        "techniqueId" uuid NOT NULL,
        "techniqueNameSnapshot" varchar(120) NOT NULL,
        "locationId" uuid NOT NULL,
        "locationNameSnapshot" varchar(120) NOT NULL,
        "widthCm" numeric(10,2),
        "heightCm" numeric(10,2),
        "printCount" integer NOT NULL DEFAULT 1,
        "unitIndex" integer,
        "approvalStatus" varchar(24) NOT NULL DEFAULT 'PENDING',
        "approvedAt" timestamptz,
        "approvedByUserId" uuid,
        "notes" varchar(500),
        "productionBatchRef" varchar(80),
        "dtfReady" boolean NOT NULL DEFAULT false,
        "createdByUserId" uuid NOT NULL,
        "updatedByUserId" uuid NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_order_line_customizations" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_order_line_customizations_tenant_id" UNIQUE ("tenantId", "id"),
        CONSTRAINT "CHK_order_line_customizations_print_count" CHECK ("printCount" >= 1),
        CONSTRAINT "CHK_order_line_customizations_unit_index" CHECK ("unitIndex" IS NULL OR "unitIndex" >= 1),
        CONSTRAINT "CHK_order_line_customizations_approval" CHECK (
          "approvalStatus" IN ('PENDING', 'APPROVED', 'CHANGES_REQUESTED')
        ),
        CONSTRAINT "CHK_order_line_customizations_dims" CHECK (
          ("widthCm" IS NULL OR "widthCm" > 0) AND ("heightCm" IS NULL OR "heightCm" > 0)
        ),
        CONSTRAINT "FK_order_line_customizations_order" FOREIGN KEY ("tenantId", "orderId")
          REFERENCES "orders"("tenantId", "id") ON DELETE CASCADE,
        CONSTRAINT "FK_order_line_customizations_line" FOREIGN KEY ("tenantId", "orderLineId")
          REFERENCES "order_lines"("tenantId", "id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_order_line_customizations_line"
        ON "order_line_customizations" ("tenantId", "orderLineId")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_order_line_customizations_order"
        ON "order_line_customizations" ("tenantId", "orderId")
    `);

    await queryRunner.query(`
      CREATE TABLE "order_customization_attachments" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenantId" uuid NOT NULL,
        "orderId" uuid NOT NULL,
        "customizationId" uuid NOT NULL,
        "kind" varchar(24) NOT NULL,
        "originalFileName" varchar(255) NOT NULL,
        "mimeType" varchar(120) NOT NULL,
        "sizeBytes" integer NOT NULL,
        "sha256" varchar(64) NOT NULL,
        "content" bytea,
        "uploadedByUserId" uuid NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "removedAt" TIMESTAMP,
        CONSTRAINT "PK_order_customization_attachments" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_order_customization_attachments_kind" CHECK (
          "kind" IN ('ORIGINAL', 'PRINTABLE')
        ),
        CONSTRAINT "CHK_order_customization_attachments_size" CHECK ("sizeBytes" >= 0),
        CONSTRAINT "FK_order_customization_attachments_customization"
          FOREIGN KEY ("tenantId", "customizationId")
          REFERENCES "order_line_customizations"("tenantId", "id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_order_customization_attachments_cust"
        ON "order_customization_attachments" ("tenantId", "customizationId")
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_order_customization_attachments_cust"`,
    );
    await queryRunner.query(`DROP TABLE "order_customization_attachments"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_order_line_customizations_order"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_order_line_customizations_line"`,
    );
    await queryRunner.query(`DROP TABLE "order_line_customizations"`);
    await queryRunner.query(`
      ALTER TABLE "orders"
        DROP COLUMN "baseTotalAmount",
        DROP COLUMN "exchangeRateSource",
        DROP COLUMN "exchangeRateDate",
        DROP COLUMN "exchangeRateValue",
        DROP COLUMN "exchangeRateId",
        DROP COLUMN "baseCurrencyCode",
        DROP COLUMN "baseCurrencyId",
        DROP COLUMN "orderDiscountAmount",
        DROP COLUMN "lineDiscountsTotal"
    `);
  }
}
