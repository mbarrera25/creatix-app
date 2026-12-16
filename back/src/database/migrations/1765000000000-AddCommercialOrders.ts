import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCommercialOrders1765000000000 implements MigrationInterface {
  name = 'AddCommercialOrders1765000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "order_document_sequences" (
        "tenantId" uuid PRIMARY KEY REFERENCES "tenants"("id") ON DELETE CASCADE,
        "prefix" varchar(12) NOT NULL DEFAULT 'PED',
        "lastNumber" integer NOT NULL DEFAULT 0,
        "updatedAt" timestamp NOT NULL DEFAULT now()
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "orders" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "tenantId" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
        "orderNumber" varchar(32) NOT NULL,
        "clientId" uuid NOT NULL,
        "branchId" uuid NOT NULL,
        "campaignId" uuid,
        "salesChannelId" uuid NOT NULL,
        "deliveryMethodId" uuid NOT NULL,
        "currencyId" uuid NOT NULL REFERENCES "currencies"("id") ON DELETE RESTRICT,
        "currencyCode" varchar(12) NOT NULL,
        "orderDate" date NOT NULL DEFAULT CURRENT_DATE,
        "estimatedDeliveryDate" date,
        "status" varchar(24) NOT NULL DEFAULT 'DRAFT',
        "paymentStatus" varchar(24) NOT NULL DEFAULT 'UNPAID',
        "productionStatus" varchar(24) NOT NULL DEFAULT 'PENDING',
        "deliveryAddressId" uuid,
        "deliveryContactId" uuid,
        "deliveryMethodSnapshot" jsonb NOT NULL,
        "deliverySnapshot" jsonb NOT NULL,
        "notes" text,
        "subtotalAmount" numeric(18, 2) NOT NULL DEFAULT '0.00',
        "discountAmount" numeric(18, 2) NOT NULL DEFAULT '0.00',
        "totalAmount" numeric(18, 2) NOT NULL DEFAULT '0.00',
        "paidAmount" numeric(18, 2) NOT NULL DEFAULT '0.00',
        "balanceAmount" numeric(18, 2) NOT NULL DEFAULT '0.00',
        "createdByUserId" uuid NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
        "ownerUserId" uuid NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
        "updatedByUserId" uuid NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
        "confirmedAt" timestamp,
        "confirmedByUserId" uuid REFERENCES "users"("id") ON DELETE SET NULL,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_orders_tenant_id" UNIQUE ("tenantId", "id"),
        CONSTRAINT "UQ_orders_tenant_number" UNIQUE ("tenantId", "orderNumber"),
        CONSTRAINT "FK_orders_client" FOREIGN KEY ("tenantId", "clientId")
          REFERENCES "clients"("tenantId", "id") ON DELETE RESTRICT,
        CONSTRAINT "FK_orders_branch" FOREIGN KEY ("tenantId", "branchId")
          REFERENCES "branches"("tenantId", "id") ON DELETE RESTRICT,
        CONSTRAINT "FK_orders_campaign" FOREIGN KEY ("tenantId", "campaignId")
          REFERENCES "campaigns"("tenantId", "id") ON DELETE RESTRICT,
        CONSTRAINT "FK_orders_sales_channel" FOREIGN KEY ("tenantId", "salesChannelId")
          REFERENCES "sales_channels"("tenantId", "id") ON DELETE RESTRICT,
        CONSTRAINT "FK_orders_delivery_method" FOREIGN KEY ("tenantId", "deliveryMethodId")
          REFERENCES "delivery_methods"("tenantId", "id") ON DELETE RESTRICT,
        CONSTRAINT "CHK_orders_status" CHECK (
          "status" IN ('DRAFT', 'CONFIRMED', 'DELIVERED', 'CANCELLED')
        ),
        CONSTRAINT "CHK_orders_payment_status" CHECK (
          "paymentStatus" IN ('UNPAID', 'PARTIAL', 'PAID', 'REFUNDED')
        ),
        CONSTRAINT "CHK_orders_production_status" CHECK (
          "productionStatus" IN ('PENDING', 'IN_DESIGN', 'IN_PRODUCTION', 'READY', 'NOT_APPLICABLE')
        ),
        CONSTRAINT "CHK_orders_dates" CHECK (
          "estimatedDeliveryDate" IS NULL OR "estimatedDeliveryDate" >= "orderDate"
        ),
        CONSTRAINT "CHK_orders_amounts_non_negative" CHECK (
          "subtotalAmount" >= 0 AND "discountAmount" >= 0 AND "totalAmount" >= 0 AND "paidAmount" >= 0
        )
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_orders_tenant_status"
        ON "orders" ("tenantId", "status");
      CREATE INDEX "IDX_orders_tenant_owner"
        ON "orders" ("tenantId", "ownerUserId");
      CREATE INDEX "IDX_orders_tenant_client"
        ON "orders" ("tenantId", "clientId");
      CREATE INDEX "IDX_orders_tenant_campaign"
        ON "orders" ("tenantId", "campaignId")
        WHERE "campaignId" IS NOT NULL;
      CREATE INDEX "IDX_orders_tenant_date"
        ON "orders" ("tenantId", "orderDate" DESC, "createdAt" DESC);
    `);

    await queryRunner.query(`
      CREATE TABLE "order_lines" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "tenantId" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
        "orderId" uuid NOT NULL,
        "lineNumber" integer NOT NULL,
        "productId" uuid NOT NULL,
        "variantId" uuid NOT NULL,
        "productCodeSnapshot" varchar(30) NOT NULL,
        "productNameSnapshot" varchar(120) NOT NULL,
        "variantLabelSnapshot" varchar(255) NOT NULL,
        "skuSnapshot" varchar(80),
        "productTypeSnapshot" varchar(20) NOT NULL,
        "inventoryControlSnapshot" varchar(20) NOT NULL,
        "isCustomizable" boolean NOT NULL DEFAULT false,
        "requiresCustomization" boolean NOT NULL DEFAULT false,
        "quantity" numeric(18, 4) NOT NULL,
        "unitPrice" numeric(18, 2) NOT NULL,
        "lineDiscountAmount" numeric(18, 2) NOT NULL DEFAULT '0.00',
        "lineSubtotal" numeric(18, 2) NOT NULL,
        "deliveredQuantity" numeric(18, 4) NOT NULL DEFAULT '0',
        "notes" text,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_order_lines_tenant_id" UNIQUE ("tenantId", "id"),
        CONSTRAINT "UQ_order_lines_order_line_number" UNIQUE ("tenantId", "orderId", "lineNumber"),
        CONSTRAINT "FK_order_lines_order" FOREIGN KEY ("tenantId", "orderId")
          REFERENCES "orders"("tenantId", "id") ON DELETE CASCADE,
        CONSTRAINT "FK_order_lines_product" FOREIGN KEY ("tenantId", "productId")
          REFERENCES "products"("tenantId", "id") ON DELETE RESTRICT,
        CONSTRAINT "FK_order_lines_variant" FOREIGN KEY ("tenantId", "productId", "variantId")
          REFERENCES "product_variants"("tenantId", "productId", "id") ON DELETE RESTRICT,
        CONSTRAINT "CHK_order_lines_quantity" CHECK ("quantity" > 0),
        CONSTRAINT "CHK_order_lines_unit_price" CHECK ("unitPrice" >= 0),
        CONSTRAINT "CHK_order_lines_discount" CHECK ("lineDiscountAmount" >= 0),
        CONSTRAINT "CHK_order_lines_subtotal" CHECK ("lineSubtotal" >= 0),
        CONSTRAINT "CHK_order_lines_delivered" CHECK ("deliveredQuantity" >= 0 AND "deliveredQuantity" <= "quantity")
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_order_lines_tenant_order"
        ON "order_lines" ("tenantId", "orderId");
      CREATE INDEX "IDX_order_lines_tenant_variant"
        ON "order_lines" ("tenantId", "variantId");
    `);

    await queryRunner.query(`
      CREATE TABLE "order_events" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "tenantId" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
        "orderId" uuid NOT NULL,
        "eventType" varchar(40) NOT NULL,
        "actorUserId" uuid NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
        "previousOwnerUserId" uuid REFERENCES "users"("id") ON DELETE SET NULL,
        "newOwnerUserId" uuid REFERENCES "users"("id") ON DELETE SET NULL,
        "summary" varchar(255) NOT NULL,
        "metadata" jsonb,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "FK_order_events_order" FOREIGN KEY ("tenantId", "orderId")
          REFERENCES "orders"("tenantId", "id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_order_events_tenant_order"
        ON "order_events" ("tenantId", "orderId", "createdAt" DESC);
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "order_events"');
    await queryRunner.query('DROP TABLE "order_lines"');
    await queryRunner.query('DROP TABLE "orders"');
    await queryRunner.query('DROP TABLE "order_document_sequences"');
  }
}
