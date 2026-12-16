import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource, In } from 'typeorm';
import { AppModule } from '../src/app.module';
import { ProductAttributeValue } from '../src/modules/catalogs/product-attribute-value.entity';
import { ProductColor, ProductColorType } from '../src/modules/catalogs/product-color.entity';
import { AuditLog } from '../src/modules/tenants/audit-log.entity';
import { AuditService } from '../src/modules/tenants/audit.service';
import { TenantMembership, TenantRole } from '../src/modules/tenants/tenant-membership.entity';
import { Tenant, TenantStatus } from '../src/modules/tenants/tenant.entity';
import { User } from '../src/modules/tenants/user.entity';

const catalogs = '/api/tenants/active/catalogs';
const route = `${catalogs}/product-colors`;
const solid = { name: 'Negro', code: 'NEG', type: ProductColorType.SOLID, tones: ['#000000'] };

describe('Colores de productos (PostgreSQL y API)', () => {
  let app: INestApplication<App>;
  let db: DataSource;
  const tenants: string[] = [];
  const users: string[] = [];
  let owner: string;
  let admin: string;
  let member: string;
  let viewer: string;
  let foreign: string;

  const read = (path = route, token = owner) => request(app.getHttpServer()).get(path).auth(token, { type: 'bearer' });
  const post = (body: object, token = owner, path = route) => request(app.getHttpServer()).post(path).auth(token, { type: 'bearer' }).send(body);
  const patch = (path: string, body: object, token = owner) => request(app.getHttpServer()).patch(path).auth(token, { type: 'bearer' }).send(body);

  beforeAll(async () => {
    app = (await Test.createTestingModule({ imports: [AppModule] }).compile()).createNestApplication({ logger: false });
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    db = app.get(DataSource);
    const makeTenant = async () => {
      const { id } = await db.getRepository(Tenant).save({ name: 'Prueba CRX-015', slug: randomUUID(), status: TenantStatus.ACTIVE });
      tenants.push(id);
      return id;
    };
    const makeUser = async (tenantId: string, role: TenantRole) => {
      const user = await db.getRepository(User).save({ email: `${randomUUID()}@crx015.test`, passwordHash: 'fixture', firstName: role });
      users.push(user.id);
      await db.getRepository(TenantMembership).save({ tenantId, userId: user.id, role });
      return app.get(JwtService).sign({ sub: user.id, email: user.email, tenantId });
    };
    const tenantId = await makeTenant();
    owner = await makeUser(tenantId, TenantRole.OWNER);
    admin = await makeUser(tenantId, TenantRole.ADMIN);
    member = await makeUser(tenantId, TenantRole.MEMBER);
    viewer = await makeUser(tenantId, TenantRole.VIEWER);
    foreign = await makeUser(await makeTenant(), TenantRole.OWNER);
  });

  afterAll(async () => {
    if (!app) return;
    try {
      if (tenants.length) await db.getRepository(Tenant).delete({ id: In(tenants) });
      if (users.length) await db.getRepository(User).delete({ id: In(users) });
    } finally {
      await app.close();
    }
  });

  it('crea las tres apariencias, normaliza, conserva el orden y comparte HEX entre registros', async () => {
    const { body: black } = await post({ ...solid, name: '  Negro   clásico ', code: ' negro  cl ' }).expect(201);
    expect(black).toMatchObject({ name: 'Negro clásico', code: 'NEGRO CL', tones: ['#000000'], patternName: null, isActive: true });
    await post(solid).expect(201);
    await post({ name: 'Azul y blanco', code: ' az-bl ', type: 'MULTICOLOR', tones: [' #aabbcc ', '#ffffff'] }, admin).expect(201)
      .expect(({ body }) => expect(body).toMatchObject({ code: 'AZ-BL', tones: ['#AABBCC', '#FFFFFF'], patternName: null }));
    await post({ name: 'Floral', code: 'FLO', type: 'PATTERN', patternName: '  Floral   tropical ' }).expect(201)
      .expect(({ body }) => expect(body).toMatchObject({ patternName: 'Floral tropical', tones: [] }));
    await read(`${route}/${black.id}`, member).expect(200).expect(({ body }) => expect(body).toMatchObject({ id: black.id }));
  });

  it('rechaza HEX, tonos y formas incompatibles tanto en la API como en PostgreSQL', async () => {
    const fields = { name: 'Inválido', code: 'ERR' };
    for (const appearance of [
      { type: 'SOLID', tones: ['#FFF'] }, { type: 'SOLID', tones: ['#123456\n#123456'] }, { type: 'SOLID', tones: ['#GG0000'] },
      { type: 'SOLID', tones: null }, { type: 'SOLID', tones: [42] }, { type: 'SOLID', tones: [] },
      { type: 'SOLID', tones: ['#000000', '#FFFFFF'] }, { type: 'SOLID', tones: ['#000000'], patternName: 'Rayas' },
      { type: 'MULTICOLOR', tones: ['#000000'] }, { type: 'MULTICOLOR', tones: ['#ffffff', '#FFFFFF'] },
      { type: 'MULTICOLOR', tones: Array.from({ length: 7 }, (_, index) => `#00000${index}`) },
      { type: 'PATTERN', patternName: ' ' }, { type: 'PATTERN', patternName: 'Rayas', tones: ['#FFFFFF'] },
    ]) await post({ ...fields, ...appearance }).expect(400);

    for (const [type, tones, patternName] of [
      ['SOLID', ['#ffaabb'], null], ['SOLID', { bad: '#FFFFFF' }, null], ['SOLID', [null], null],
      ['MULTICOLOR', ['#FFFFFF', '#FFFFFF'], null], ['PATTERN', [], '\t '], ['PATTERN', [], null],
    ]) {
      await expect(db.query(`
        INSERT INTO product_colors ("tenantId", name, code, type, tones, "patternName") VALUES ($1, $2, $3, $4, $5::jsonb, $6)
      `, [tenants[0], fields.name, fields.code, type, JSON.stringify(tones), patternName]))
        .rejects.toMatchObject({ driverError: { constraint: 'CHK_product_colors_appearance' } });
    }
  });

  it('garantiza unicidad de nombre y código para inactivos y solicitudes concurrentes', async () => {
    const inactive = { ...solid, name: '  Gris   piedra ', code: ' gp ', isActive: false };
    await post(inactive).expect(201);
    await post({ ...solid, name: 'gris piedra', code: 'NUEVO' }).expect(409);
    await post({ ...solid, name: 'Otro gris', code: 'GP' }).expect(409);
    const duplicates = await Promise.all([
      post({ ...solid, name: 'Gris cemento', code: 'GC-A' }), post({ ...solid, name: 'gris  cemento', code: 'GC-B' }),
    ]);
    expect(duplicates.map(({ status }) => status).sort()).toEqual([201, 409]);
    await post(inactive, foreign).expect(201);
    await expect(db.getRepository(ProductColor).insert({ ...solid, tenantId: tenants[0], name: 'Nombre libre', code: 'gp' }))
      .rejects.toMatchObject({ driverError: { constraint: 'UQ_product_colors_tenant_code' } });
  });

  it('edita, valida el cambio de tipo y audita la secuencia y estados sin perder la referencia', async () => {
    const { body: item } = await post({ ...solid, name: 'Editable', code: 'EDITOR' }).expect(201);
    const path = `${route}/${item.id}`;
    await patch(path, { type: 'MULTICOLOR' }).expect(400);
    await patch(path, { type: 'MULTICOLOR', tones: ['#FFFF00', '#FFFFFF'], description: 'Dos tonos' }, admin).expect(200);
    await patch(path, { tones: ['#FFFFFF', '#FFFF00'] }).expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ id: item.id, tones: ['#FFFFFF', '#FFFF00'] }));
    await patch(path, { type: 'PATTERN', patternName: 'Rayas' }).expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ id: item.id, patternName: 'Rayas', tones: [] }));
    await patch(path, { type: 'SOLID', tones: ['#000000'], patternName: 'Rayas' }).expect(400);
    await patch(`${path}/status`, { isActive: false }).expect(200);
    await read(path).expect(200).expect(({ body }) => expect(body.isActive).toBe(false));
    await read(`${route}/active`).query({ search: 'EDITOR' }).expect(200).expect(({ body }) => expect(body.items).toEqual([]));
    await patch(`${path}/status`, { isActive: true }).expect(200);
    await read(`${route}/active`).query({ search: 'EDITOR' }).expect(200).expect(({ body }) => expect(body.items).toMatchObject([{ id: item.id }]));
    const events = await db.getRepository(AuditLog).findBy({ entityId: item.id, entityType: 'ProductColor' });
    expect(new Set(events.map(({ action }) => action))).toEqual(new Set([
      'PRODUCT_COLOR_CREATED', 'PRODUCT_COLOR_UPDATED', 'PRODUCT_COLOR_TYPE_CHANGED', 'PRODUCT_COLOR_TONES_CHANGED',
      'PRODUCT_COLOR_DEACTIVATED', 'PRODUCT_COLOR_ACTIVATED',
    ]));
    expect(events.some((event) => event.action === 'PRODUCT_COLOR_TYPE_CHANGED' && event.actorUserId === users[1] &&
      event.tenantId === tenants[0] && event.metadata === JSON.stringify({ before: 'SOLID', after: 'MULTICOLOR' }))).toBe(true);
    expect(events.some((event) => event.action === 'PRODUCT_COLOR_TONES_CHANGED' &&
      event.metadata === JSON.stringify({ before: ['#FFFF00', '#FFFFFF'], after: ['#FFFFFF', '#FFFF00'] }))).toBe(true);
    const attempts = events.length;
    await patch(path, { patternName: 'Rayas' }).expect(200);
    expect(await db.getRepository(AuditLog).countBy({ entityId: item.id })).toBe(attempts);
  });

  it('pagina después de buscar por nombre, código o HEX y mantiene los indicadores de la empresa', async () => {
    await post({ name: 'Tonos de búsqueda', code: 'TON-BUSQ', type: 'MULTICOLOR', tones: ['#A05BAC', '#FFFFFF'] }).expect(201);
    const { body: before } = await read().expect(200);
    await db.query(`
      INSERT INTO product_colors ("tenantId", name, code, type, tones, "isActive")
      SELECT $1, 'Paginación ' || lpad(n::text, 2, '0'), 'PAG-' || n, 'SOLID', '["#EA00AF"]'::jsonb, n % 2 = 0
      FROM generate_series(1, 52) AS numbers(n)
    `, [tenants[0]]);
    await read().query({ search: 'paginación', page: 2 }).expect(200).expect(({ body }) => {
      expect(body).toMatchObject({ total: 52, totalPages: 6, page: 2, pageSize: 10,
        stats: { total: before.stats.total + 52, active: before.stats.active + 26, multicolorAndPattern: before.stats.multicolorAndPattern } });
      expect(body.items).toHaveLength(10);
      expect(body.items[0].code).toBe('PAG-11');
    });
    await read().query({ search: '#ea00af', page: 20, pageSize: 50 }).expect(200).expect(({ body }) => {
      expect(body).toMatchObject({ total: 52, page: 2, pageSize: 50, totalPages: 2 });
      expect(body.items).toMatchObject([{ code: 'PAG-51' }, { code: 'PAG-52' }]);
    });
    await read().query({ search: 'pag-', pageSize: 20, type: 'SOLID', status: 'inactive' }).expect(200).expect(({ body }) => {
      expect(body).toMatchObject({ total: 26, totalPages: 2 });
      expect(body.items[0]).toMatchObject({ code: 'PAG-1', isActive: false });
    });
    await read().query({ search: 'a05bac', type: 'MULTICOLOR', status: 'active' }).expect(200)
      .expect(({ body }) => expect(body.items).toMatchObject([{ code: 'TON-BUSQ', tones: ['#A05BAC', '#FFFFFF'] }]));
    await read(`${route}/active`).query({ search: '#ea00af' }).expect(200).expect(({ body }) => {
      expect(body.total).toBe(26);
      expect(body.items.every((item: ProductColor) => item.isActive)).toBe(true);
    });
    await read().query({ search: '#ea00af', type: 'PATTERN' }).expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ total: 0, page: 1, totalPages: 1, items: [] }));
    for (const query of [{ page: 0 }, { pageSize: 101 }, { pageSize: 0 }, { type: 'UNKNOWN' }, { status: 'all' }]) await read().query(query).expect(400);
  });

  it('protege consultas, indicadores, escrituras e integración con atributos Color por tenant y rol', async () => {
    const sample = { ...solid, name: 'Solo de mi empresa', code: 'INTERNO' };
    const { body: foreignCatalog } = await read(route, foreign).expect(200);
    const { body: item } = await post(sample).expect(201);
    const path = `${route}/${item.id}`;
    await read(route, member).expect(200);
    await read(`${route}/active`, member).expect(200);
    await read(route, viewer).expect(403);
    await read(`${route}/active`, viewer).expect(403);
    await post(sample, member).expect(403);
    await patch(path, { name: 'Otro' }, member).expect(403);
    await patch(`${path}/status`, { isActive: false }, member).expect(403);
    await read(path, foreign).expect(404);
    await patch(path, { name: 'Otro' }, foreign).expect(404);
    await patch(`${path}/status`, { isActive: false }, foreign).expect(404);
    await read(route, foreign).query({ search: 'INTERNO' }).expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ items: [], total: 0, stats: foreignCatalog.stats }));
    const attributes = `${catalogs}/product-attributes`;
    const { body: color } = await post({ name: 'Color textil', code: 'COLOR', type: 'COLOR' }, owner, attributes).expect(201);
    const { body: select } = await post({ name: 'Corte', code: 'CORTE', type: 'SELECT' }, owner, attributes).expect(201);
    await read(`${attributes}/${color.id}/values`).expect(400);
    await post({ name: item.name, code: item.code, displayOrder: 1 }, owner, `${attributes}/${color.id}/values`).expect(400);
    await post({ name: 'Clásico', code: 'CLAS', displayOrder: 1 }, owner, `${attributes}/${select.id}/values`).expect(201);
    expect(await db.getRepository(ProductAttributeValue).countBy({ tenantId: tenants[0], attributeId: color.id })).toBe(0);
  });

  it('revierte la creación y los cambios de apariencia o estado si falla la auditoría', async () => {
    const { body: item } = await post({ ...solid, name: 'Auditable', code: 'AUD' }).expect(201);
    const path = `${route}/${item.id}`;
    const audit = jest.spyOn(app.get(AuditService), 'log').mockRejectedValue(new Error('Fallo de auditoría simulado'));
    try {
      await post({ ...solid, name: 'Temporal', code: 'TMP' }).expect(500);
      await patch(path, { type: 'PATTERN', patternName: 'Rayas' }).expect(500);
      await patch(`${path}/status`, { isActive: false }).expect(500);
    } finally {
      audit.mockRestore();
    }
    expect(await db.getRepository(ProductColor).countBy({ tenantId: tenants[0], code: 'TMP' })).toBe(0);
    await read(path).expect(200).expect(({ body }) => expect(body).toMatchObject({ type: 'SOLID', tones: ['#000000'], isActive: true }));
  });
});
