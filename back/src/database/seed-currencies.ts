import { QueryRunner } from 'typeorm';

export async function seedCurrencies(queryRunner: QueryRunner): Promise<void> {
  await queryRunner.query(`
    INSERT INTO "currencies" ("code", "name", "symbol", "precision") VALUES
      ('USD', 'Dólar estadounidense', '$', 2),
      ('EUR', 'Euro', '€', 2),
      ('VES', 'Bolívar venezolano', 'Bs.', 2),
      ('COP', 'Peso colombiano', '$', 2),
      ('MXN', 'Peso mexicano', '$', 2)
    ON CONFLICT ("code") DO NOTHING
  `);
}
