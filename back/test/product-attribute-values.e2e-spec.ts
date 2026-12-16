import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource, In } from 'typeorm';
import { AppModule } from '../src/app.module';
import { ProductAttribute } from '../src/modules/catalogs/product-attribute.entity';
import { ProductAttributeValue } from '../src/modules/catalogs/product-attribute-value.entity';
import { AuditLog } from '../src/modules/tenants/audit-log.entity';
import { AuditService } from '../src/modules/tenants/audit.service';
import { TenantMembership, TenantRole } from '../src/modules/tenants/tenant-membership.entity';
import { Tenant, TenantStatus } from '../src/modules/tenants/tenant.entity';
import { User } from '../src/modules/tenants/user.entity';

const attributesRoute = '/api/tenants/active/catalogs/product-attributes';
const payload = { name: 'Pequeña', code: 'S', displayOrder: 1 };

describe('Valores de atributos (PostgreSQL y API)', () => {
  let app: INestApplication<App>;
  let db: DataSource;
  const tenantIds: string[] = [];
  const userIds: string[] = [];
  let owner: string;
  let admin: string;
  let member: string;
  let viewer: string;
  let foreignOwner: string;

  const values = (id: string) => `${attributesRoute}/${id}/values`;
  const read = (path: string, token = owner) => request(app.getHttpServer()).get(path).auth(token, { type: 'bearer' });
  const post = (path: string, body: object, token = owner) => request(app.getHttpServer()).post(path).auth(token, { type: 'bearer' }).send(body);
  const patch = (path: string, body: object, token = owner) => request(app.getHttpServer()).patch(path).auth(token, { type: 'bearer' }).send(body);
  async function attribute(name: string, type = 'SELECT', token = owner) {
    const { body } = await post(attributesRoute, { name, code: randomUUID().slice(0, 12), type }, token).expect(201);
    return body.id as string;
  }

  beforeAll(async () => {
    app = (await Test.createTestingModule({ imports: [AppModule] }).compile()).createNestApplication({ logger: false });
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    db = app.get(DataSource);
    const makeTenant = async () => {
      const tenant = await db.getRepository(Tenant).save({ name: 'Prueba CRX-014', slug: randomUUID(), status: TenantStatus.ACTIVE });
      tenantIds.push(tenant.id);
      return tenant.id;
    };
    const makeUser = async (tenantId: string, role: TenantRole) => {
      const user = await db.getRepository(User).save({ email: `${randomUUID()}@crx014.test`, passwordHash: 'fixture', firstName: role });
      userIds.push(user.id);
      await db.getRepository(TenantMembership).save({ tenantId, userId: user.id, role });
      return app.get(JwtService).sign({ sub: user.id, email: user.email, tenantId });
    };
    const tenantId = await makeTenant();
    owner = await makeUser(tenantId, TenantRole.OWNER);
    admin = await makeUser(tenantId, TenantRole.ADMIN);
    member = await makeUser(tenantId, TenantRole.MEMBER);
    viewer = await makeUser(tenantId, TenantRole.VIEWER);
    foreignOwner = await makeUser(await makeTenant(), TenantRole.OWNER);
  });

  afterAll(async () => {
    if (!app) return;
    try {
      if (tenantIds.length) await db.getRepository(Tenant).delete({ id: In(tenantIds) });
      if (userIds.length) await db.getRepository(User).delete({ id: In(userIds) });
    } finally {
      await app.close();
    }
  });

  it('crea, consulta y edita con normalización, unicidad concurrente y validación de DTO', async () => {
    const id = await attribute('Talla');
    const path = values(id);
    const { body: item } = await post(path, { ...payload, name: '  Muy   pequeña ', code: ' x   s ', isActive: false }).expect(201);
    expect(item).toMatchObject({ attributeId: id, name: 'Muy pequeña', code: 'X S', isActive: false });
    await post(path, { ...payload, name: 'muy pequeña' }).expect(409);
    await post(path, { ...payload, code: ' x s ' }).expect(409);
    const concurrent = await Promise.all([post(path, payload), post(path, { ...payload, code: 'OTRO' })]);
    expect(concurrent.map((response) => response.status).sort()).toEqual([201, 409]);
    const valuePath = `${path}/${item.id}`;
    await read(valuePath).expect(200).expect(({ body }) => expect(body).toMatchObject({ id: item.id, attributeId: id }));
    await patch(valuePath, { name: '  Extra   pequeña ', displayOrder: 7, description: ' Guía ' }, admin).expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ name: 'Extra pequeña', displayOrder: 7, description: 'Guía' }));
    const other = await attribute('Corte');
    await post(values(other), { ...payload, name: 'Extra pequeña', code: 'X S' }).expect(201);
    await read(`${values(other)}/${item.id}`).expect(404);
    await patch(valuePath, { attributeId: other }).expect(400);
    for (const invalid of [{ name: ' ' }, { code: 'X'.repeat(21) }, { displayOrder: 0 }, { displayOrder: 1.2 }, { displayOrder: null }, { isActive: null }]) {
      await post(path, { ...payload, ...invalid }).expect(400);
    }
  });

  it('valida tipos, permisos y pertenencia en la API y en la clave foránea', async () => {
    const id = await attribute('Selección de prueba');
    const foreignId = await attribute('Selección externa', 'SELECT', foreignOwner);
    const path = values(id);
    const { body: item } = await post(path, payload).expect(201);
    for (const type of ['TEXT', 'NUMBER', 'BOOLEAN', 'COLOR', 'REFERENCE']) {
      const incompatible = values(await attribute(`Tipo ${type}`, type));
      await read(incompatible).expect(400);
      await post(incompatible, payload).expect(400);
    }
    await read(path, member).expect(200);
    await read(`${path}/${item.id}`, member).expect(200);
    await read(path, viewer).expect(403);
    await read(`${attributesRoute}/value-attributes`, viewer).expect(403);
    await post(path, payload, member).expect(403);
    await patch(`${path}/${item.id}`, { name: 'Cambio' }, member).expect(403);
    await patch(`${path}/${item.id}/status`, { isActive: false }, member).expect(403);
    await patch(`${path}/reorder`, { valueId: item.id, direction: 'up' }, member).expect(403);
    await read(path, foreignOwner).expect(404);
    await read(`${path}/${item.id}`, foreignOwner).expect(404);
    await post(path, payload, foreignOwner).expect(404);
    await patch(`${path}/${item.id}`, { name: 'Cambio' }, foreignOwner).expect(404);
    await patch(`${path}/${item.id}/status`, { isActive: false }, foreignOwner).expect(404);
    await patch(`${path}/reorder`, { valueId: item.id, direction: 'up' }, foreignOwner).expect(404);
    await patch(`${attributesRoute}/${id}`, { type: 'TEXT' }).expect(409);
    await expect(db.getRepository(ProductAttribute).delete({ id, tenantId: item.tenantId }))
      .rejects.toMatchObject({ driverError: { constraint: 'FK_product_attribute_values_definition' } });
    await expect(db.getRepository(ProductAttributeValue).insert({ ...payload, tenantId: item.tenantId, attributeId: foreignId }))
      .rejects.toMatchObject({ driverError: { constraint: 'FK_product_attribute_values_definition' } });
  });

  it('conserva los valores al desactivar el atributo y registra los cambios de estado', async () => {
    const id = await attribute('Estado');
    const path = values(id);
    const { body: item } = await post(path, payload).expect(201);
    const status = `${path}/${item.id}/status`;
    await patch(status, { isActive: false }).expect(200).expect(({ body }) => expect(body.isActive).toBe(false));
    await patch(status, { isActive: true }).expect(200).expect(({ body }) => expect(body.isActive).toBe(true));
    await patch(`${attributesRoute}/${id}/status`, { isActive: false }).expect(200);
    await read(path).expect(200).expect(({ body }) => expect(body.attribute.isActive).toBe(false));
    await read(`${path}/${item.id}`).expect(200).expect(({ body }) => expect(body.isActive).toBe(true));
    await post(path, { ...payload, code: 'X' }).expect(409);
    await patch(`${path}/${item.id}`, { name: 'Cambio' }).expect(409);
    await patch(status, { isActive: false }).expect(409);
    await patch(`${path}/reorder`, { valueId: item.id, direction: 'up' }).expect(409);
    const events = await db.getRepository(AuditLog).findBy({ entityId: item.id, entityType: 'ProductAttributeValue' });
    expect(events.map((event) => event.action).sort()).toEqual([
      'PRODUCT_ATTRIBUTE_VALUE_ACTIVATED', 'PRODUCT_ATTRIBUTE_VALUE_CREATED', 'PRODUCT_ATTRIBUTE_VALUE_DEACTIVATED',
    ]);
    expect(events.every((event) => event.tenantId === tenantIds[0] && event.actorUserId === userIds[0])).toBe(true);
  });

  it('pagina ambos listados, aplica búsqueda y filtros y mueve valores respecto del orden completo', async () => {
    const id = await attribute('Paginación Alfa');
    const secondId = await attribute('Paginación Bravo');
    await attribute('Paginación Charlie');
    const path = values(id);
    const master = `${attributesRoute}/value-attributes`;
    const first = (await post(path, { name: 'Pequeña', code: 'S', displayOrder: 5 }).expect(201)).body;
    const second = (await post(path, { name: 'Mediana', code: 'M', displayOrder: 5, isActive: false }).expect(201)).body;
    const third = (await post(path, { name: 'Grande', code: 'L', displayOrder: 12 }).expect(201)).body;
    await read(master, member).query({ search: 'paginación', pageSize: 1, page: 2 }).expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ items: [{ id: secondId, valueCount: 0 }], total: 3, page: 2 }));
    await read(master).query({ search: 'paginación', pageSize: 1, selectedId: secondId }).expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ items: [{ id: secondId }], total: 3, page: 2 }));
    await read(master).query({ search: 'paginación', pageSize: 1 }).expect(200)
      .expect(({ body }) => expect(body.items).toMatchObject([{ id, valueCount: 3 }]));
    await read(path).query({ page: 30, pageSize: 2 }).expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ page: 2, total: 3, stats: { total: 3, active: 2, inactive: 1 },
        items: [{ id: third.id, canMoveUp: true, canMoveDown: false }] }));
    await read(path).query({ search: ' m ', status: 'inactive' }).expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ items: [{ id: second.id }], total: 1, stats: { total: 3 } }));
    for (const parameters of [{ page: 0 }, { pageSize: 101 }, { pageSize: 'foo' }, { status: 'unknown' }]) {
      await read(path).query(parameters).expect(400);
    }
    const ordered = [first.id, second.id].sort();
    const { body: before } = await read(path).expect(200);
    expect(before.items.map(({ id: valueId }: ProductAttributeValue) => valueId)).toEqual([...ordered, third.id]);
    await patch(`${path}/reorder`, { valueId: third.id, direction: 'up' }).expect(200, { moved: true });
    const { body: after } = await read(path).expect(200);
    expect(after.items.map((value: ProductAttributeValue) => [value.id, value.displayOrder])).toEqual([
      [ordered[0], 1], [third.id, 2], [ordered[1], 3],
    ]);
    await patch(`${path}/reorder`, { valueId: ordered[0], direction: 'up' }).expect(200, { moved: false });
    const event = await db.getRepository(AuditLog).findOneByOrFail({ entityId: third.id, action: 'PRODUCT_ATTRIBUTE_VALUE_REORDERED' });
    expect(JSON.parse(event.metadata!)).toMatchObject({ attributeId: id, direction: 'up', changes: expect.arrayContaining([{ id: third.id, before: 12, after: 2 }]) });
  });

  it('revierte creación, edición, estado y orden si falla la auditoría', async () => {
    const path = values(await attribute('Auditoría'));
    const first = (await post(path, payload).expect(201)).body;
    const second = (await post(path, { name: 'Grande', code: 'L', displayOrder: 4 }).expect(201)).body;
    await patch(`${path}/${first.id}`, { description: 'Nueva' }).expect(200);
    const event = await db.getRepository(AuditLog).findOneByOrFail({ entityId: first.id, action: 'PRODUCT_ATTRIBUTE_VALUE_UPDATED' });
    expect(JSON.parse(event.metadata!)).toMatchObject({ before: { description: null }, after: { description: 'Nueva' } });
    const audit = jest.spyOn(app.get(AuditService), 'log').mockRejectedValue(new Error('Fallo de auditoría simulado'));
    try {
      await post(path, { name: 'Temporal', code: 'TMP', displayOrder: 2 }).expect(500);
      await patch(`${path}/${first.id}`, { description: 'Cambio' }).expect(500);
      await patch(`${path}/${first.id}/status`, { isActive: false }).expect(500);
      await patch(`${path}/reorder`, { valueId: second.id, direction: 'up' }).expect(500);
    } finally {
      audit.mockRestore();
    }
    await read(path).expect(200).expect(({ body }) => expect(body.items).toMatchObject([
      { id: first.id, displayOrder: 1, isActive: true, description: 'Nueva' }, { id: second.id, displayOrder: 4 },
    ]));
  });
});
