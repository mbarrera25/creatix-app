import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSuppliersAndContacts1770000000000 implements MigrationInterface {
  name = 'AddSuppliersAndContacts1770000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "suppliers" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenantId" uuid NOT NULL,
        "personType" character varying(16) NOT NULL DEFAULT 'LEGAL',
        "name" character varying(180) NOT NULL,
        "normalizedName" character varying(180) NOT NULL,
        "documentType" character varying(12),
        "documentNumber" character varying(40),
        "normalizedDocument" character varying(40),
        "phone" character varying(40),
        "normalizedPhone" character varying(40),
        "whatsapp" character varying(40),
        "normalizedWhatsapp" character varying(40),
        "email" character varying(160),
        "address" character varying(500),
        "notes" text,
        "isActive" boolean NOT NULL DEFAULT true,
        "createdByUserId" uuid,
        "updatedByUserId" uuid,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_suppliers" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_suppliers_tenant_id" UNIQUE ("tenantId", "id"),
        CONSTRAINT "CHK_suppliers_person_type" CHECK ("personType" IN ('NATURAL', 'LEGAL')),
        CONSTRAINT "CHK_suppliers_document_type" CHECK ("documentType" IS NULL OR "documentType" IN ('V', 'E', 'J', 'G', 'P', 'OTHER')),
        CONSTRAINT "FK_suppliers_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_suppliers_tenant_active" ON "suppliers" ("tenantId", "isActive")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_suppliers_tenant_type" ON "suppliers" ("tenantId", "personType")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_suppliers_tenant_name" ON "suppliers" ("tenantId", "normalizedName")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_suppliers_tenant_document" ON "suppliers" ("tenantId", "normalizedDocument")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_suppliers_tenant_phone" ON "suppliers" ("tenantId", "normalizedPhone")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_suppliers_tenant_whatsapp" ON "suppliers" ("tenantId", "normalizedWhatsapp")`,
    );

    await queryRunner.query(`
      CREATE TABLE "supplier_contacts" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenantId" uuid NOT NULL,
        "supplierId" uuid NOT NULL,
        "name" character varying(150) NOT NULL,
        "roleOrDepartment" character varying(80),
        "phone" character varying(40),
        "whatsapp" character varying(40),
        "email" character varying(160),
        "notes" character varying(1000),
        "isPrimary" boolean NOT NULL DEFAULT false,
        "isActive" boolean NOT NULL DEFAULT true,
        "createdByUserId" uuid,
        "updatedByUserId" uuid,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_supplier_contacts" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_supplier_contacts_tenant_id" UNIQUE ("tenantId", "id"),
        CONSTRAINT "FK_supplier_contacts_supplier" FOREIGN KEY ("tenantId", "supplierId") REFERENCES "suppliers"("tenantId", "id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_supplier_contacts_tenant_supplier" ON "supplier_contacts" ("tenantId", "supplierId")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_supplier_contacts_primary" ON "supplier_contacts" ("tenantId", "supplierId") WHERE "isPrimary" = true AND "isActive" = true`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "UQ_supplier_contacts_primary"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_supplier_contacts_tenant_supplier"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "supplier_contacts"`);
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_suppliers_tenant_whatsapp"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_suppliers_tenant_phone"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_suppliers_tenant_document"`,
    );
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_suppliers_tenant_name"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_suppliers_tenant_type"`);
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_suppliers_tenant_active"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "suppliers"`);
  }
}
