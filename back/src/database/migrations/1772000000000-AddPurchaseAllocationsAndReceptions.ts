import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPurchaseAllocationsAndReceptions1772000000000 implements MigrationInterface {
  name = 'AddPurchaseAllocationsAndReceptions1772000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Habilitar PURCHASE_RECEPTION como origen del motor de inventario existente (CREAT-29)
    await queryRunner.query(
      `ALTER TABLE "inventory_movements" DROP CONSTRAINT IF EXISTS "CHK_inventory_movements_source"`,
    );
    await queryRunner.query(`
      ALTER TABLE "inventory_movements"
      ADD CONSTRAINT "CHK_inventory_movements_source" CHECK ("sourceType" IN (
        'MANUAL', 'OPENING', 'ADJUSTMENT', 'TRANSFER', 'RESERVATION', 'COUNT', 'CONSUMPTION', 'REVERSAL', 'PURCHASE_RECEPTION'
      ))
    `);

    // 2. Asignaciones de líneas de compra a uno o varios pedidos (CREAT-59 / CRX-070)
    await queryRunner.query(`
      CREATE TABLE "purchase_order_allocations" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenantId" uuid NOT NULL,
        "purchaseId" uuid NOT NULL,
        "purchaseLineId" uuid NOT NULL,
        "orderId" uuid NOT NULL,
        "orderLineId" uuid,
        "quantity" numeric(18,4) NOT NULL,
        "allocatedAmount" numeric(18,2) NOT NULL,
        "baseAllocatedAmount" numeric(18,2),
        "currencyCode" character varying(10) NOT NULL,
        "baseCurrencyCode" character varying(10),
        "notes" text,
        "createdByUserId" uuid NOT NULL,
        "updatedByUserId" uuid NOT NULL,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_purchase_order_allocations_id" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_purchase_order_allocations_qty" CHECK ("quantity" > 0 AND "allocatedAmount" >= 0),
        CONSTRAINT "FK_poa_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_poa_purchase" FOREIGN KEY ("tenantId", "purchaseId") REFERENCES "purchases"("tenantId", "id") ON DELETE CASCADE,
        CONSTRAINT "FK_poa_purchase_line" FOREIGN KEY ("tenantId", "purchaseLineId") REFERENCES "purchase_lines"("tenantId", "id") ON DELETE CASCADE,
        CONSTRAINT "FK_poa_order" FOREIGN KEY ("tenantId", "orderId") REFERENCES "orders"("tenantId", "id") ON DELETE RESTRICT,
        CONSTRAINT "FK_poa_order_line" FOREIGN KEY ("tenantId", "orderLineId") REFERENCES "order_lines"("tenantId", "id") ON DELETE SET NULL,
        CONSTRAINT "FK_poa_created_by" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_poa_updated_by" FOREIGN KEY ("updatedByUserId") REFERENCES "users"("id") ON DELETE RESTRICT
      )
    `);

    await queryRunner.query(
      `CREATE INDEX "IDX_poa_tenant_purchase" ON "purchase_order_allocations" ("tenantId", "purchaseId")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_poa_tenant_purchase_line" ON "purchase_order_allocations" ("tenantId", "purchaseLineId")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_poa_tenant_order" ON "purchase_order_allocations" ("tenantId", "orderId")`,
    );

    // 3. Secuencias y recepciones físicas de compra a inventario (CREAT-60 / CRX-071)
    await queryRunner.query(`
      CREATE TABLE "purchase_reception_sequences" (
        "tenantId" uuid NOT NULL,
        "prefix" character varying(10) NOT NULL DEFAULT 'REC',
        "lastNumber" integer NOT NULL DEFAULT 0,
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_purchase_reception_sequences_tenant" PRIMARY KEY ("tenantId"),
        CONSTRAINT "FK_purchase_reception_sequences_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "purchase_receptions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenantId" uuid NOT NULL,
        "purchaseId" uuid NOT NULL,
        "receptionNumber" character varying(30) NOT NULL,
        "warehouseId" uuid NOT NULL,
        "locationId" uuid,
        "warehouseNameSnapshot" character varying(120) NOT NULL,
        "receptionDate" date NOT NULL,
        "reference" character varying(120),
        "notes" text,
        "status" character varying(20) NOT NULL DEFAULT 'POSTED',
        "inventoryMovementId" uuid,
        "inventoryMovementNumber" character varying(30),
        "reversalMovementId" uuid,
        "reversalMovementNumber" character varying(30),
        "idempotencyKey" character varying(100),
        "reversedAt" TIMESTAMP WITH TIME ZONE,
        "reversedByUserId" uuid,
        "reversalReason" text,
        "createdByUserId" uuid NOT NULL,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_purchase_receptions_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_purchase_receptions_tenant_id" UNIQUE ("tenantId", "id"),
        CONSTRAINT "UQ_purchase_receptions_tenant_number" UNIQUE ("tenantId", "receptionNumber"),
        CONSTRAINT "CHK_purchase_receptions_status" CHECK ("status" IN ('POSTED', 'REVERSED')),
        CONSTRAINT "FK_prec_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_prec_purchase" FOREIGN KEY ("tenantId", "purchaseId") REFERENCES "purchases"("tenantId", "id") ON DELETE RESTRICT,
        CONSTRAINT "FK_prec_warehouse" FOREIGN KEY ("warehouseId") REFERENCES "warehouses"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_prec_location" FOREIGN KEY ("locationId") REFERENCES "warehouse_locations"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_prec_inv_mov" FOREIGN KEY ("inventoryMovementId") REFERENCES "inventory_movements"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_prec_rev_mov" FOREIGN KEY ("reversalMovementId") REFERENCES "inventory_movements"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_prec_created_by" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_prec_reversed_by" FOREIGN KEY ("reversedByUserId") REFERENCES "users"("id") ON DELETE SET NULL
      )
    `);

    await queryRunner.query(
      `CREATE INDEX "IDX_prec_tenant_purchase" ON "purchase_receptions" ("tenantId", "purchaseId", "createdAt" DESC)`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_prec_tenant_idempotency" ON "purchase_receptions" ("tenantId", "idempotencyKey") WHERE "idempotencyKey" IS NOT NULL`,
    );

    await queryRunner.query(`
      CREATE TABLE "purchase_reception_lines" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenantId" uuid NOT NULL,
        "receptionId" uuid NOT NULL,
        "purchaseLineId" uuid NOT NULL,
        "productId" uuid,
        "variantId" uuid,
        "descriptionSnapshot" character varying(240) NOT NULL,
        "variantLabelSnapshot" character varying(240),
        "unitOfMeasureId" uuid,
        "unitSymbolSnapshot" character varying(30) NOT NULL DEFAULT 'ud',
        "quantity" numeric(18,4) NOT NULL,
        "generatedStock" boolean NOT NULL DEFAULT false,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_purchase_reception_lines_id" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_prec_lines_qty" CHECK ("quantity" > 0),
        CONSTRAINT "FK_precl_reception" FOREIGN KEY ("tenantId", "receptionId") REFERENCES "purchase_receptions"("tenantId", "id") ON DELETE CASCADE,
        CONSTRAINT "FK_precl_purchase_line" FOREIGN KEY ("tenantId", "purchaseLineId") REFERENCES "purchase_lines"("tenantId", "id") ON DELETE RESTRICT
      )
    `);

    await queryRunner.query(
      `CREATE INDEX "IDX_precl_tenant_reception" ON "purchase_reception_lines" ("tenantId", "receptionId")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_precl_tenant_purchase_line" ON "purchase_reception_lines" ("tenantId", "purchaseLineId")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_precl_tenant_purchase_line"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_precl_tenant_reception"`);
    await queryRunner.query(`DROP TABLE "purchase_reception_lines"`);
    await queryRunner.query(`DROP INDEX "public"."UQ_prec_tenant_idempotency"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_prec_tenant_purchase"`);
    await queryRunner.query(`DROP TABLE "purchase_receptions"`);
    await queryRunner.query(`DROP TABLE "purchase_reception_sequences"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_poa_tenant_order"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_poa_tenant_purchase_line"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_poa_tenant_purchase"`);
    await queryRunner.query(`DROP TABLE "purchase_order_allocations"`);
    await queryRunner.query(
      `ALTER TABLE "inventory_movements" DROP CONSTRAINT IF EXISTS "CHK_inventory_movements_source"`,
    );
    await queryRunner.query(`
      ALTER TABLE "inventory_movements"
      ADD CONSTRAINT "CHK_inventory_movements_source" CHECK ("sourceType" IN (
        'MANUAL', 'OPENING', 'ADJUSTMENT', 'TRANSFER', 'RESERVATION', 'COUNT', 'CONSUMPTION', 'REVERSAL'
      ))
    `);
  }
}
