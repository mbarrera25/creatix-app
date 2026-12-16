import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource, In } from 'typeorm';
import { AppModule } from '../src/app.module';
import { ProductAttribute, ProductAttributeType } from '../src/modules/catalogs/product-attribute.entity';
import { AuditLog } from '../src/modules/tenants/audit-log.entity';
import { AuditService } from '../src/modules/tenants/audit.service';
import { TenantMembership, TenantRole } from '../src/modules/tenants/tenant-membership.entity';
import { Tenant, TenantStatus } from '../src/modules/tenants/tenant.entity';
import { User } from '../src/modules/tenants/user.entity';

const route = '/api/tenants/active/catalogs/product-attributes';

describe('Atributos de productos (PostgreSQL y API)', () => {
  let app: INestApplication<App>;
  let database: DataSource;
  const tenants: Tenant[] = [];
  const users: User[] = [];
  let owner: string;
  let admin: string;
  let member: string;
  let viewer: string;
  let otherOwner: string;

  const get = (token = owner) => request(app.getHttpServer()).get(route).auth(token, { type: 'bearer' });
  const post = (body: object, token = owner) =>
    request(app.getHttpServer()).post(route).auth(token, { type: 'bearer' }).send(body);
  const patch = (id: string, body: object, token = owner) =>
    request(app.getHttpServer()).patch(`${route}/${id}`).auth(token, { type: 'bearer' }).send(body);
  const status = (id: string, isActive: boolean, token = owner) =>
    request(app.getHttpServer()).patch(`${route}/${id}/status`).auth(token, { type: 'bearer' }).send({ isActive });

  async function create(code: string, fields = {}, token = owner): Promise<ProductAttribute> {
    const response = await post({ name: `Atributo ${code}`, code, type: 'TEXT', ...fields }, token).expect(201);
    return response.body as ProductAttribute;
  }

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication({ logger: false });
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    database = app.get(DataSource);

    const makeTenant = async () => {
      const tenant = await database.getRepository(Tenant).save({
        name: 'Prueba CRX-013', slug: `crx013-${randomUUID()}`, status: TenantStatus.ACTIVE,
      });
      tenants.push(tenant);
      return tenant;
    };
    const makeUser = async (tenant: Tenant, role: TenantRole) => {
      const user = await database.getRepository(User).save({
        email: `${randomUUID()}@crx013.test`, passwordHash: 'fixture', firstName: role,
      });
      users.push(user);
      await database.getRepository(TenantMembership).save({ tenantId: tenant.id, userId: user.id, role });
      return app.get(JwtService).sign({ sub: user.id, email: user.email, tenantId: tenant.id });
    };
    const tenant = await makeTenant();
    const foreign = await makeTenant();
    owner = await makeUser(tenant, TenantRole.OWNER);
    admin = await makeUser(tenant, TenantRole.ADMIN);
    member = await makeUser(tenant, TenantRole.MEMBER);
    viewer = await makeUser(tenant, TenantRole.VIEWER);
    otherOwner = await makeUser(foreign, TenantRole.OWNER);
  });

  afterAll(async () => {
    if (!app) return;
    try {
      if (tenants.length) await database.getRepository(Tenant).delete({ id: In(tenants.map((tenant) => tenant.id)) });
      if (users.length) await database.getRepository(User).delete({ id: In(users.map((user) => user.id)) });
    } finally {
      await app.close();
    }
  });

  it('registra los siete tipos y distingue atributos descriptivos y de variantes', async () => {
    for (const type of Object.values(ProductAttributeType)) {
      const generatesVariants = ['SELECT', 'COLOR'].includes(type);
      const unit = type === ProductAttributeType.MEASURE ? 'mL' : null;
      const attribute = await create(type, { type, generatesVariants, unit });
      expect(attribute).toMatchObject({ type, generatesVariants, unit, isActive: true });
    }
    expect((await get().expect(200)).body).toHaveLength(7);
  });

  it('valida entradas y consistencia de unidad en alta y edición', async () => {
    const fields = { name: 'Inválido', code: 'INV' };
    for (const invalid of [
      { type: 'OTHER' }, { type: 'MEASURE' }, { type: 'MEASURE', unit: '  ' }, { type: 'TEXT', unit: 'm' },
      { type: 'TEXT', generatesVariants: 'false' }, { type: 'TEXT', isActive: null }, { type: 'TEXT', name: '  ' },
      { type: 'TEXT', unit: 1 }, { type: null },
    ]) await post({ ...fields, ...invalid }).expect(400);

    const attribute = await create('UNITS', { type: 'MEASURE', unit: '  mL  ' });
    expect(attribute.unit).toBe('mL');
    expect(attribute.unitOfMeasureId).toEqual(expect.any(String));
    await patch(attribute.id, { type: 'TEXT' }).expect(400);
    await patch(attribute.id, { unit: null }).expect(400);
    await patch(attribute.id, { type: null }).expect(400);
    await patch(attribute.id, { generatesVariants: null }).expect(400);
    const { body } = await patch(attribute.id, { type: 'NUMBER', unit: null, generatesVariants: true }).expect(200);
    expect(body).toMatchObject({ type: 'NUMBER', unit: null, generatesVariants: true });
    await expect(database.getRepository(ProductAttribute).update(attribute.id, { unit: 'cm' }))
      .rejects.toMatchObject({ driverError: { code: '23514', constraint: 'CHK_product_attributes_unit' } });
  });

  it('normaliza nombres y códigos y rechaza duplicados, incluso inactivos y concurrentes', async () => {
    const item = await create(' Attr   01 ', { name: '  Acabado  Especial ', isActive: false });
    expect(item).toMatchObject({ name: 'Acabado Especial', code: 'ATTR 01', isActive: false });
    await post({ name: 'Otros', code: 'attr 01', type: 'TEXT' }).expect(409);
    await post({ name: 'acabado especial', code: 'OTRO', type: 'TEXT' }).expect(409);
    const responses = await Promise.all([
      post({ name: ' Altura ', code: 'ALT-A', type: 'MEASURE', unit: 'cm' }),
      post({ name: 'altura', code: 'ALT-B', type: 'MEASURE', unit: 'cm' }),
    ]);
    expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
  });

  it('mantiene las referencias y bloquea cambios incompatibles de tipo o unidad cuando hay valores', async () => {
    const item = await create('REFS', { type: 'MEASURE', unit: 'cm' });
    const other = await create('REFS', { type: 'MEASURE', unit: 'cm' }, otherOwner);
    const fixture = `"crx013_values_${randomUUID().replaceAll('-', '')}"`;
    await database.query(`
      CREATE TABLE ${fixture} (
        "tenantId" uuid NOT NULL, "attributeId" uuid NOT NULL, "valueDefinition" text NOT NULL,
        FOREIGN KEY ("tenantId", "attributeId", "valueDefinition")
          REFERENCES "product_attributes" ("tenantId", "id", "valueDefinition") ON UPDATE RESTRICT ON DELETE RESTRICT
      )
    `);
    try {
      await expect(database.query(`INSERT INTO ${fixture} VALUES ($1, $2, $3)`, [item.tenantId, other.id, `MEASURE:${item.unitOfMeasureId}`]))
        .rejects.toMatchObject({ driverError: { code: '23503' } });
      await database.query(`INSERT INTO ${fixture} VALUES ($1, $2, $3)`, [item.tenantId, item.id, `MEASURE:${item.unitOfMeasureId}`]);
      await patch(item.id, { type: 'TEXT', unit: null }).expect(409);
      await patch(item.id, { unit: 'm' }).expect(409);
      await patch(item.id, { name: 'Ancho' }).expect(200);
      await status(item.id, false).expect(200);
      await expect(database.getRepository(ProductAttribute).delete(item.id))
        .rejects.toMatchObject({ driverError: { code: '23503' } });
      expect(await database.query(`SELECT "attributeId" FROM ${fixture}`)).toEqual([{ attributeId: item.id }]);
      expect(await database.getRepository(ProductAttribute).findOneByOrFail({ id: item.id }))
        .toMatchObject({ type: 'MEASURE', unit: null, unitOfMeasureId: item.unitOfMeasureId, isActive: false });
    } finally {
      await database.query(`DROP TABLE ${fixture}`);
    }
  });

  it('reutiliza los permisos de catálogos y aísla el acceso y la unicidad entre empresas', async () => {
    const local = await create('SCOPE');
    const foreign = await create('SCOPE', {}, otherOwner);
    const { body } = await get(member).expect(200);
    expect(body).toEqual(expect.arrayContaining([expect.objectContaining({ id: local.id })]));
    expect(body).not.toEqual(expect.arrayContaining([expect.objectContaining({ id: foreign.id })]));
    await patch(foreign.id, { name: 'Ajeno' }).expect(404);
    await status(foreign.id, false).expect(404);
    await patch(local.id, { tenantId: foreign.tenantId }).expect(400);
    await patch(local.id, { description: 'Admin' }, admin).expect(200);
    await post({ name: 'Miembro', code: 'MEM', type: 'TEXT' }, member).expect(403);
    await patch(local.id, { name: 'Miembro' }, member).expect(403);
    await status(local.id, false, member).expect(403);
    await get(viewer).expect(403);
    await request(app.getHttpServer()).get(route).expect(401);
  });

  it('audita altas, ediciones y estados en la misma transacción y evita eventos duplicados', async () => {
    const item = await create('AUDIT');
    await patch(item.id, { type: 'MEASURE', unit: 'm', generatesVariants: true }).expect(200);
    await status(item.id, false).expect(200);
    await status(item.id, false).expect(200);
    await status(item.id, true).expect(200);
    const logs = await database.getRepository(AuditLog).findBy({ entityId: item.id, tenantId: item.tenantId });
    expect(logs).toHaveLength(4);
    expect(logs.map((entry) => entry.action)).toEqual(expect.arrayContaining([
      'PRODUCT_ATTRIBUTE_CREATED', 'PRODUCT_ATTRIBUTE_UPDATED', 'PRODUCT_ATTRIBUTE_DEACTIVATED', 'PRODUCT_ATTRIBUTE_ACTIVATED',
    ]));
    expect(logs.every((entry) => entry.actorUserId === users[0].id)).toBe(true);
    const change = logs.find((entry) => entry.action === 'PRODUCT_ATTRIBUTE_UPDATED');
    expect(JSON.parse(change?.metadata ?? '{}')).toEqual({
      before: { type: 'TEXT', unit: null, unitOfMeasureId: null, generatesVariants: false },
      after: { type: 'MEASURE', unit: 'm', unitOfMeasureId: expect.any(String), generatesVariants: true },
    });
    const audit = jest.spyOn(app.get(AuditService), 'log').mockRejectedValueOnce(new Error('Fallo simulado'));
    try {
      await post({ name: 'Revertido', code: 'ROLLBACK', type: 'TEXT' }).expect(500);
      expect(await database.getRepository(ProductAttribute).existsBy({ tenantId: item.tenantId, code: 'ROLLBACK' })).toBe(false);
    } finally {
      audit.mockRestore();
    }
  });
});
