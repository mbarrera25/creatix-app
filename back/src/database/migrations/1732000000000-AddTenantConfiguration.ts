import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTenantConfiguration1732000000000 implements MigrationInterface {
  name = 'AddTenantConfiguration1732000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "tenants" ADD "legalName" character varying`);
    await queryRunner.query(`ALTER TABLE "tenants" ADD "taxId" character varying`);
    await queryRunner.query(`ALTER TABLE "tenants" ADD "phone" character varying`);
    await queryRunner.query(`ALTER TABLE "tenants" ADD "email" character varying`);
    await queryRunner.query(`ALTER TABLE "tenants" ADD "address" character varying`);
    await queryRunner.query(`ALTER TABLE "tenants" ADD "website" character varying`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "tenants" DROP COLUMN "website"`);
    await queryRunner.query(`ALTER TABLE "tenants" DROP COLUMN "address"`);
    await queryRunner.query(`ALTER TABLE "tenants" DROP COLUMN "email"`);
    await queryRunner.query(`ALTER TABLE "tenants" DROP COLUMN "phone"`);
    await queryRunner.query(`ALTER TABLE "tenants" DROP COLUMN "taxId"`);
    await queryRunner.query(`ALTER TABLE "tenants" DROP COLUMN "legalName"`);
  }
}
