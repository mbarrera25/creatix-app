import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddBranchesAndAudit1734000000000 implements MigrationInterface {
  name = 'AddBranchesAndAudit1734000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE "branches" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "tenantId" uuid NOT NULL, "name" character varying NOT NULL, "address" character varying, "phone" character varying, "isActive" boolean NOT NULL DEFAULT true, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_branches" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_branches_tenant_name" ON "branches" ("tenantId", "name")`);
    await queryRunner.query(`ALTER TABLE "branches" ADD CONSTRAINT "FK_branches_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);

    await queryRunner.query(`CREATE TABLE "audit_logs" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "tenantId" uuid NOT NULL, "actorUserId" uuid, "action" character varying NOT NULL, "entityType" character varying, "entityId" character varying, "metadata" text, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_audit_logs" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_audit_logs_tenant_created" ON "audit_logs" ("tenantId", "createdAt")`);
    await queryRunner.query(`ALTER TABLE "audit_logs" ADD CONSTRAINT "FK_audit_logs_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "audit_logs"`);
    await queryRunner.query(`ALTER TABLE "branches" DROP CONSTRAINT "FK_branches_tenant"`);
    await queryRunner.query(`DROP INDEX "IDX_branches_tenant_name"`);
    await queryRunner.query(`DROP TABLE "branches"`);
  }
}
