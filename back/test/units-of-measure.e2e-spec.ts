import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource, In } from 'typeorm';
import { AppModule } from '../src/app.module';
import { UnitOfMeasure, UnitOrigin } from '../src/modules/catalogs/unit-of-measure.entity';
import { UnitsOfMeasureService } from '../src/modules/catalogs/units-of-measure.service';
import { AuditLog } from '../src/modules/tenants/audit-log.entity';
import { AuditService } from '../src/modules/tenants/audit.service';
import { TenantMembership, TenantRole } from '../src/modules/tenants/tenant-membership.entity';
import { Tenant, TenantStatus } from '../src/modules/tenants/tenant.entity';
import { User } from '../src/modules/tenants/user.entity';

const route = '/api/tenants/active/catalogs/units-of-measure';

describe('Unidades de medida (PostgreSQL y API)', () => {
  let app: INestApplication<App>;
  let db: DataSource;
  let tenantId: string;
  let foreignTenantId: string;
  const users: string[] = [];
  let owner: string;
  let admin: string;
  let member: string;
  let viewer: string;
  let foreign: string;

  const attributes = '/api/tenants/active/catalogs/product-attributes';
  const createAttribute = (code: string, unitOfMeasureId: string, token = owner) =>
    request(app.getHttpServer()).post(attributes).auth(token, { type: 'bearer' })
      .send({ name: code, code, type: 'MEASURE', unitOfMeasureId });
  const definition = (code: string, extra: object = {}) => ({
    name: code, code, symbol: 'Caja', dimension: 'QUANTITY', conversionFactor: '24', ...extra,
  });

  const read = (path = route, token = owner) => request(app.getHttpServer()).get(path).auth(token, { type: 'bearer' });
  const post = (body: object, token = owner) => request(app.getHttpServer()).post(route).auth(token, { type: 'bearer' }).send(body);
  const patch = (path: string, body: object, token = owner) => request(app.getHttpServer()).patch(path).auth(token, { type: 'bearer' }).send(body);

  beforeAll(async () => {
    app = (await Test.createTestingModule({ imports: [AppModule] }).compile()).createNestApplication({ logger: false });
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    db = app.get(DataSource);
    const makeTenant = async () => {
      const tenant = await db.getRepository(Tenant).save({ name: 'Prueba CRX-017', slug: randomUUID(), status: TenantStatus.ACTIVE });
      return tenant.id;
    };
    const makeUser = async (activeTenant: string, role: TenantRole) => {
      const user = await db.getRepository(User).save({ email: `${randomUUID()}@crx017.test`, passwordHash: 'fixture', firstName: role });
      users.push(user.id);
      await db.getRepository(TenantMembership).save({ tenantId: activeTenant, userId: user.id, role });
      return app.get(JwtService).sign({ sub: user.id, email: user.email, tenantId: activeTenant });
    };
    tenantId = await makeTenant();
    foreignTenantId = await makeTenant();
    owner = await makeUser(tenantId, TenantRole.OWNER);
    admin = await makeUser(tenantId, TenantRole.ADMIN);
    member = await makeUser(tenantId, TenantRole.MEMBER);
    viewer = await makeUser(tenantId, TenantRole.VIEWER);
    foreign = await makeUser(foreignTenantId, TenantRole.OWNER);
  });

  afterAll(async () => {
    if (!app) return;
    try {
      if (db) await db.getRepository(Tenant).delete({ id: In([tenantId, foreignTenantId].filter(Boolean)) });
      if (users.length) await db.getRepository(User).delete({ id: In(users) });
    } finally {
      await app.close();
    }
  });


  it('comparte 14 estándares de solo lectura y protege el acceso por rol', async () => {
    const { body } = await read(route + '?pageSize=20&origin=STANDARD').expect(200);
    expect(body.total).toBe(14);
    expect(body.stats).toEqual({ total: 14, active: 14, inactive: 0 });
    expect(body.bases.map(({ dimension }) => dimension).sort()).toEqual(['AREA', 'LENGTH', 'MASS', 'QUANTITY', 'TIME', 'VOLUME']);
    expect(body.bases.every((unit) => unit.isBaseUnit && unit.conversionFactor === '1.000000000000')).toBe(true);
    const { body: other } = await read(route + '?pageSize=20&origin=STANDARD', foreign).expect(200);
    expect(other.items).toEqual(body.items);
    const dozen = body.items.find(({ code }) => code === 'DOC');
    const path = `${route}/${dozen.id}`;
    await read(path, member).expect(200, dozen);
    await patch(path, { name: 'Cambio' }, admin).expect(403);
    await patch(path + '/status', { isActive: false }).expect(403);
    await post(definition('ROL'), member).expect(403);
    await read(route, viewer).expect(403);
    await request(app.getHttpServer()).get(route).expect(401);
  });

  it('crea para la empresa, normaliza campos y valida factores y colisiones de ambos orígenes', async () => {
    const payload = definition(' cajas\t24 ', { name: '  Caja  24 ', symbol: '  cJ  ' });
    const { body } = await post(payload, admin).expect(201);
    expect(body).toMatchObject({
      tenantId, code: 'CAJAS 24', name: 'Caja 24', symbol: 'cJ', origin: 'COMPANY',
      conversionFactor: '24.000000000000', isBaseUnit: false, isActive: true,
    });
    await post(payload, foreign).expect(201);
    const path = `${route}/${body.id}`;
    await read(path, foreign).expect(404);
    await patch(path, { symbol: 'CJ' }, foreign).expect(404);
    await post(definition('DUP', { name: 'Caja 24' })).expect(409);
    await post(definition('CAJAS 24')).expect(409);
    await post(definition('STD', { name: '  Docena  ' })).expect(409);
    await post(definition(' mL ')).expect(409);
    await expect(db.getRepository(UnitOfMeasure).insert({
      ...definition('CM'), tenantId, origin: 'COMPANY',
    } as Partial<UnitOfMeasure>)).rejects.toMatchObject({ driverError: { constraint: 'UQ_units_code' } });
    for (const conversionFactor of [0, '0', '-0.3', '1e-7', '0.0000000000001', '1000000000000000000', null]) {
      await post(definition('BAD', { conversionFactor })).expect(400);
    }
    for (const extra of [{ symbol: '' }, { symbol: 'a'.repeat(16) }, { dimension: 'OTHER' },
      { isActive: 'true' }, { origin: 'STANDARD' }, { tenantId: foreignTenantId }]) {
      await post(definition('BAD', extra)).expect(400);
    }
    const concurrent = await Promise.all([
      post(definition('RACE-1', { name: 'Paquete concurrente' })),
      post(definition('RACE-2', { name: 'PAQUETE CONCURRENTE' })),
    ]);
    expect(concurrent.map(({ status }) => status).sort()).toEqual([201, 409]);
  });

  it('combina búsqueda de símbolo, magnitud, origen y estado antes de paginar', async () => {
    await Promise.all(Array.from({ length: 13 }, (_, index) => {
      const suffix = String(index + 1).padStart(2, '0');
      return post(definition(`PAG-${suffix}`, { symbol: 'pkg!', isActive: index !== 0 })).expect(201);
    }));
    const { body: all } = await read().expect(200);
    const filters = 'search=pkg%21&dimension=QUANTITY&origin=COMPANY&status=active';
    const { body: page } = await read(`${route}?${filters}&page=2`).expect(200);
    expect(page).toMatchObject({ total: 12, totalPages: 2, pageSize: 10, page: 2, stats: all.stats });
    expect(page.items.map(({ code }) => code)).toEqual(['PAG-12', 'PAG-13']);
    await read(`${route}/active?dimension=AREA`).expect(200)
      .expect(({ body }) => expect(body.items.map(({ code }) => code).sort()).toEqual(['CM2', 'M2']));
    await read(`${route}?search=pkg%21&status=inactive`).expect(200)
      .expect(({ body }) => expect(body.items.map(({ code }) => code)).toEqual(['PAG-01']));
    await read(`${route}?pageSize=11`).expect(400);
  });

  it('vincula atributos por UUID, preserva inactivos y bloquea cambios de conversión con referencias', async () => {
    const { body: unit } = await post(definition('ATR-CJ')).expect(201);
    const path = `${route}/${unit.id}`;
    await createAttribute('ATR-AJENO', unit.id, foreign).expect(400);
    const { body: attribute } = await createAttribute('ATR-CAJA', unit.id).expect(201);
    expect(attribute).toMatchObject({ unitOfMeasureId: unit.id, unit: 'Caja' });
    await patch(path, { conversionFactor: '30' }).expect(409);
    await patch(path, { dimension: 'AREA' }).expect(409);
    await patch(path, { symbol: 'cja' }).expect(200);
    await patch(path + '/status', { isActive: false }).expect(200);
    await createAttribute('ATR-INAC', unit.id).expect(400);
    await request(app.getHttpServer()).get(attributes).auth(owner, { type: 'bearer' }).expect(200)
      .expect(({ body }) => expect(body).toContainEqual(expect.objectContaining({ id: attribute.id, unit: 'cja' })));
    await read(`${route}/active?search=ATR-CJ`).expect(200).expect(({ body }) => expect(body.total).toBe(0));
    await patch(path + '/status', { isActive: true }).expect(200);
    await createAttribute('ATR-ACT', unit.id).expect(201);
  });

  it('audita cambios de magnitud, factor y estado y revierte un fallo de auditoría', async () => {
    const { body: unit } = await post(definition('AUD-U')).expect(201);
    const path = `${route}/${unit.id}`;
    await patch(path, { dimension: 'MASS', conversionFactor: '0.03', isActive: false }).expect(200);
    await patch(path, { conversionFactor: '0.030' }).expect(200);
    const logs = await db.getRepository(AuditLog).findBy({ tenantId, entityId: unit.id });
    expect(logs).toHaveLength(3);
    const event = logs.find(({ action }) => action === 'UNIT_OF_MEASURE_UPDATED');
    expect(JSON.parse(event?.metadata ?? '{}')).toEqual({
      before: { dimension: 'QUANTITY', conversionFactor: '24.000000000000' },
      after: { dimension: 'MASS', conversionFactor: '0.030000000000' },
    });
    const audit = jest.spyOn(app.get(AuditService), 'log').mockRejectedValueOnce(new Error('Fallo simulado'));
    try {
      await patch(path + '/status', { isActive: true }).expect(500);
      await read(path).expect(200).expect(({ body }) => expect(body.isActive).toBe(false));
    } finally {
      audit.mockRestore();
    }
  });

  it('convierte las seis magnitudes, redondea una vez y rechaza incompatibilidad y acceso cruzado', async () => {
    const service = app.get(UnitsOfMeasureService);
    const standard = await db.getRepository(UnitOfMeasure).findBy({ origin: UnitOrigin.STANDARD });
    const byCode = Object.fromEntries(standard.map((unit) => [unit.code, unit.id]));
    const convert = (amount: string, from: string, to: string, scale?: number) =>
      service.convert(users[0], tenantId, amount, byCode[from], byCode[to], scale);
    for (const [amount, from, to, expected] of [
      ['2', 'DOC', 'UD', '24'], ['5', 'CM', 'MM', '50'], ['2.5', 'CM2', 'M2', '0.00025'],
      ['12.5', 'G', 'KG', '0.0125'], ['1.04', 'L', 'ML', '1040'], ['1.5', 'H', 'MIN', '90'],
      ['0.123456789012', 'M', 'M', '0.123456789012'], ['1', 'S', 'MIN', '0.016666666667'],
    ]) await expect(convert(amount, from, to)).resolves.toBe(expected);
    await expect(convert('-6', 'UD', 'DOC', 0)).resolves.toBe('-1');
    await expect(convert('6', 'UD', 'DOC', 0)).resolves.toBe('1');
    await expect(convert('1', 'M', 'L')).rejects.toThrow('magnitudes incompatibles');
    await expect(convert('1e2', 'M', 'CM')).rejects.toThrow('precisión decimal');
    await expect(service.convert(users[0], tenantId, '1', randomUUID(), byCode.UD)).rejects.toThrow('Unidad no encontrada');
    const { body: unit } = await post(definition('AJENA'), foreign).expect(201);
    await expect(service.convert(users[0], tenantId, '1', unit.id, byCode.UD)).rejects.toThrow('Unidad no encontrada');
  });
});
