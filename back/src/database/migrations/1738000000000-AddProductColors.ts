import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddProductColors1738000000000 implements MigrationInterface {
  name = 'AddProductColors1738000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE FUNCTION product_color_tones_valid(tones jsonb, expected_min integer, expected_max integer)
      RETURNS boolean LANGUAGE sql IMMUTABLE STRICT AS $$
        SELECT CASE WHEN jsonb_typeof(tones) = 'array' THEN (
          SELECT count(*) BETWEEN expected_min AND expected_max
            AND count(*) = count(DISTINCT tone)
            AND coalesce(bool_and(jsonb_typeof(tone) = 'string' AND (tone #>> '{}') ~ '^#[0-9A-F]{6}$'), true)
          FROM jsonb_array_elements(tones) AS palette(tone)
        ) ELSE false END;
      $$
    `);
    await queryRunner.query(`
      CREATE TABLE "product_colors" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "tenantId" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
        "name" varchar(80) NOT NULL,
        "code" varchar(20) NOT NULL,
        "type" varchar(12) NOT NULL,
        "tones" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "patternName" varchar(100),
        "description" varchar(500),
        "isActive" boolean NOT NULL DEFAULT true,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_product_colors_tenant_id" UNIQUE ("tenantId", "id"),
        CONSTRAINT "CHK_product_colors_appearance" CHECK (
          ("type" = 'SOLID' AND "patternName" IS NULL AND product_color_tones_valid("tones", 1, 1)) OR
          ("type" = 'MULTICOLOR' AND "patternName" IS NULL AND product_color_tones_valid("tones", 2, 6)) OR
          ("type" = 'PATTERN' AND "patternName" IS NOT NULL AND "patternName" ~ '[^[:space:]]' AND "tones" = '[]'::jsonb)
        )
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_product_colors_tenant_name" ON "product_colors" ("tenantId", lower("name"));
      CREATE UNIQUE INDEX "UQ_product_colors_tenant_code" ON "product_colors" ("tenantId", lower("code"))
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "product_colors"');
    await queryRunner.query('DROP FUNCTION product_color_tones_valid(jsonb, integer, integer)');
  }
}
