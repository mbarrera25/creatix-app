import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddProducts1748000000000 implements MigrationInterface {
  name = 'AddProducts1748000000000';

  async up(runner: QueryRunner) {
    await runner.query(`
      CREATE TABLE products (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "tenantId" uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        code varchar(20) NOT NULL CHECK (
          code <> '' AND code = upper(btrim(regexp_replace(code, '[[:space:]]+', ' ', 'g')))
        ),
        name varchar(80) NOT NULL CHECK (btrim(name) <> ''),
        description varchar(500),
        "categoryId" uuid,
        material varchar(100),
        "baseUnitId" uuid NOT NULL REFERENCES units_of_measure(id) DEFERRABLE INITIALLY DEFERRED,
        type varchar(12) NOT NULL CHECK (type IN ('RAW_MATERIAL','SUPPLY','BASE','FINISHED','KIT','SERVICE')),
        "inventoryControl" varchar(12) NOT NULL CHECK ("inventoryControl" IN ('EXACT','ESTIMATED','PERIODIC','NONE')),
        "supplyPreference" varchar(12) NOT NULL CHECK ("supplyPreference" IN ('STOCK','ON_DEMAND','HYBRID')),
        sellable boolean NOT NULL DEFAULT true,
        purchasable boolean NOT NULL DEFAULT false,
        customizable boolean NOT NULL DEFAULT false,
        manufacturable boolean NOT NULL DEFAULT false,
        "isActive" boolean NOT NULL DEFAULT true,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_products_tenant_id" UNIQUE ("tenantId", id),
        CONSTRAINT "FK_products_category" FOREIGN KEY ("tenantId", "categoryId")
          REFERENCES product_categories ("tenantId", id) DEFERRABLE INITIALLY DEFERRED,
        CONSTRAINT "CHK_products_service_inventory" CHECK (
          type <> 'SERVICE' OR ("inventoryControl" = 'NONE' AND "supplyPreference" = 'ON_DEMAND')
        )
      );
      CREATE UNIQUE INDEX "UQ_products_tenant_code" ON products ("tenantId", lower(code));
      CREATE INDEX "IDX_products_tenant_name" ON products ("tenantId", lower(name), id);
      CREATE INDEX "IDX_products_category" ON products ("tenantId", "categoryId");
      CREATE INDEX "IDX_products_base_unit" ON products ("baseUnitId");

      CREATE TABLE product_variants (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "tenantId" uuid NOT NULL,
        "productId" uuid NOT NULL,
        "combinationKey" text NOT NULL,
        "isActive" boolean NOT NULL DEFAULT true,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_product_variants_tenant_id" UNIQUE ("tenantId", id),
        CONSTRAINT "UQ_product_variants_product_id" UNIQUE ("tenantId", "productId", id),
        CONSTRAINT "UQ_product_variants_combination" UNIQUE ("tenantId", "productId", "combinationKey"),
        CONSTRAINT "FK_product_variants_product" FOREIGN KEY ("tenantId", "productId")
          REFERENCES products ("tenantId", id) ON DELETE CASCADE
      );

      CREATE FUNCTION check_product_catalog_references() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF TG_OP = 'INSERT' OR NEW."tenantId" <> OLD."tenantId"
          OR NEW."categoryId" IS DISTINCT FROM OLD."categoryId" THEN
          IF NEW."categoryId" IS NOT NULL THEN
            PERFORM 1 FROM product_categories c WHERE c."tenantId" = NEW."tenantId"
              AND c.id = NEW."categoryId" AND c."isActive" FOR SHARE;
            IF NOT FOUND THEN RAISE check_violation USING CONSTRAINT = 'CHK_products_active_category'; END IF;
          END IF;
        END IF;
        IF TG_OP = 'INSERT' OR NEW."tenantId" <> OLD."tenantId" OR NEW."baseUnitId" <> OLD."baseUnitId" THEN
          PERFORM 1 FROM units_of_measure u WHERE u.id = NEW."baseUnitId" AND u."isActive"
            AND (u.origin = 'STANDARD' OR u."tenantId" = NEW."tenantId") FOR SHARE;
          IF NOT FOUND THEN RAISE check_violation USING CONSTRAINT = 'CHK_products_active_base_unit'; END IF;
        END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER product_catalog_references BEFORE INSERT OR UPDATE OF "tenantId", "categoryId", "baseUnitId"
        ON products FOR EACH ROW EXECUTE FUNCTION check_product_catalog_references();

      CREATE FUNCTION protect_product_base_unit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF (NEW.dimension <> OLD.dimension OR NEW."conversionFactor" <> OLD."conversionFactor" OR
            NEW."tenantId" IS DISTINCT FROM OLD."tenantId" OR NEW.origin <> OLD.origin)
          AND EXISTS (SELECT 1 FROM products p WHERE p."baseUnitId" = OLD.id) THEN
          RAISE check_violation USING CONSTRAINT = 'CHK_referenced_unit_conversion';
        END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER protect_product_base_unit BEFORE UPDATE OF dimension, "conversionFactor", "tenantId", origin
        ON units_of_measure FOR EACH ROW EXECUTE FUNCTION protect_product_base_unit();
    `);
  }

  async down(runner: QueryRunner) {
    await runner.query(`
      DROP TRIGGER protect_product_base_unit ON units_of_measure;
      DROP FUNCTION protect_product_base_unit();
      DROP TABLE product_variants;
      DROP TABLE products;
      DROP FUNCTION check_product_catalog_references();
    `);
  }
}
