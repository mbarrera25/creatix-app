import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddProductComponents1756000000000 implements MigrationInterface {
  name = 'AddProductComponents1756000000000';

  async up(runner: QueryRunner) {
    await runner.query(`
      CREATE TABLE product_components (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "tenantId" uuid NOT NULL,
        "productId" uuid NOT NULL,
        "componentProductId" uuid NOT NULL,
        "componentVariantId" uuid,
        "unitId" uuid NOT NULL REFERENCES units_of_measure (id) DEFERRABLE INITIALLY DEFERRED,
        "baseUnitId" uuid NOT NULL REFERENCES units_of_measure (id) DEFERRABLE INITIALLY DEFERRED,
        "equivalenceId" uuid,
        quantity numeric(30,12) NOT NULL CHECK (quantity > 0 AND quantity <> 'NaN'),
        factor numeric(30,12) NOT NULL CHECK (factor > 0 AND factor <> 'NaN'),
        "isActive" boolean NOT NULL DEFAULT true,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_product_component_target"
          UNIQUE NULLS NOT DISTINCT ("tenantId", "productId", "componentProductId", "componentVariantId"),
        FOREIGN KEY ("tenantId", "productId") REFERENCES products ("tenantId", id) ON DELETE CASCADE,
        FOREIGN KEY ("tenantId", "componentProductId") REFERENCES products ("tenantId", id)
          DEFERRABLE INITIALLY DEFERRED,
        FOREIGN KEY ("tenantId", "componentProductId", "componentVariantId")
          REFERENCES product_variants ("tenantId", "productId", id) DEFERRABLE INITIALLY DEFERRED,
        FOREIGN KEY ("tenantId", "componentProductId", "equivalenceId")
          REFERENCES product_unit_equivalences ("tenantId", "productId", id) DEFERRABLE INITIALLY DEFERRED,
        CHECK ("productId" <> "componentProductId"),
        CHECK (("equivalenceId" IS NULL AND "unitId" = "baseUnitId" AND factor = 1)
          OR ("equivalenceId" IS NOT NULL AND "unitId" <> "baseUnitId"))
      );
      CREATE INDEX idx_component_target ON product_components ("tenantId", "componentProductId");
      CREATE INDEX idx_component_equivalence ON product_components ("tenantId", "componentProductId", "equivalenceId");
      CREATE INDEX idx_component_variant ON product_components ("tenantId", "componentProductId", "componentVariantId")
        WHERE "componentVariantId" IS NOT NULL;
      CREATE INDEX idx_component_unit ON product_components ("unitId");
      CREATE INDEX idx_component_base_unit ON product_components ("baseUnitId");

      CREATE FUNCTION protect_active_kit_components() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF OLD.type = 'KIT' AND NEW.type <> 'KIT' AND EXISTS (
          SELECT 1 FROM product_components
          WHERE "tenantId" = OLD."tenantId" AND "productId" = OLD.id AND "isActive"
        ) THEN
          RAISE EXCEPTION 'Active kit components' USING ERRCODE = '23514', CONSTRAINT = 'CHK_active_kit_components';
        END IF;
        RETURN NEW;
      END;
      $$;
      CREATE TRIGGER trg_active_kit_components BEFORE UPDATE OF type ON products
        FOR EACH ROW EXECUTE FUNCTION protect_active_kit_components();
    `);
  }

  async down(runner: QueryRunner) {
    await runner.query(`
      DROP TRIGGER trg_active_kit_components ON products;
      DROP FUNCTION protect_active_kit_components();
      DROP TABLE product_components;
    `);
  }
}
