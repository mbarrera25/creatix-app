import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddProductUnitEquivalences1751000000000 implements MigrationInterface {
  name = 'AddProductUnitEquivalences1751000000000';

  async up(runner: QueryRunner) {
    await runner.query(`
      CREATE TABLE product_unit_equivalences (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "tenantId" uuid NOT NULL,
        "productId" uuid NOT NULL,
        "baseUnitId" uuid NOT NULL REFERENCES units_of_measure (id) DEFERRABLE INITIALLY DEFERRED,
        "unitId" uuid NOT NULL REFERENCES units_of_measure (id) DEFERRABLE INITIALLY DEFERRED,
        "use" varchar(12) NOT NULL CHECK ("use" IN ('PURCHASE','SALE','CONSUMPTION')),
        kind varchar(12) NOT NULL CHECK (kind IN ('DIMENSIONAL','COMMERCIAL')),
        factor numeric(30,12) NOT NULL CHECK (factor > 0 AND factor <> 'NaN'),
        "allowsFractional" boolean NOT NULL DEFAULT true,
        "isActive" boolean NOT NULL DEFAULT true,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        UNIQUE ("tenantId","productId",id),
        UNIQUE ("tenantId","productId","baseUnitId","unitId","use"),
        FOREIGN KEY ("tenantId","productId") REFERENCES products ("tenantId",id) ON DELETE CASCADE,
        CHECK ("baseUnitId" <> "unitId")
      );
      CREATE INDEX idx_equivalence_base ON product_unit_equivalences ("baseUnitId");
      CREATE INDEX idx_equivalence_unit ON product_unit_equivalences ("unitId");
      CREATE FUNCTION check_product_unit_equivalence() RETURNS trigger LANGUAGE plpgsql AS $$
      DECLARE
        base units_of_measure%ROWTYPE;
        alternative units_of_measure%ROWTYPE;
      BEGIN
        SELECT * INTO base FROM units_of_measure WHERE id = NEW."baseUnitId" FOR SHARE;
        SELECT * INTO alternative FROM units_of_measure WHERE id = NEW."unitId" FOR SHARE;
        IF base.id IS NULL OR alternative.id IS NULL OR
          (base.origin <> 'STANDARD' AND base."tenantId" IS DISTINCT FROM NEW."tenantId") OR
          (alternative.origin <> 'STANDARD' AND alternative."tenantId" IS DISTINCT FROM NEW."tenantId") THEN
          RAISE check_violation USING CONSTRAINT = 'CHK_equivalence_units';
        END IF;
        IF NEW."isActive" AND (TG_OP = 'INSERT' OR NOT OLD."isActive" OR NEW."unitId" <> OLD."unitId"
          OR NEW."baseUnitId" <> OLD."baseUnitId") AND
          (NOT base."isActive" OR NOT alternative."isActive" OR NOT EXISTS (
            SELECT 1 FROM products WHERE "tenantId" = NEW."tenantId" AND id = NEW."productId"
              AND "baseUnitId" = base.id FOR SHARE
          )) THEN RAISE check_violation USING CONSTRAINT = 'CHK_equivalence_units'; END IF;
        IF NEW.kind = 'DIMENSIONAL' AND (base.dimension <> alternative.dimension OR
          NEW.factor <> div(alternative."conversionFactor" * 1000000000000 + base."conversionFactor" / 2,
            base."conversionFactor") / 1000000000000) THEN
          RAISE check_violation USING CONSTRAINT = 'CHK_equivalence_dimension';
        END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER check_product_unit_equivalence BEFORE INSERT OR UPDATE ON product_unit_equivalences
        FOR EACH ROW EXECUTE FUNCTION check_product_unit_equivalence();
      CREATE FUNCTION protect_equivalence_units() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF (NEW.dimension <> OLD.dimension OR NEW."conversionFactor" <> OLD."conversionFactor" OR
            NEW."tenantId" IS DISTINCT FROM OLD."tenantId" OR NEW.origin <> OLD.origin)
          AND EXISTS (SELECT 1 FROM product_unit_equivalences WHERE "unitId" = OLD.id OR "baseUnitId" = OLD.id)
        THEN RAISE check_violation USING CONSTRAINT = 'CHK_referenced_unit_conversion'; END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER protect_equivalence_units BEFORE UPDATE OF dimension,"conversionFactor","tenantId",origin
        ON units_of_measure FOR EACH ROW EXECUTE FUNCTION protect_equivalence_units();
      CREATE FUNCTION protect_active_equivalence_base() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW."baseUnitId" <> OLD."baseUnitId" AND EXISTS (
          SELECT 1 FROM product_unit_equivalences WHERE "tenantId" = OLD."tenantId"
            AND "productId" = OLD.id AND "isActive"
        ) THEN RAISE check_violation USING CONSTRAINT = 'CHK_active_equivalence_base'; END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER protect_active_equivalence_base BEFORE UPDATE OF "baseUnitId" ON products
        FOR EACH ROW EXECUTE FUNCTION protect_active_equivalence_base();
    `);
  }
  async down(runner: QueryRunner) {
    await runner.query(`
      DROP TRIGGER protect_active_equivalence_base ON products;
      DROP FUNCTION protect_active_equivalence_base();
      DROP TRIGGER protect_equivalence_units ON units_of_measure;
      DROP FUNCTION protect_equivalence_units();
      DROP TABLE product_unit_equivalences;
      DROP FUNCTION check_product_unit_equivalence();
    `);
  }
}
