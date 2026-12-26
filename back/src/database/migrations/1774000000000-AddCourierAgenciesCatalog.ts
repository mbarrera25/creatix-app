import { MigrationInterface, QueryRunner } from 'typeorm';
import {
  CourierAgencySeed,
  MRW_VENEZUELA_AGENCIES,
} from '../seeds/mrw-venezuela-agencies';

const ZOOM_MAIN_AGENCIES: CourierAgencySeed[] = [
  {
    courierCode: 'ZOOM',
    code: 'ZM-CCS-01',
    name: 'La Urbina (Sede Principal)',
    state: 'Distrito Capital',
    city: 'Caracas',
    address:
      'Calle 7, Edificio Grupo ZOOM, Sector Sur, Urbanización La Urbina, Caracas.',
    latitude: null,
    longitude: null,
  },
  {
    courierCode: 'ZOOM',
    code: 'ZM-CCS-02',
    name: 'Bello Campo / Chacao',
    state: 'Distrito Capital',
    city: 'Caracas',
    address:
      'Av. Andrés Bello con Av. Oropeza Castillo, Centro Letonia, Chacao, Caracas.',
    latitude: null,
    longitude: null,
  },
  {
    courierCode: 'ZOOM',
    code: 'ZM-CCS-03',
    name: 'Plaza Venezuela',
    state: 'Distrito Capital',
    city: 'Caracas',
    address: 'Zona Plaza Venezuela / Boulevard de Sabana Grande, Caracas.',
    latitude: null,
    longitude: null,
  },
  {
    courierCode: 'ZOOM',
    code: 'ZM-VAL-01',
    name: 'Av. Bolívar Norte',
    state: 'Carabobo',
    city: 'Valencia',
    address: 'Avenida Bolívar Norte, Valencia, Estado Carabobo.',
    latitude: null,
    longitude: null,
  },
  {
    courierCode: 'ZOOM',
    code: 'ZM-VAL-02',
    name: 'C.C. Metrópolis',
    state: 'Carabobo',
    city: 'San Diego',
    address: 'Centro Comercial Metrópolis, San Diego, Estado Carabobo.',
    latitude: null,
    longitude: null,
  },
  {
    courierCode: 'ZOOM',
    code: 'ZM-MCB-01',
    name: 'Sector 18 de Octubre',
    state: 'Zulia',
    city: 'Maracaibo',
    address:
      'Calle K con Av. 5, Edificio Saladillo, PB, Local 5, Sector 18 de Octubre, Maracaibo.',
    latitude: null,
    longitude: null,
  },
  {
    courierCode: 'ZOOM',
    code: 'ZM-MCB-02',
    name: 'Casco Central / C.C. San Andresito',
    state: 'Zulia',
    city: 'Maracaibo',
    address:
      'Av. 100, C.C. San Andresito, Nivel PB, Local 8-54, Casco Central, Maracaibo.',
    latitude: null,
    longitude: null,
  },
  {
    courierCode: 'ZOOM',
    code: 'ZM-BQTO-01',
    name: 'Oficina Principal Barquisimeto',
    state: 'Lara',
    city: 'Barquisimeto',
    address:
      'Carrera 24, entre calles 23 y 24, Nro. 23-69, frente a Plaza Mora, Barquisimeto.',
    latitude: null,
    longitude: null,
  },
  {
    courierCode: 'ZOOM',
    code: 'ZM-MCY-01',
    name: 'Av. Miranda / Centro',
    state: 'Aragua',
    city: 'Maracay',
    address: 'Avenida Miranda, zona centro-norte, Maracay, Estado Aragua.',
    latitude: null,
    longitude: null,
  },
  {
    courierCode: 'ZOOM',
    code: 'ZM-PLC-01',
    name: 'Paseo Colón / Hotel Rasil',
    state: 'Anzoátegui',
    city: 'Puerto La Cruz',
    address:
      'Av. Paseo Colón, Edificio Hotel Rasil, Piso 1, Local 02, Puerto La Cruz.',
    latitude: null,
    longitude: null,
  },
  {
    courierCode: 'ZOOM',
    code: 'ZM-MRD-01',
    name: 'Oficina Principal Mérida',
    state: 'Mérida',
    city: 'Mérida',
    address: 'Zona centro de Mérida, Municipio Libertador, Estado Mérida.',
    latitude: null,
    longitude: null,
  },
  {
    courierCode: 'ZOOM',
    code: 'ZM-SCR-01',
    name: 'Oficina Principal San Cristóbal',
    state: 'Táchira',
    city: 'San Cristóbal',
    address: 'Zona centro de San Cristóbal, Estado Táchira.',
    latitude: null,
    longitude: null,
  },
];

export class AddCourierAgenciesCatalog1774000000000 implements MigrationInterface {
  name = 'AddCourierAgenciesCatalog1774000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "courier_agencies" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenantId" uuid,
        "courierCode" character varying(30) NOT NULL,
        "code" character varying(40) NOT NULL,
        "name" character varying(160) NOT NULL,
        "state" character varying(80) NOT NULL,
        "city" character varying(100) NOT NULL,
        "address" text NOT NULL,
        "latitude" character varying(32),
        "longitude" character varying(32),
        "isActive" boolean NOT NULL DEFAULT true,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_courier_agencies_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_courier_agencies_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_courier_agencies_global_code" ON "courier_agencies" ("courierCode", "code") WHERE "tenantId" IS NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_courier_agencies_lookup" ON "courier_agencies" ("courierCode", "state", "city")`,
    );

    const allSeeds = [...MRW_VENEZUELA_AGENCIES, ...ZOOM_MAIN_AGENCIES];
    const batchSize = 50;
    for (let i = 0; i < allSeeds.length; i += batchSize) {
      const batch = allSeeds.slice(i, i + batchSize);
      const placeholders: string[] = [];
      const params: unknown[] = [];
      let pIdx = 1;
      for (const ag of batch) {
        placeholders.push(
          `(NULL, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, true)`,
        );
        params.push(
          ag.courierCode,
          ag.code,
          ag.name,
          ag.state,
          ag.city,
          ag.address,
          ag.latitude,
          ag.longitude,
        );
      }
      await queryRunner.query(
        `INSERT INTO "courier_agencies"
          ("tenantId", "courierCode", "code", "name", "state", "city", "address", "latitude", "longitude", "isActive")
         VALUES ${placeholders.join(', ')}
         ON CONFLICT DO NOTHING`,
        params,
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_courier_agencies_lookup"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."UQ_courier_agencies_global_code"`,
    );
    await queryRunner.query(`DROP TABLE "courier_agencies"`);
  }
}
