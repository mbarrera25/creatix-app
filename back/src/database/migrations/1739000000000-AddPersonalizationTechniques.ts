import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPersonalizationTechniques1739000000000 implements MigrationInterface {
  name = 'AddPersonalizationTechniques1739000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "personalization_techniques" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "tenantId" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
        "name" varchar(80) NOT NULL,
        "code" varchar(20) NOT NULL,
        "description" varchar(500),
        "isActive" boolean NOT NULL DEFAULT true,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_personalization_techniques_tenant_id" UNIQUE ("tenantId", "id"),
        CONSTRAINT "CHK_personalization_techniques_name" CHECK (
          "name" <> '' AND "name" = btrim(regexp_replace("name", '[[:space:]]+', ' ', 'g'))
        ),
        CONSTRAINT "CHK_personalization_techniques_code" CHECK (
          "code" <> '' AND "code" = upper(btrim(regexp_replace("code", '[[:space:]]+', ' ', 'g')))
        )
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_personalization_techniques_tenant_name" ON "personalization_techniques" ("tenantId", lower("name"));
      CREATE UNIQUE INDEX "UQ_personalization_techniques_tenant_code" ON "personalization_techniques" ("tenantId", lower("code"))
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "personalization_techniques"');
  }
}
