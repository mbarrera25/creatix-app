import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddInventoryMovements1761000000000 implements MigrationInterface {
  name = 'AddInventoryMovements1761000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "inventory_document_sequences" (
        "tenantId" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
        "documentType" varchar(20) NOT NULL,
        "lastValue" bigint NOT NULL DEFAULT 0 CHECK ("lastValue" >= 0),
        CONSTRAINT "PK_inventory_document_sequences" PRIMARY KEY ("tenantId", "documentType")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "inventory_movements" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "tenantId" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
        "number" varchar(20) NOT NULL,
        "type" varchar(20) NOT NULL,
        "status" varchar(12) NOT NULL DEFAULT 'DRAFT',
        "sourceType" varchar(20) NOT NULL DEFAULT 'MANUAL',
        "sourceId" uuid,
        "warehouseId" uuid NOT NULL,
        "locationId" uuid NOT NULL,
        "reference" varchar(60),
        "reason" varchar(255) NOT NULL,
        "reversalOfId" uuid,
        "idempotencyKey" varchar(100),
        "createdById" uuid NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
        "confirmedById" uuid REFERENCES "users"("id") ON DELETE RESTRICT,
        "confirmedAt" timestamp,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_inventory_movements_tenant_id" UNIQUE ("tenantId", "id"),
        CONSTRAINT "FK_inventory_movements_location" FOREIGN KEY ("tenantId", "warehouseId", "locationId")
          REFERENCES "warehouse_locations"("tenantId", "warehouseId", "id") ON DELETE NO ACTION DEFERRABLE INITIALLY DEFERRED,
        CONSTRAINT "FK_inventory_movements_reversal" FOREIGN KEY ("tenantId", "reversalOfId")
          REFERENCES "inventory_movements"("tenantId", "id") ON DELETE NO ACTION DEFERRABLE INITIALLY DEFERRED,
        CONSTRAINT "CHK_inventory_movements_type" CHECK ("type" IN (
          'ENTRY', 'EXIT', 'REVERSAL', 'OPENING', 'ADJUSTMENT',
          'TRANSFER_OUT', 'TRANSFER_IN', 'COUNT', 'CONSUMPTION'
        )),
        CONSTRAINT "CHK_inventory_movements_status" CHECK ("status" IN ('DRAFT', 'CONFIRMED')),
        CONSTRAINT "CHK_inventory_movements_source" CHECK ("sourceType" IN (
          'MANUAL', 'OPENING', 'ADJUSTMENT', 'TRANSFER', 'RESERVATION', 'COUNT', 'CONSUMPTION', 'REVERSAL'
        )),
        CONSTRAINT "CHK_inventory_movements_confirmation" CHECK (
          ("status" = 'CONFIRMED') = ("confirmedAt" IS NOT NULL AND "confirmedById" IS NOT NULL)
        ),
        CONSTRAINT "CHK_inventory_movements_reversal" CHECK (
          ("type" = 'REVERSAL') = ("reversalOfId" IS NOT NULL)
          AND ("reversalOfId" IS NULL OR "reversalOfId" <> "id")
        ),
        CONSTRAINT "CHK_inventory_movements_reason" CHECK (btrim("reason") <> '')
      )
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_inventory_movements_tenant_number"
        ON "inventory_movements" ("tenantId", "number");
      CREATE UNIQUE INDEX "UQ_inventory_movements_reversal_of"
        ON "inventory_movements" ("tenantId", "reversalOfId") WHERE "reversalOfId" IS NOT NULL;
      CREATE UNIQUE INDEX "UQ_inventory_movements_idempotency"
        ON "inventory_movements" ("tenantId", "idempotencyKey") WHERE "idempotencyKey" IS NOT NULL;
      CREATE INDEX "IDX_inventory_movements_tenant_created"
        ON "inventory_movements" ("tenantId", "createdAt" DESC, "id" DESC);
      CREATE INDEX "IDX_inventory_movements_tenant_source"
        ON "inventory_movements" ("tenantId", "sourceType", "sourceId")
    `);

    await queryRunner.query(`
      CREATE TABLE "inventory_movement_lines" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "tenantId" uuid NOT NULL,
        "movementId" uuid NOT NULL,
        "lineNumber" integer NOT NULL CHECK ("lineNumber" > 0),
        "warehouseId" uuid NOT NULL,
        "locationId" uuid NOT NULL,
        "productId" uuid NOT NULL,
        "variantId" uuid NOT NULL,
        "direction" varchar(3) NOT NULL,
        "quantity" numeric(30, 12) NOT NULL,
        "unitId" uuid NOT NULL REFERENCES "units_of_measure"("id") ON DELETE NO ACTION DEFERRABLE INITIALLY DEFERRED,
        "unitEquivalenceId" uuid,
        "factor" numeric(30, 12) NOT NULL,
        "baseQuantity" numeric(30, 12) NOT NULL,
        "reservedDelta" numeric(30, 12) NOT NULL DEFAULT 0,
        "transitDelta" numeric(30, 12) NOT NULL DEFAULT 0,
        "physicalAfter" numeric(30, 12),
        "notes" varchar(255),
        "createdAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_inventory_movement_lines_number" UNIQUE ("movementId", "lineNumber"),
        CONSTRAINT "FK_inventory_movement_lines_movement" FOREIGN KEY ("tenantId", "movementId")
          REFERENCES "inventory_movements"("tenantId", "id") ON DELETE CASCADE,
        CONSTRAINT "FK_inventory_movement_lines_location" FOREIGN KEY ("tenantId", "warehouseId", "locationId")
          REFERENCES "warehouse_locations"("tenantId", "warehouseId", "id") ON DELETE NO ACTION DEFERRABLE INITIALLY DEFERRED,
        CONSTRAINT "FK_inventory_movement_lines_variant" FOREIGN KEY ("tenantId", "productId", "variantId")
          REFERENCES "product_variants"("tenantId", "productId", "id") ON DELETE NO ACTION DEFERRABLE INITIALLY DEFERRED,
        CONSTRAINT "FK_inventory_movement_lines_equivalence" FOREIGN KEY ("tenantId", "productId", "unitEquivalenceId")
          REFERENCES "product_unit_equivalences"("tenantId", "productId", "id") ON DELETE NO ACTION DEFERRABLE INITIALLY DEFERRED,
        CONSTRAINT "CHK_inventory_movement_lines_direction" CHECK ("direction" IN ('IN', 'OUT')),
        CONSTRAINT "CHK_inventory_movement_lines_quantity" CHECK ("quantity" > 0 AND "quantity" <> 'NaN'),
        CONSTRAINT "CHK_inventory_movement_lines_factor" CHECK ("factor" > 0 AND "factor" <> 'NaN'),
        CONSTRAINT "CHK_inventory_movement_lines_base" CHECK ("baseQuantity" > 0 AND "baseQuantity" <> 'NaN'),
        CONSTRAINT "CHK_inventory_movement_lines_deltas" CHECK (
          "reservedDelta" <> 'NaN' AND "transitDelta" <> 'NaN'
          AND ("physicalAfter" IS NULL OR ("physicalAfter" >= 0 AND "physicalAfter" <> 'NaN'))
        )
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_inventory_movement_lines_movement"
        ON "inventory_movement_lines" ("tenantId", "movementId");
      CREATE INDEX "IDX_inventory_movement_lines_identity"
        ON "inventory_movement_lines" ("tenantId", "variantId", "warehouseId", "locationId")
    `);

    // Inmutabilidad de movimientos confirmados. Las eliminaciones en cascada
    // (por ejemplo, al eliminar una empresa) se ejecutan con pg_trigger_depth() > 1.
    await queryRunner.query(`
      CREATE FUNCTION protect_confirmed_inventory_movement() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF OLD.status = 'CONFIRMED' THEN
          IF TG_OP = 'DELETE' AND pg_trigger_depth() > 1 THEN
            RETURN OLD;
          END IF;
          RAISE EXCEPTION 'Los movimientos confirmados son inmutables.'
            USING ERRCODE = 'check_violation', CONSTRAINT = 'CHK_inventory_movement_immutable';
        END IF;
        IF TG_OP = 'DELETE' THEN
          RETURN OLD;
        END IF;
        RETURN NEW;
      END $$;

      CREATE TRIGGER protect_confirmed_inventory_movement
        BEFORE UPDATE OR DELETE ON "inventory_movements"
        FOR EACH ROW EXECUTE FUNCTION protect_confirmed_inventory_movement();

      CREATE FUNCTION protect_confirmed_inventory_movement_line() RETURNS trigger LANGUAGE plpgsql AS $$
      DECLARE
        target uuid;
      BEGIN
        target := CASE WHEN TG_OP = 'INSERT' THEN NEW."movementId" ELSE OLD."movementId" END;
        IF EXISTS (
          SELECT 1 FROM "inventory_movements" m WHERE m.id = target AND m.status = 'CONFIRMED'
        ) THEN
          IF TG_OP = 'DELETE' AND pg_trigger_depth() > 1 THEN
            RETURN OLD;
          END IF;
          RAISE EXCEPTION 'Las líneas de un movimiento confirmado son inmutables.'
            USING ERRCODE = 'check_violation', CONSTRAINT = 'CHK_inventory_movement_immutable';
        END IF;
        IF TG_OP = 'DELETE' THEN
          RETURN OLD;
        END IF;
        RETURN NEW;
      END $$;

      CREATE TRIGGER protect_confirmed_inventory_movement_line
        BEFORE INSERT OR UPDATE OR DELETE ON "inventory_movement_lines"
        FOR EACH ROW EXECUTE FUNCTION protect_confirmed_inventory_movement_line();
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TRIGGER protect_confirmed_inventory_movement_line ON "inventory_movement_lines";
      DROP FUNCTION protect_confirmed_inventory_movement_line();
      DROP TRIGGER protect_confirmed_inventory_movement ON "inventory_movements";
      DROP FUNCTION protect_confirmed_inventory_movement();
      DROP TABLE "inventory_movement_lines";
      DROP TABLE "inventory_movements";
      DROP TABLE "inventory_document_sequences";
    `);
  }
}
