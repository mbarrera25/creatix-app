import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddProductAttributeAssignments1749000000000 implements MigrationInterface {
  name = 'AddProductAttributeAssignments1749000000000';

  async up(runner: QueryRunner) {
    await runner.query(`
      ALTER TABLE product_attribute_values ADD CONSTRAINT uq_attribute_value_scope UNIQUE ("tenantId", "attributeId", id);
      CREATE TABLE product_attribute_assignments (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "tenantId" uuid NOT NULL,
        "productId" uuid NOT NULL,
        "attributeId" uuid NOT NULL,
        "attributeDefinition" text NOT NULL,
        purpose varchar(12) NOT NULL CHECK (purpose IN ('DESCRIPTIVE','VARIANT')),
        "freeValue" text CHECK (length("freeValue") <= 500),
        "isActive" boolean NOT NULL DEFAULT true,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        UNIQUE ("tenantId","productId","attributeId"),
        UNIQUE ("tenantId","attributeId",id),
        FOREIGN KEY ("tenantId","productId") REFERENCES products ("tenantId",id) ON DELETE CASCADE,
        CONSTRAINT fk_assignment_definition FOREIGN KEY ("tenantId","attributeId","attributeDefinition")
          REFERENCES product_attributes ("tenantId",id,"valueDefinition") DEFERRABLE INITIALLY DEFERRED,
        CHECK (purpose = 'DESCRIPTIVE' OR "freeValue" IS NULL)
      );
      CREATE INDEX idx_attribute_assignment_master ON product_attribute_assignments ("tenantId","attributeId");
      CREATE TABLE product_attribute_assignment_values (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "tenantId" uuid NOT NULL,
        "assignmentId" uuid NOT NULL,
        "attributeId" uuid NOT NULL,
        "attributeValueId" uuid,
        "colorId" uuid,
        "isActive" boolean NOT NULL DEFAULT true,
        UNIQUE ("tenantId","assignmentId","attributeValueId"),
        UNIQUE ("tenantId","assignmentId","colorId"),
        UNIQUE ("tenantId","assignmentId",id),
        FOREIGN KEY ("tenantId","attributeId","assignmentId")
          REFERENCES product_attribute_assignments ("tenantId","attributeId",id) ON DELETE CASCADE,
        FOREIGN KEY ("tenantId","attributeId","attributeValueId")
          REFERENCES product_attribute_values ("tenantId","attributeId",id) DEFERRABLE INITIALLY DEFERRED,
        FOREIGN KEY ("tenantId","colorId") REFERENCES product_colors ("tenantId",id) DEFERRABLE INITIALLY DEFERRED,
        CHECK (num_nonnulls("attributeValueId","colorId") = 1)
      );
      CREATE INDEX idx_assignment_value_color ON product_attribute_assignment_values ("tenantId","colorId");
      CREATE FUNCTION protect_assigned_product_color() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.type <> OLD.type AND EXISTS (
          SELECT 1 FROM product_attribute_assignment_values
          WHERE "tenantId" = OLD."tenantId" AND "colorId" = OLD.id
        ) THEN RAISE check_violation USING CONSTRAINT = 'CHK_assigned_color_type'; END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER protect_assigned_product_color BEFORE UPDATE OF type ON product_colors
        FOR EACH ROW EXECUTE FUNCTION protect_assigned_product_color();
      CREATE FUNCTION protect_assigned_attribute_purpose() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF OLD."generatesVariants" AND NOT NEW."generatesVariants" AND EXISTS (
          SELECT 1 FROM product_attribute_assignments WHERE "tenantId" = OLD."tenantId"
            AND "attributeId" = OLD.id AND purpose = 'VARIANT' AND "isActive"
        ) THEN RAISE check_violation USING CONSTRAINT = 'CHK_assigned_attribute_purpose'; END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER protect_assigned_attribute_purpose BEFORE UPDATE OF "generatesVariants" ON product_attributes
        FOR EACH ROW EXECUTE FUNCTION protect_assigned_attribute_purpose();
    `);
  }

  async down(runner: QueryRunner) {
    await runner.query(`
      DROP TRIGGER protect_assigned_attribute_purpose ON product_attributes;
      DROP FUNCTION protect_assigned_attribute_purpose();
      DROP TRIGGER protect_assigned_product_color ON product_colors;
      DROP FUNCTION protect_assigned_product_color();
      DROP TABLE product_attribute_assignment_values;
      DROP TABLE product_attribute_assignments;
      ALTER TABLE product_attribute_values DROP CONSTRAINT uq_attribute_value_scope;
    `);
  }
}
