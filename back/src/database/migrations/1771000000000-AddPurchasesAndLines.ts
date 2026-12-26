import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPurchasesAndLines1771000000000 implements MigrationInterface {
  name = 'AddPurchasesAndLines1771000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "purchase_document_sequences" (
        "tenantId" uuid NOT NULL,
        "prefix" character varying(10) NOT NULL DEFAULT 'CMP',
        "lastNumber" integer NOT NULL DEFAULT 0,
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_purchase_document_sequences_tenant" PRIMARY KEY ("tenantId"),
        CONSTRAINT "FK_purchase_document_sequences_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "purchases" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenantId" uuid NOT NULL,
        "purchaseNumber" character varying(30) NOT NULL,
        "supplierId" uuid NOT NULL,
        "branchId" uuid NOT NULL,
        "purchaseDate" date NOT NULL,
        "supplierReference" character varying(120),
        "currencyId" uuid NOT NULL,
        "currencyCode" character varying(10) NOT NULL,
        "baseCurrencyId" uuid,
        "baseCurrencyCode" character varying(10),
        "exchangeRateId" uuid,
        "exchangeRateValue" numeric(24,8),
        "exchangeRateDate" TIMESTAMP WITH TIME ZONE,
        "exchangeRateSource" character varying(40),
        "status" character varying(20) NOT NULL DEFAULT 'DRAFT',
        "receptionStatus" character varying(24) NOT NULL DEFAULT 'NOT_APPLICABLE',
        "paymentStatus" character varying(20) NOT NULL DEFAULT 'UNPAID',
        "defaultDestination" character varying(24) NOT NULL DEFAULT 'INVENTORY',
        "subtotalAmount" numeric(18,2) NOT NULL DEFAULT '0.00',
        "lineDiscountsTotal" numeric(18,2) NOT NULL DEFAULT '0.00',
        "purchaseDiscountAmount" numeric(18,2) NOT NULL DEFAULT '0.00',
        "discountAmount" numeric(18,2) NOT NULL DEFAULT '0.00',
        "totalAmount" numeric(18,2) NOT NULL DEFAULT '0.00',
        "baseTotalAmount" numeric(18,2),
        "paidAmount" numeric(18,2) NOT NULL DEFAULT '0.00',
        "balanceAmount" numeric(18,2) NOT NULL DEFAULT '0.00',
        "supplierNameSnapshot" character varying(160) NOT NULL,
        "supplierDocumentSnapshot" character varying(60),
        "branchNameSnapshot" character varying(120) NOT NULL,
        "notes" text,
        "confirmedAt" TIMESTAMP WITH TIME ZONE,
        "confirmedByUserId" uuid,
        "cancelledAt" TIMESTAMP WITH TIME ZONE,
        "cancelledByUserId" uuid,
        "cancellationReason" text,
        "createdByUserId" uuid NOT NULL,
        "updatedByUserId" uuid NOT NULL,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_purchases_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_purchases_tenant_id" UNIQUE ("tenantId", "id"),
        CONSTRAINT "UQ_purchases_tenant_number" UNIQUE ("tenantId", "purchaseNumber"),
        CONSTRAINT "CHK_purchases_status" CHECK ("status" IN ('DRAFT', 'CONFIRMED', 'CANCELLED')),
        CONSTRAINT "CHK_purchases_reception_status" CHECK ("receptionStatus" IN ('PENDING', 'PARTIAL', 'RECEIVED', 'NOT_APPLICABLE')),
        CONSTRAINT "CHK_purchases_payment_status" CHECK ("paymentStatus" IN ('UNPAID', 'PARTIAL', 'PAID')),
        CONSTRAINT "CHK_purchases_default_destination" CHECK ("defaultDestination" IN ('INVENTORY', 'ORDER', 'INTERNAL_CONSUMPTION', 'UNASSIGNED')),
        CONSTRAINT "CHK_purchases_amounts_non_negative" CHECK (
          "subtotalAmount" >= 0 AND "lineDiscountsTotal" >= 0 AND "purchaseDiscountAmount" >= 0
          AND "discountAmount" >= 0 AND "totalAmount" >= 0 AND "paidAmount" >= 0 AND "balanceAmount" >= 0
        ),
        CONSTRAINT "FK_purchases_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_purchases_supplier" FOREIGN KEY ("tenantId", "supplierId") REFERENCES "suppliers"("tenantId", "id") ON DELETE RESTRICT,
        CONSTRAINT "FK_purchases_branch" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_purchases_currency" FOREIGN KEY ("currencyId") REFERENCES "currencies"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_purchases_base_currency" FOREIGN KEY ("baseCurrencyId") REFERENCES "currencies"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_purchases_created_by" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_purchases_updated_by" FOREIGN KEY ("updatedByUserId") REFERENCES "users"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_purchases_confirmed_by" FOREIGN KEY ("confirmedByUserId") REFERENCES "users"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_purchases_cancelled_by" FOREIGN KEY ("cancelledByUserId") REFERENCES "users"("id") ON DELETE SET NULL
      )
    `);

    await queryRunner.query(
      `CREATE INDEX "IDX_purchases_tenant_date" ON "purchases" ("tenantId", "purchaseDate" DESC, "createdAt" DESC)`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_purchases_tenant_supplier" ON "purchases" ("tenantId", "supplierId")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_purchases_tenant_status" ON "purchases" ("tenantId", "status", "receptionStatus", "paymentStatus")`,
    );

    await queryRunner.query(`
      CREATE TABLE "purchase_lines" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenantId" uuid NOT NULL,
        "purchaseId" uuid NOT NULL,
        "lineNumber" integer NOT NULL,
        "itemType" character varying(16) NOT NULL,
        "lineKind" character varying(16) NOT NULL DEFAULT 'GOOD',
        "productId" uuid,
        "variantId" uuid,
        "productCodeSnapshot" character varying(40),
        "descriptionSnapshot" character varying(240) NOT NULL,
        "variantLabelSnapshot" character varying(240),
        "skuSnapshot" character varying(80),
        "inventoryControlSnapshot" character varying(20) NOT NULL DEFAULT 'NONE',
        "unitOfMeasureId" uuid,
        "unitSymbolSnapshot" character varying(30) NOT NULL DEFAULT 'ud',
        "unitNameSnapshot" character varying(80),
        "quantity" numeric(18,4) NOT NULL,
        "receivedQuantity" numeric(18,4) NOT NULL DEFAULT '0.0000',
        "assignedQuantity" numeric(18,4) NOT NULL DEFAULT '0.0000',
        "unitPrice" numeric(18,2) NOT NULL,
        "lineDiscountAmount" numeric(18,2) NOT NULL DEFAULT '0.00',
        "lineSubtotal" numeric(18,2) NOT NULL,
        "baseLineSubtotal" numeric(18,2),
        "destination" character varying(24) NOT NULL DEFAULT 'INVENTORY',
        "notes" text,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_purchase_lines_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_purchase_lines_tenant_id" UNIQUE ("tenantId", "id"),
        CONSTRAINT "CHK_purchase_lines_item_type" CHECK ("itemType" IN ('CATALOG', 'FREE')),
        CONSTRAINT "CHK_purchase_lines_line_kind" CHECK ("lineKind" IN ('GOOD', 'SERVICE')),
        CONSTRAINT "CHK_purchase_lines_destination" CHECK ("destination" IN ('INVENTORY', 'ORDER', 'INTERNAL_CONSUMPTION', 'UNASSIGNED')),
        CONSTRAINT "CHK_purchase_lines_catalog_refs" CHECK (
          ("itemType" = 'CATALOG' AND "productId" IS NOT NULL AND "variantId" IS NOT NULL)
          OR ("itemType" = 'FREE' AND "productId" IS NULL AND "variantId" IS NULL)
        ),
        CONSTRAINT "CHK_purchase_lines_quantities" CHECK (
          "quantity" > 0 AND "receivedQuantity" >= 0 AND "assignedQuantity" >= 0
          AND "unitPrice" >= 0 AND "lineDiscountAmount" >= 0 AND "lineSubtotal" >= 0
        ),
        CONSTRAINT "FK_purchase_lines_purchase" FOREIGN KEY ("tenantId", "purchaseId") REFERENCES "purchases"("tenantId", "id") ON DELETE CASCADE,
        CONSTRAINT "FK_purchase_lines_unit" FOREIGN KEY ("unitOfMeasureId") REFERENCES "units_of_measure"("id") ON DELETE SET NULL
      )
    `);

    await queryRunner.query(
      `CREATE INDEX "IDX_purchase_lines_tenant_purchase" ON "purchase_lines" ("tenantId", "purchaseId", "lineNumber")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_purchase_lines_tenant_destination" ON "purchase_lines" ("tenantId", "destination")`,
    );

    await queryRunner.query(`
      CREATE TABLE "purchase_events" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenantId" uuid NOT NULL,
        "purchaseId" uuid NOT NULL,
        "eventType" character varying(40) NOT NULL,
        "actorUserId" uuid NOT NULL,
        "summary" text NOT NULL,
        "metadata" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_purchase_events_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_purchase_events_purchase" FOREIGN KEY ("tenantId", "purchaseId") REFERENCES "purchases"("tenantId", "id") ON DELETE CASCADE,
        CONSTRAINT "FK_purchase_events_actor" FOREIGN KEY ("actorUserId") REFERENCES "users"("id") ON DELETE RESTRICT
      )
    `);

    await queryRunner.query(
      `CREATE INDEX "IDX_purchase_events_tenant_purchase" ON "purchase_events" ("tenantId", "purchaseId", "createdAt" DESC)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_purchase_events_tenant_purchase"`,
    );
    await queryRunner.query(`DROP TABLE "purchase_events"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_purchase_lines_tenant_destination"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_purchase_lines_tenant_purchase"`,
    );
    await queryRunner.query(`DROP TABLE "purchase_lines"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_purchases_tenant_status"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_purchases_tenant_supplier"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_purchases_tenant_date"`);
    await queryRunner.query(`DROP TABLE "purchases"`);
    await queryRunner.query(`DROP TABLE "purchase_document_sequences"`);
  }
}
