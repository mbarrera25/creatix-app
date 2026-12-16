import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCustomizationDimensions1753000000000 implements MigrationInterface {
  name = 'AddCustomizationDimensions1753000000000';

  async up(runner: QueryRunner) {
    await runner.query(`
      ALTER TABLE product_customizations
        ADD COLUMN "minWidth" numeric(30,12),
        ADD COLUMN "maxWidth" numeric(30,12),
        ADD COLUMN "minHeight" numeric(30,12),
        ADD COLUMN "maxHeight" numeric(30,12),
        ADD COLUMN "dimensionUnitId" uuid REFERENCES units_of_measure(id) DEFERRABLE INITIALLY DEFERRED,
        ADD COLUMN "dimensionNotes" varchar(500),
        ADD CONSTRAINT chk_customization_dimensions CHECK (
          ("minWidth" IS NULL OR ("minWidth" > 0 AND "minWidth" <> 'NaN'))
          AND ("maxWidth" IS NULL OR ("maxWidth" > 0 AND "maxWidth" <> 'NaN'))
          AND ("minHeight" IS NULL OR ("minHeight" > 0 AND "minHeight" <> 'NaN'))
          AND ("maxHeight" IS NULL OR ("maxHeight" > 0 AND "maxHeight" <> 'NaN'))
          AND ("minWidth" IS NULL OR "maxWidth" IS NULL OR "minWidth" <= "maxWidth")
          AND ("minHeight" IS NULL OR "maxHeight" IS NULL OR "minHeight" <= "maxHeight")
          AND (num_nonnulls("minWidth", "maxWidth", "minHeight", "maxHeight") = 0 OR "dimensionUnitId" IS NOT NULL)
        );

      CREATE INDEX idx_customization_dimension_unit ON product_customizations ("dimensionUnitId")
        WHERE "dimensionUnitId" IS NOT NULL;

      CREATE FUNCTION check_customization_dimension_unit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW."dimensionUnitId" IS NULL THEN RETURN NEW; END IF;
        IF TG_OP = 'UPDATE' AND NEW."dimensionUnitId" IS NOT DISTINCT FROM OLD."dimensionUnitId"
          AND NEW."tenantId" = OLD."tenantId"
          AND ROW(NEW."minWidth", NEW."maxWidth", NEW."minHeight", NEW."maxHeight")
            IS NOT DISTINCT FROM ROW(OLD."minWidth", OLD."maxWidth", OLD."minHeight", OLD."maxHeight")
        THEN RETURN NEW; END IF;
        PERFORM 1 FROM units_of_measure unit WHERE unit.id = NEW."dimensionUnitId"
          AND unit.dimension = 'LENGTH' AND unit."isActive"
          AND (unit.origin = 'STANDARD' OR unit."tenantId" = NEW."tenantId") FOR SHARE;
        IF NOT FOUND THEN RAISE check_violation USING CONSTRAINT = 'CHK_customization_dimension_unit'; END IF;
        RETURN NEW;
      END $$;

      CREATE TRIGGER check_customization_dimension_unit BEFORE INSERT OR UPDATE ON product_customizations
        FOR EACH ROW EXECUTE FUNCTION check_customization_dimension_unit();

      CREATE FUNCTION protect_customization_dimension_unit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF (NEW.dimension <> OLD.dimension OR NEW."conversionFactor" <> OLD."conversionFactor" OR
          NEW."tenantId" IS DISTINCT FROM OLD."tenantId" OR NEW.origin <> OLD.origin)
          AND EXISTS (SELECT 1 FROM product_customizations WHERE "dimensionUnitId" = OLD.id)
        THEN RAISE check_violation USING CONSTRAINT = 'CHK_referenced_unit_conversion'; END IF;
        RETURN NEW;
      END $$;

      CREATE TRIGGER protect_customization_dimension_unit BEFORE UPDATE OF dimension, "conversionFactor", "tenantId", origin
        ON units_of_measure FOR EACH ROW EXECUTE FUNCTION protect_customization_dimension_unit();
    `);
  }

  async down(runner: QueryRunner) {
    await runner.query(`
      DROP TRIGGER protect_customization_dimension_unit ON units_of_measure;
      DROP FUNCTION protect_customization_dimension_unit();
      DROP TRIGGER check_customization_dimension_unit ON product_customizations;
      DROP FUNCTION check_customization_dimension_unit();
      ALTER TABLE product_customizations DROP CONSTRAINT chk_customization_dimensions,
        DROP COLUMN "minWidth", DROP COLUMN "maxWidth", DROP COLUMN "minHeight", DROP COLUMN "maxHeight",
        DROP COLUMN "dimensionUnitId", DROP COLUMN "dimensionNotes";
    `);
  }
}
