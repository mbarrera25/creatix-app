import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddClientsAndContacts1763000000000 implements MigrationInterface {
  name = 'AddClientsAndContacts1763000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "clients" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "tenantId" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
        "fullName" varchar(180) NOT NULL,
        "normalizedName" varchar(180) NOT NULL,
        "documentType" varchar(16),
        "documentNumber" varchar(40),
        "normalizedDocument" varchar(60),
        "phone" varchar(40),
        "normalizedPhone" varchar(30),
        "whatsapp" varchar(40),
        "normalizedWhatsapp" varchar(30),
        "email" varchar(160),
        "instagram" varchar(80),
        "notes" text,
        "isActive" boolean NOT NULL DEFAULT true,
        "createdByUserId" uuid REFERENCES "users"("id") ON DELETE SET NULL,
        "updatedByUserId" uuid REFERENCES "users"("id") ON DELETE SET NULL,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_clients_tenant_id" UNIQUE ("tenantId", "id"),
        CONSTRAINT "CHK_clients_full_name" CHECK (
          "fullName" <> '' AND "fullName" = btrim(regexp_replace("fullName", '[[:space:]]+', ' ', 'g'))
        ),
        CONSTRAINT "CHK_clients_document_type" CHECK (
          "documentType" IS NULL OR "documentType" IN ('V', 'E', 'J', 'G', 'P', 'OTHER')
        )
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_clients_tenant_active"
        ON "clients" ("tenantId", "isActive");
      CREATE INDEX "IDX_clients_tenant_norm_name"
        ON "clients" ("tenantId", "normalizedName");
      CREATE INDEX "IDX_clients_tenant_norm_doc"
        ON "clients" ("tenantId", "normalizedDocument")
        WHERE "normalizedDocument" IS NOT NULL;
      CREATE INDEX "IDX_clients_tenant_norm_whatsapp"
        ON "clients" ("tenantId", "normalizedWhatsapp")
        WHERE "normalizedWhatsapp" IS NOT NULL;
      CREATE INDEX "IDX_clients_tenant_norm_phone"
        ON "clients" ("tenantId", "normalizedPhone")
        WHERE "normalizedPhone" IS NOT NULL;
    `);

    await queryRunner.query(`
      CREATE TABLE "client_addresses" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "tenantId" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
        "clientId" uuid NOT NULL,
        "label" varchar(80) NOT NULL,
        "addressLine" text NOT NULL,
        "reference" varchar(255),
        "city" varchar(100),
        "state" varchar(100),
        "deliveryNotes" text,
        "isPrimary" boolean NOT NULL DEFAULT false,
        "isActive" boolean NOT NULL DEFAULT true,
        "createdByUserId" uuid REFERENCES "users"("id") ON DELETE SET NULL,
        "updatedByUserId" uuid REFERENCES "users"("id") ON DELETE SET NULL,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_client_addresses_tenant_id" UNIQUE ("tenantId", "id"),
        CONSTRAINT "FK_client_addresses_client" FOREIGN KEY ("tenantId", "clientId")
          REFERENCES "clients"("tenantId", "id") ON DELETE CASCADE,
        CONSTRAINT "CHK_client_addresses_label" CHECK (
          "label" <> '' AND "label" = btrim(regexp_replace("label", '[[:space:]]+', ' ', 'g'))
        ),
        CONSTRAINT "CHK_client_addresses_line" CHECK (btrim("addressLine") <> ''),
        CONSTRAINT "CHK_client_addresses_primary_active" CHECK (NOT "isPrimary" OR "isActive")
      )
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_client_addresses_primary"
        ON "client_addresses" ("tenantId", "clientId")
        WHERE "isPrimary" = true AND "isActive" = true;
      CREATE INDEX "IDX_client_addresses_tenant_client"
        ON "client_addresses" ("tenantId", "clientId");
    `);

    await queryRunner.query(`
      CREATE TABLE "client_contacts" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "tenantId" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
        "clientId" uuid NOT NULL,
        "name" varchar(150) NOT NULL,
        "roleOrRelation" varchar(80),
        "phone" varchar(40),
        "whatsapp" varchar(40),
        "email" varchar(160),
        "notes" text,
        "isPrimary" boolean NOT NULL DEFAULT false,
        "isActive" boolean NOT NULL DEFAULT true,
        "createdByUserId" uuid REFERENCES "users"("id") ON DELETE SET NULL,
        "updatedByUserId" uuid REFERENCES "users"("id") ON DELETE SET NULL,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_client_contacts_tenant_id" UNIQUE ("tenantId", "id"),
        CONSTRAINT "FK_client_contacts_client" FOREIGN KEY ("tenantId", "clientId")
          REFERENCES "clients"("tenantId", "id") ON DELETE CASCADE,
        CONSTRAINT "CHK_client_contacts_name" CHECK (
          "name" <> '' AND "name" = btrim(regexp_replace("name", '[[:space:]]+', ' ', 'g'))
        ),
        CONSTRAINT "CHK_client_contacts_primary_active" CHECK (NOT "isPrimary" OR "isActive")
      )
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_client_contacts_primary"
        ON "client_contacts" ("tenantId", "clientId")
        WHERE "isPrimary" = true AND "isActive" = true;
      CREATE INDEX "IDX_client_contacts_tenant_client"
        ON "client_contacts" ("tenantId", "clientId");
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "client_contacts"');
    await queryRunner.query('DROP TABLE "client_addresses"');
    await queryRunner.query('DROP TABLE "clients"');
  }
}
