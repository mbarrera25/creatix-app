import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCancellationReturnReasons1746000000000 implements MigrationInterface {
  name = 'AddCancellationReturnReasons1746000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE cancellation_return_reasons (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "tenantId" uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
        name varchar(100) NOT NULL,
        code varchar(30) NOT NULL,
        description varchar(255),
        type varchar(12) NOT NULL CHECK (type IN ('CANCELLATION', 'RETURN')),
        "requiresObservations" boolean NOT NULL DEFAULT false,
        "isActive" boolean NOT NULL DEFAULT true,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_cancellation_return_reasons_reference" UNIQUE ("tenantId", id, type),
        CONSTRAINT "CHK_cancellation_return_reasons_name" CHECK (
          name <> '' AND name = btrim(regexp_replace(name, '[[:space:]]+', ' ', 'g'))
        ),
        CONSTRAINT "CHK_cancellation_return_reasons_code" CHECK (
          code <> '' AND code = upper(btrim(regexp_replace(code, '[[:space:]]+', ' ', 'g')))
        )
      );
      CREATE UNIQUE INDEX "UQ_cancellation_return_reasons_tenant_type_name"
        ON cancellation_return_reasons ("tenantId", type, lower(name));
      CREATE UNIQUE INDEX "UQ_cancellation_return_reasons_tenant_type_code"
        ON cancellation_return_reasons ("tenantId", type, lower(code));

      CREATE TABLE cancellation_return_reason_uses (
        "tenantId" uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
        "reasonId" uuid NOT NULL,
        type varchar(12) NOT NULL,
        PRIMARY KEY ("tenantId", "reasonId", type),
        CONSTRAINT "FK_cancellation_return_reason_uses_reason"
          FOREIGN KEY ("tenantId", "reasonId", type)
          REFERENCES cancellation_return_reasons ("tenantId", id, type)
          ON UPDATE RESTRICT
      )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE cancellation_return_reason_uses');
    await queryRunner.query('DROP TABLE cancellation_return_reasons');
  }
}
