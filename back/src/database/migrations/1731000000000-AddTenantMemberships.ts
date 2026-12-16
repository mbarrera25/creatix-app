import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTenantMemberships1731000000000 implements MigrationInterface {
  name = 'AddTenantMemberships1731000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "tenants" ADD "status" character varying NOT NULL DEFAULT 'PENDING'`);
    await queryRunner.query(`ALTER TABLE "users" ADD "platformRole" character varying NOT NULL DEFAULT 'USER'`);
    await queryRunner.query(`CREATE TABLE "tenant_memberships" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "userId" uuid NOT NULL, "tenantId" uuid NOT NULL, "role" character varying NOT NULL DEFAULT 'MEMBER', "isActive" boolean NOT NULL DEFAULT true, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_tenant_memberships" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE UNIQUE INDEX "IDX_tenant_memberships_user_tenant" ON "tenant_memberships" ("userId", "tenantId")`);
    await queryRunner.query(`ALTER TABLE "tenant_memberships" ADD CONSTRAINT "FK_tenant_memberships_user" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "tenant_memberships" ADD CONSTRAINT "FK_tenant_memberships_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "tenant_memberships" DROP CONSTRAINT "FK_tenant_memberships_tenant"`);
    await queryRunner.query(`ALTER TABLE "tenant_memberships" DROP CONSTRAINT "FK_tenant_memberships_user"`);
    await queryRunner.query(`DROP INDEX "IDX_tenant_memberships_user_tenant"`);
    await queryRunner.query(`DROP TABLE "tenant_memberships"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "platformRole"`);
    await queryRunner.query(`ALTER TABLE "tenants" DROP COLUMN "status"`);
  }
}
