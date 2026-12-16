import { MigrationInterface, QueryRunner } from 'typeorm';

export class MakeOrderChannelAndDeliveryNullableForDrafts1767000000000 implements MigrationInterface {
  name = 'MakeOrderChannelAndDeliveryNullableForDrafts1767000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "orders"
        ALTER COLUMN "salesChannelId" DROP NOT NULL,
        ALTER COLUMN "deliveryMethodId" DROP NOT NULL,
        ALTER COLUMN "deliveryMethodSnapshot" DROP NOT NULL
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "orders"
        ALTER COLUMN "deliveryMethodSnapshot" SET NOT NULL,
        ALTER COLUMN "deliveryMethodId" SET NOT NULL,
        ALTER COLUMN "salesChannelId" SET NOT NULL
    `);
  }
}
