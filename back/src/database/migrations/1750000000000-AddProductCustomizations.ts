import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddProductCustomizations1750000000000 implements MigrationInterface {
  name = 'AddProductCustomizations1750000000000';

  async up(runner: QueryRunner) {
    await runner.query(`
      CREATE TABLE product_customizations (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "tenantId" uuid NOT NULL,
        "productId" uuid NOT NULL,
        "locationId" uuid NOT NULL,
        "techniqueId" uuid NOT NULL,
        "isActive" boolean NOT NULL DEFAULT true,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        UNIQUE ("tenantId","productId",id),
        UNIQUE ("tenantId","productId","locationId","techniqueId"),
        FOREIGN KEY ("tenantId","productId") REFERENCES products ("tenantId",id) ON DELETE CASCADE,
        FOREIGN KEY ("tenantId","locationId") REFERENCES customization_locations ("tenantId",id) DEFERRABLE INITIALLY DEFERRED,
        FOREIGN KEY ("tenantId","techniqueId") REFERENCES personalization_techniques ("tenantId",id) DEFERRABLE INITIALLY DEFERRED
      );
      CREATE FUNCTION check_active_customization_masters() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW."isActive" AND (TG_OP = 'INSERT' OR NOT OLD."isActive" OR
            NEW."locationId" <> OLD."locationId" OR NEW."techniqueId" <> OLD."techniqueId") THEN
          PERFORM 1 FROM customization_locations WHERE "tenantId" = NEW."tenantId" AND id = NEW."locationId" AND "isActive" FOR SHARE;
          IF NOT FOUND THEN RAISE check_violation USING CONSTRAINT = 'CHK_customization_active_masters'; END IF;
          PERFORM 1 FROM personalization_techniques WHERE "tenantId" = NEW."tenantId" AND id = NEW."techniqueId" AND "isActive" FOR SHARE;
          IF NOT FOUND THEN RAISE check_violation USING CONSTRAINT = 'CHK_customization_active_masters'; END IF;
        END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER check_active_customization_masters BEFORE INSERT OR UPDATE ON product_customizations
        FOR EACH ROW EXECUTE FUNCTION check_active_customization_masters();
    `);
  }
  async down(runner: QueryRunner) {
    await runner.query('DROP TABLE product_customizations');
    await runner.query('DROP FUNCTION check_active_customization_masters()');
  }
}
