import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource, In } from 'typeorm';
import { AppModule } from '../src/app.module';
import { PersonalizationTechnique } from '../src/modules/catalogs/personalization-technique.entity';
import { AuditLog } from '../src/modules/tenants/audit-log.entity';
import { AuditService } from '../src/modules/tenants/audit.service';
import { TenantMembership, TenantRole } from '../src/modules/tenants/tenant-membership.entity';
import { Tenant, TenantStatus } from '../src/modules/tenants/tenant.entity';
import { User } from '../src/modules/tenants/user.entity';

const route = '/api/tenants/active/catalogs/personalization-techniques';

describe('Técnicas de personalización (PostgreSQL y API)', () => {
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
      const tenant = await db.getRepository(Tenant).save({ name: 'Prueba CRX-016', slug: randomUUID(), status: TenantStatus.ACTIVE });
      return tenant.id;
    };
    const makeUser = async (activeTenant: string, role: TenantRole) => {
      const user = await db.getRepository(User).save({ email: `${randomUUID()}@crx016.test`, passwordHash: 'fixture', firstName: role });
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

  it('crea, normaliza, consulta por UUID y edita sin cambiar identidad', async () => {
    const { body: created } = await post({ name: '  DTF\t  textil  ', code: ' dtf\n tx  ', description: '  Sobre tela  ' }).expect(201);
    expect(created).toMatchObject({ tenantId, name: 'DTF textil', code: 'DTF TX', description: 'Sobre tela', isActive: true });
    expect(created).toEqual(expect.objectContaining({ id: expect.any(String), createdAt: expect.any(String), updatedAt: expect.any(String) }));
    const path = `${route}/${created.id}`;
    await read(path, member).expect(200, created);
    await patch(path, { name: '  DTF  Textil XL ', description: null }, admin).expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ id: created.id, name: 'DTF Textil XL', code: 'DTF TX', description: null, createdAt: created.createdAt }));
  });

  it('valida tipos, estados, límites, campos obligatorios y parámetros de página', async () => {
    const valid = { name: 'Válida', code: 'VAL' };
    for (const body of [
      {}, { name: 'Sin código' }, { code: 'SIN-NOMBRE' }, { ...valid, name: ' \t ' }, { ...valid, code: null },
      { ...valid, name: 'a'.repeat(81) }, { ...valid, code: 'a'.repeat(21) }, { ...valid, description: 'a'.repeat(501) },
      { ...valid, description: 7 }, { ...valid, isActive: 'true' }, { ...valid, isActive: null }, { ...valid, tenantId },
    ]) await post(body).expect(400);

    const { body: created } = await post({ ...valid, isActive: false }).expect(201);
    expect(created).toMatchObject({ isActive: false, description: null });
    await patch(`${route}/${created.id}`, { name: null }).expect(400);
    await patch(`${route}/${created.id}/status`, { isActive: 1 }).expect(400);
    await read(`${route}/no-es-uuid`).expect(400);
    for (const query of ['page=0', 'pageSize=11', 'pageSize=101', 'status=otro', `tenantId=${foreignTenantId}`, `search=${'x'.repeat(101)}`]) {
      await read(`${route}?${query}`).expect(400);
    }
    await read(`${route}/active?status=inactive`).expect(400);
    await read(`${route}/active?pageSize=11`).expect(400);
  });

  it('protege unicidad de nombre y código incluso para inactivos y altas concurrentes', async () => {
    const { body: created } = await post({ name: 'Vinil adhesivo', code: 'VIN AD', isActive: false }).expect(201);
    await post({ name: '  VINIL   adhesivo  ', code: 'OTRO' }).expect(409)
      .expect(({ body }) => expect(body.message).toMatch(/nombre/));
    await post({ name: 'Otro', code: ' vin\tad ' }).expect(409)
      .expect(({ body }) => expect(body.message).toMatch(/código/));
    const { body: second } = await post({ name: 'Vinil textil', code: 'VIN TX' }).expect(201);
    await patch(`${route}/${second.id}`, { code: created.code }).expect(409);
    await patch(`${route}/${second.id}`, { name: created.name }).expect(409);

    const outcomes = await Promise.all([
      post({ name: 'Serigrafía', code: 'SER' }), post({ name: 'SERIGRAFÍA', code: 'SER2' }),
    ]);
    expect(outcomes.map(({ status }) => status).sort()).toEqual([201, 409]);
    const techniques = db.getRepository(PersonalizationTechnique);
    await expect(techniques.insert({ tenantId, name: 'VINIL ADHESIVO', code: 'DIRECTO' }))
      .rejects.toMatchObject({ driverError: { constraint: 'UQ_personalization_techniques_tenant_name' } });
    await expect(techniques.insert({ tenantId, name: 'Duplicado por código', code: 'VIN AD' }))
      .rejects.toMatchObject({ driverError: { constraint: 'UQ_personalization_techniques_tenant_code' } });
    await expect(techniques.insert({ tenantId, name: 'Nombre directo', code: ' no  canonico ' }))
      .rejects.toMatchObject({ driverError: { constraint: 'CHK_personalization_techniques_code' } });
  });

  it('combina búsqueda y estado antes de paginar y devuelve los indicadores del tenant completo', async () => {
    await db.getRepository(PersonalizationTechnique).insert(Array.from({ length: 24 }, (_, index) => {
      const number = String(24 - index).padStart(2, '0');
      return { tenantId, name: `Bordado ${number}`, code: `BR-${number}`, isActive: index % 2 === 0 };
    }));
    const { body: unfiltered } = await read().expect(200);
    expect(unfiltered).toMatchObject({ page: 1, pageSize: 10, total: unfiltered.stats.total });
    expect(unfiltered.items).toHaveLength(10);
    expect(unfiltered.stats.total).toBe(unfiltered.stats.active + unfiltered.stats.inactive);

    const { body: filtered } = await read(`${route}?search=%20bOrDaDo%20&status=active&page=2`).expect(200);
    expect(filtered).toMatchObject({ page: 2, pageSize: 10, totalPages: 2, total: 12, stats: unfiltered.stats });
    expect(filtered.items.map(({ code }) => code)).toEqual(['BR-22', 'BR-24']);
    await read(`${route}?search=br-03&status=inactive&page=9&pageSize=20`).expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ page: 1, pageSize: 20, total: 1, totalPages: 1, items: [{ code: 'BR-03' }], stats: unfiltered.stats }));
    await read(`${route}/active?search=br-&pageSize=50`).expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ pageSize: 50, total: 12, items: Array.from({ length: 12 }, () => ({ isActive: true })), stats: unfiltered.stats }));
    await read(`${route}?search=%25`).expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ items: [], total: 0, page: 1, totalPages: 1, stats: unfiltered.stats }));
  });

  it('acota listado, indicadores, detalle y mutaciones por tenant y permiso vigente', async () => {
    const definition = { name: 'Grabado láser', code: 'LAS' };
    const { body: created } = await post(definition).expect(201);
    await post(definition, foreign).expect(201);
    const path = `${route}/${created.id}`;
    await request(app.getHttpServer()).get(route).expect(401);
    await read(route, member).expect(200);
    await read(`${route}/active`, member).expect(200);
    await read(route, viewer).expect(403);
    await post({ name: 'Prueba rol', code: 'ROL' }, member).expect(403);
    await patch(path, { name: 'Cambio' }, member).expect(403);
    await patch(`${path}/status`, { isActive: false }, member).expect(403);
    await read(path, foreign).expect(404);
    await patch(path, { name: 'Cambio' }, foreign).expect(404);
    await patch(`${path}/status`, { isActive: false }, foreign).expect(404);
    await read(route, foreign).expect(200).expect(({ body }) => expect(body).toMatchObject({
      total: 1, items: [{ tenantId: foreignTenantId }], stats: { total: 1, active: 1, inactive: 0 },
    }));
    await db.getRepository(TenantMembership).update({ tenantId, role: TenantRole.VIEWER }, { isActive: false });
    await read(route, viewer).expect(403);
  });

  it('conserva UUID e historial, audita los cambios de datos y estado y omite eventos repetidos', async () => {
    const { body: created } = await post({ name: 'Sublimación', code: 'SUB' }).expect(201);
    const path = `${route}/${created.id}`;
    await patch(path, { description: 'Sobre cerámica', isActive: false }).expect(200);
    await patch(`${path}/status`, { isActive: false }).expect(200);
    await read(path, member).expect(200).expect(({ body }) => expect(body).toMatchObject({ id: created.id, isActive: false }));
    await read(`${route}/active?search=SUB`).expect(200).expect(({ body }) => expect(body.total).toBe(0));
    await patch(`${path}/status`, { isActive: true }).expect(200).expect(({ body }) => expect(body.id).toBe(created.id));
    const logs = await db.getRepository(AuditLog).findBy({ tenantId, entityId: created.id, entityType: 'PersonalizationTechnique' });
    expect(logs).toHaveLength(4);
    expect(logs.every((log) => log.actorUserId === users[0])).toBe(true);
    const events = Object.fromEntries(logs.map((log) => [log.action, JSON.parse(log.metadata!)]));
    expect(events).toEqual({
      PERSONALIZATION_TECHNIQUE_CREATED: { name: 'Sublimación', code: 'SUB', description: null, isActive: true },
      PERSONALIZATION_TECHNIQUE_UPDATED: { before: { description: null }, after: { description: 'Sobre cerámica' } },
      PERSONALIZATION_TECHNIQUE_DEACTIVATED: { before: true, after: false },
      PERSONALIZATION_TECHNIQUE_ACTIVATED: { before: false, after: true },
    });
  });

  it('revierte la mutación cuando falla la auditoría de la transacción', async () => {
    const { body: created } = await post({ name: 'Pintura artesanal', code: 'PIN' }).expect(201);
    const path = `${route}/${created.id}`;
    const audit = jest.spyOn(app.get(AuditService), 'log').mockRejectedValueOnce(new Error('Fallo de auditoría de prueba'));
    try {
      await patch(path, { description: 'Cambio que se revierte', isActive: false }).expect(500);
      await read(path).expect(200, created);
    } finally {
      audit.mockRestore();
    }
  });
});
