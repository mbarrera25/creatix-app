import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddUnitsOfMeasure1740000000000 implements MigrationInterface {
  name = 'AddUnitsOfMeasure1740000000000';

  async up(runner: QueryRunner) {
    await runner.query(`
      CREATE TABLE units_of_measure (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "tenantId" uuid REFERENCES tenants(id) ON DELETE CASCADE,
        name varchar(80) NOT NULL CHECK (name <> '' AND name = btrim(regexp_replace(name, '[[:space:]]+', ' ', 'g'))),
        code varchar(20) NOT NULL CHECK (code <> '' AND code = upper(btrim(regexp_replace(code, '[[:space:]]+', ' ', 'g')))),
        symbol varchar(15) NOT NULL CHECK (btrim(symbol) <> ''),
        dimension varchar(12) NOT NULL CHECK (dimension IN ('QUANTITY','LENGTH','AREA','MASS','VOLUME','TIME')),
        origin varchar(12) NOT NULL,
        "conversionFactor" numeric(30,12) NOT NULL CHECK ("conversionFactor" > 0 AND "conversionFactor" <> 'NaN'),
        "isBaseUnit" boolean NOT NULL DEFAULT false,
        description varchar(500),
        "isActive" boolean NOT NULL DEFAULT true,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CHECK ((origin = 'STANDARD' AND "tenantId" IS NULL AND "isActive") OR
               (origin = 'COMPANY' AND "tenantId" IS NOT NULL AND NOT "isBaseUnit")),
        CHECK (NOT "isBaseUnit" OR "conversionFactor" = 1)
      );
      CREATE UNIQUE INDEX "UQ_units_name" ON units_of_measure ("tenantId", lower(name)) NULLS NOT DISTINCT;
      CREATE UNIQUE INDEX "UQ_units_code" ON units_of_measure ("tenantId", lower(code)) NULLS NOT DISTINCT;
      CREATE UNIQUE INDEX "UQ_units_dimension_base" ON units_of_measure (dimension) WHERE "isBaseUnit";

      CREATE FUNCTION check_unit_catalog_collisions() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.origin = 'STANDARD' THEN
          PERFORM pg_advisory_xact_lock(1740000000);
        ELSE
          PERFORM pg_advisory_xact_lock_shared(1740000000);
        END IF;
        IF EXISTS (SELECT 1 FROM units_of_measure u WHERE u.id <> NEW.id
          AND u.origin <> NEW.origin AND lower(u.name) = lower(NEW.name)) THEN
          RAISE unique_violation USING CONSTRAINT = 'UQ_units_name';
        END IF;
        IF EXISTS (SELECT 1 FROM units_of_measure u WHERE u.id <> NEW.id
          AND u.origin <> NEW.origin AND lower(u.code) = lower(NEW.code)) THEN
          RAISE unique_violation USING CONSTRAINT = 'UQ_units_code';
        END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER unit_catalog_collisions BEFORE INSERT OR UPDATE OF name, code, origin
        ON units_of_measure FOR EACH ROW EXECUTE FUNCTION check_unit_catalog_collisions();

      INSERT INTO units_of_measure (name, code, symbol, dimension, "conversionFactor", "isBaseUnit", origin) VALUES
        ('Unidad','UD','ud','QUANTITY',1,true,'STANDARD'),
        ('Docena','DOC','doc','QUANTITY',12,false,'STANDARD'),
        ('Metro','M','m','LENGTH',1,true,'STANDARD'),
        ('Centímetro','CM','cm','LENGTH',0.01,false,'STANDARD'),
        ('Milímetro','MM','mm','LENGTH',0.001,false,'STANDARD'),
        ('Metro cuadrado','M2','m²','AREA',1,true,'STANDARD'),
        ('Centímetro cuadrado','CM2','cm²','AREA',0.0001,false,'STANDARD'),
        ('Kilogramo','KG','kg','MASS',1,true,'STANDARD'),
        ('Gramo','G','g','MASS',0.001,false,'STANDARD'),
        ('Litro','L','L','VOLUME',1,true,'STANDARD'),
        ('Mililitro','ML','mL','VOLUME',0.001,false,'STANDARD'),
        ('Segundo','S','s','TIME',1,true,'STANDARD'),
        ('Minuto','MIN','min','TIME',60,false,'STANDARD'),
        ('Hora','H','h','TIME',3600,false,'STANDARD');

      ALTER TABLE product_attributes
        ADD COLUMN "unitOfMeasureId" uuid REFERENCES units_of_measure(id) ON DELETE NO ACTION DEFERRABLE INITIALLY DEFERRED;
      CREATE INDEX "IDX_attributes_unit" ON product_attributes ("unitOfMeasureId") WHERE "unitOfMeasureId" IS NOT NULL;
      ALTER TABLE product_attributes ALTER COLUMN "valueDefinition" SET EXPRESSION AS
        (type || ':' || coalesce("unitOfMeasureId"::text, unit, ''));
      ALTER TABLE product_attributes DROP CONSTRAINT "CHK_product_attributes_unit";
      ALTER TABLE product_attributes ADD CONSTRAINT "CHK_product_attributes_unit" CHECK (
        (type = 'MEASURE' AND (("unitOfMeasureId" IS NOT NULL AND unit IS NULL) OR
                              ("unitOfMeasureId" IS NULL AND unit IS NOT NULL AND btrim(unit) <> '')))
        OR (type <> 'MEASURE' AND unit IS NULL AND "unitOfMeasureId" IS NULL)
      );
      WITH matches AS (
        SELECT a.id, min(u.id::text)::uuid AS unit_id
        FROM product_attributes a JOIN units_of_measure u ON
          lower(btrim(a.unit)) IN (lower(u.name), lower(u.code), lower(u.symbol))
        WHERE a.type = 'MEASURE' GROUP BY a.id HAVING count(*) = 1
      )
      UPDATE product_attributes a SET "unitOfMeasureId" = matches.unit_id, unit = NULL FROM matches WHERE a.id = matches.id;

      CREATE FUNCTION check_attribute_unit_reference() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.type <> 'MEASURE' THEN RETURN NEW; END IF;
        IF TG_OP = 'UPDATE' AND NEW.type = OLD.type AND NEW.unit IS NOT DISTINCT FROM OLD.unit AND
           NEW."unitOfMeasureId" IS NOT DISTINCT FROM OLD."unitOfMeasureId" AND NEW."tenantId" = OLD."tenantId" THEN
          IF OLD.unit IS NOT NULL AND NEW."isActive" AND NOT OLD."isActive" THEN
            RAISE check_violation USING CONSTRAINT = 'CHK_attribute_active_unit';
          END IF;
          RETURN NEW;
        END IF;
        IF NEW."unitOfMeasureId" IS NULL THEN
          RAISE check_violation USING CONSTRAINT = 'CHK_attribute_active_unit';
        END IF;
        PERFORM 1 FROM units_of_measure u WHERE u.id = NEW."unitOfMeasureId" AND u."isActive"
          AND (u.origin = 'STANDARD' OR u."tenantId" = NEW."tenantId") FOR SHARE;
        IF NOT FOUND THEN RAISE check_violation USING CONSTRAINT = 'CHK_attribute_active_unit'; END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER attribute_unit_reference BEFORE INSERT OR UPDATE OF type, unit, "unitOfMeasureId", "tenantId", "isActive"
        ON product_attributes FOR EACH ROW EXECUTE FUNCTION check_attribute_unit_reference();

      CREATE FUNCTION protect_used_unit_conversion() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF (NEW.dimension <> OLD.dimension OR NEW."conversionFactor" <> OLD."conversionFactor" OR
            NEW."tenantId" IS DISTINCT FROM OLD."tenantId" OR NEW.origin <> OLD.origin)
          AND EXISTS (SELECT 1 FROM product_attributes a WHERE a."unitOfMeasureId" = OLD.id) THEN
          RAISE check_violation USING CONSTRAINT = 'CHK_referenced_unit_conversion';
        END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER protect_unit_conversion BEFORE UPDATE OF dimension, "conversionFactor", "tenantId", origin
        ON units_of_measure FOR EACH ROW EXECUTE FUNCTION protect_used_unit_conversion();
    `);
  }

  async down(runner: QueryRunner) {
    await runner.query(`
      DROP TRIGGER attribute_unit_reference ON product_attributes;
      DROP FUNCTION check_attribute_unit_reference();
      ALTER TABLE product_attributes DROP CONSTRAINT "CHK_product_attributes_unit";
      ALTER TABLE product_attributes ALTER COLUMN "valueDefinition" SET EXPRESSION AS
        (type || ':' || coalesce(unit, ''));
      UPDATE product_attributes a SET unit = u.symbol FROM units_of_measure u WHERE u.id = a."unitOfMeasureId";
      SET CONSTRAINTS ALL IMMEDIATE;
      ALTER TABLE product_attributes DROP COLUMN "unitOfMeasureId";
      ALTER TABLE product_attributes ADD CONSTRAINT "CHK_product_attributes_unit" CHECK (
        (type = 'MEASURE' AND unit IS NOT NULL AND btrim(unit) <> '') OR (type <> 'MEASURE' AND unit IS NULL)
      );
      DROP TABLE units_of_measure;
      DROP FUNCTION check_unit_catalog_collisions();
      DROP FUNCTION protect_used_unit_conversion();
    `);
  }
}
