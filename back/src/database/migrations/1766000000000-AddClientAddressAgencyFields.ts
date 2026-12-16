import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddClientAddressAgencyFields1766000000000 implements MigrationInterface {
  name = 'AddClientAddressAgencyFields1766000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "client_addresses"
        ADD COLUMN "addressType" varchar(24) NOT NULL DEFAULT 'STANDARD',
        ADD COLUMN "courierAgency" varchar(80),
        ADD COLUMN "agencyBranch" varchar(120),
        ADD CONSTRAINT "CHK_client_addresses_type" CHECK (
          "addressType" IN ('STANDARD', 'AGENCY')
        )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "client_addresses"
        DROP CONSTRAINT "CHK_client_addresses_type",
        DROP COLUMN "agencyBranch",
        DROP COLUMN "courierAgency",
        DROP COLUMN "addressType"
    `);
  }
}
