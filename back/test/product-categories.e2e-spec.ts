import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource, In } from 'typeorm';
import { AppModule } from '../src/app.module';
import { ProductCategory } from '../src/modules/catalogs/product-category.entity';
import { AuditLog } from '../src/modules/tenants/audit-log.entity';
import { AuditService } from '../src/modules/tenants/audit.service';
import { TenantMembership, TenantRole } from '../src/modules/tenants/tenant-membership.entity';
import { Tenant, TenantStatus } from '../src/modules/tenants/tenant.entity';
import { User } from '../src/modules/tenants/user.entity';

const route = '/api/tenants/active/catalogs/product-categories';

describe('Catálogo de categorías (PostgreSQL y API)', () => {
  let app: INestApplication<App>;
  let database: DataSource;
  let tenant: Tenant;
  let otherTenant: Tenant;
  let owner: User;
  let member: User;
  let admin: User;
  let viewer: User;
  let otherOwner: User;

  function bearer(user = owner, company = tenant) {
    const token = app.get(JwtService).sign({ sub: user.id, email: user.email, tenantId: company.id });
    return { Authorization: `Bearer ${token}` };
  }

  function post(name: string, code: string, extra = {}, headers = bearer()) {
    return request(app.getHttpServer()).post(route).set(headers).send({ name, code, ...extra });
  }

  async function create(name: string, code: string, extra = {}, headers = bearer()): Promise<ProductCategory> {
    const response = await post(name, code, extra, headers).expect(201);
    return response.body as ProductCategory;
  }

  function update(id: string, body: object, headers = bearer()) {
    return request(app.getHttpServer()).patch(`${route}/${id}`).set(headers).send(body);
  }

  function status(id: string, isActive: boolean, headers = bearer()) {
    return request(app.getHttpServer()).patch(`${route}/${id}/status`).set(headers).send({ isActive });
  }

  function list(headers = bearer()) {
    return request(app.getHttpServer()).get(route).set(headers);
  }

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication({ logger: false });
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    database = app.get(DataSource);
    const makeTenant = (name: string) => database.getRepository(Tenant).save({
      name, slug: `crx012-${randomUUID()}`, status: TenantStatus.ACTIVE,
    });
    const makeUser = async (company: Tenant, role: TenantRole) => {
      const user = await database.getRepository(User).save({
        email: `${randomUUID()}@crx012.test`, passwordHash: 'fixture', firstName: role,
      });
      await database.getRepository(TenantMembership).save({ tenantId: company.id, userId: user.id, role });
      return user;
    };
    tenant = await makeTenant('Pruebas CRX-012');
    otherTenant = await makeTenant('Aislamiento CRX-012');
    [owner, member, admin, viewer, otherOwner] = await Promise.all([
      makeUser(tenant, TenantRole.OWNER), makeUser(tenant, TenantRole.MEMBER), makeUser(tenant, TenantRole.ADMIN),
      makeUser(tenant, TenantRole.VIEWER), makeUser(otherTenant, TenantRole.OWNER),
    ]);
  });

  afterAll(async () => {
    if (!app) return;
    const tenantIds = [tenant, otherTenant].flatMap((company) => company ? [company.id] : []);
    const userIds = [owner, member, admin, viewer, otherOwner].flatMap((user) => user ? [user.id] : []);
    try {
      if (tenantIds.length) await database.getRepository(Tenant).delete({ id: In(tenantIds) });
      if (userIds.length) await database.getRepository(User).delete({ id: In(userIds) });
    } finally {
      await app.close();
    }
  });

  it('crea una principal y una subcategoría, normaliza y conserva los campos editables', async () => {
    const root = await create('   Textiles   de  prueba  ', ' teX  01 ');
    expect(root).toMatchObject({ name: 'Textiles de prueba', code: 'TEX 01', parentId: null, isActive: true });
    const child = await create('Franelas', 'fra01', { parentId: root.id });
    const edited = await update(child.id, { name: '  Camisetas ', description: '  Algodón  ', sortOrder: 12, icon: 'tag' }).expect(200);
    expect(edited.body).toMatchObject({ name: 'Camisetas', description: 'Algodón', sortOrder: 12, icon: 'tag', parentId: root.id });
    await update(child.id, { name: null }).expect(400);
    await update(child.id, { isActive: null }).expect(400);
    await post('   ', 'VAC').expect(400);
    await post('Orden no entero', 'ORD', { sortOrder: 1.5 }).expect(400);
    expect((await list().expect(200)).body).toEqual(expect.arrayContaining([expect.objectContaining({ id: child.id })]));
  });

  it('protege la unicidad por ámbito, incluso para registros inactivos y peticiones concurrentes', async () => {
    const left = await create('Ámbito  Uno', 'amb-01');
    const right = await create('Ámbito Dos', 'amb-02');
    const inactive = await create('Nombre  Compartido', '  InA c ', { parentId: left.id, isActive: false });

    await post('Otro nombre', 'ina  C', { parentId: right.id }).expect(409);
    await post(' nombre compartido ', 'AMB-03', { parentId: left.id }).expect(409);
    await post(' ÁMBITO   UNO ', 'AMB-04').expect(409);
    const allowed = await create('nombre compartido', 'AMB-05', { parentId: right.id });
    await update(allowed.id, { parentId: left.id }).expect(409);
    expect(inactive.isActive).toBe(false);

    const results = await Promise.all([post('Carrera  nombre', 'RACE-N1'), post(' carrera nombre ', 'RACE-N2')]);
    expect(results.map((result) => result.status).sort()).toEqual([201, 409]);
    const codes = await Promise.all([post('Carrera código uno', 'race  c'), post('Carrera código dos', 'RACE C')]);
    expect(codes.map((result) => result.status).sort()).toEqual([201, 409]);
  });

  it('bloquea un tercer nivel, ciclos y conversiones inválidas, y permite los movimientos válidos', async () => {
    const first = await create('Principal inicial', 'MOV-1');
    const second = await create('Principal destino', 'MOV-2');
    const child = await create('Movible', 'MOV-3', { parentId: first.id });

    await post('Tercer nivel', 'MOV-4', { parentId: child.id }).expect(409);
    await update(child.id, { parentId: child.id }).expect(409);
    await update(first.id, { parentId: child.id }).expect(409);
    await update(first.id, { parentId: second.id }).expect(409);
    expect((await update(child.id, { parentId: second.id }).expect(200)).body.parentId).toBe(second.id);
    expect((await update(child.id, { parentId: null }).expect(200)).body.parentId).toBeNull();
    expect((await update(first.id, { parentId: second.id }).expect(200)).body.parentId).toBe(second.id);
  });

  it('conserva las relaciones al desactivar y bloquea estados incompatibles con los hijos o el padre', async () => {
    const root = await create('Estados', 'EST-1');
    const child = await create('Dependiente', 'EST-2', { parentId: root.id });
    await status(root.id, false).expect(409).expect(({ body }) =>
      expect(body.message).toBe('Desactiva primero las subcategorías activas.'));
    await status(child.id, false).expect(200);
    await status(root.id, false).expect(200);
    await status(child.id, true).expect(409);
    await post('Nuevo inactivo', 'EST-3', { parentId: root.id, isActive: false }).expect(409);
    const movable = await create('Inactivo independiente', 'EST-4', { isActive: false });
    await update(movable.id, { parentId: root.id }).expect(409);
    expect((await update(child.id, { description: 'Registro histórico' }).expect(200)).body)
      .toMatchObject({ parentId: root.id, isActive: false });
    await status(root.id, true).expect(200);
    await status(child.id, true).expect(200);
  });

  it('serializa la desactivación de un padre y la creación simultánea de un hijo', async () => {
    const root = await create('Padre concurrente', 'LOCK-1');
    const responses = await Promise.all([status(root.id, false), post('Hijo concurrente', 'LOCK-2', { parentId: root.id })]);
    expect(responses.filter((response) => response.status === 409)).toHaveLength(1);
    expect(responses.filter((response) => response.status < 300)).toHaveLength(1);
  });

  it('aísla consultas, ediciones, códigos y padres por empresa y verifica también la clave foránea', async () => {
    const external = await create('Ajena', 'TEN-1', {}, bearer(otherOwner, otherTenant));
    const local = await create('Local', 'TEN-1');
    expect((await list().expect(200)).body).not.toEqual(expect.arrayContaining([expect.objectContaining({ id: external.id })]));
    await list(bearer(owner, otherTenant)).expect(403);
    await update(external.id, { name: 'Bloqueada' }).expect(404);
    await status(external.id, false).expect(404);
    await post('Padre ajeno', 'TEN-2', { parentId: external.id }).expect(404);
    await update(local.id, { parentId: external.id }).expect(404);
    await post('Inyección de empresa', 'TEN-3', { tenantId: otherTenant.id }).expect(400);
    await expect(database.getRepository(ProductCategory).update(local.id, { parentId: external.id }))
      .rejects.toMatchObject({ driverError: { code: '23503', constraint: 'FK_product_categories_parent' } });
  });

  it('permite consultar a MEMBER, administrar a ADMIN y aplica el acceso explícito a VIEWER', async () => {
    const adminHeaders = bearer(admin);
    const editable = await create('Administración', 'ROL-1', {}, adminHeaders);
    await update(editable.id, { description: 'Admin' }, adminHeaders).expect(200);
    await list(bearer(member)).expect(200);
    await post('Alta bloqueada', 'ROL-2', {}, bearer(member)).expect(403);
    await update(editable.id, { description: 'Bloqueada' }, bearer(member)).expect(403);
    await status(editable.id, false, bearer(member)).expect(403);
    await list(bearer(viewer)).expect(403);
    await request(app.getHttpServer()).get(route).expect(401);
  });

  it('registra creación, edición, movimiento y cambios de estado, y revierte si falla la auditoría', async () => {
    const root = await create('Auditoría raíz', 'AUD-1');
    const item = await create('Auditoría cambios', 'AUD-2');
    await update(item.id, { description: 'Cambio', parentId: root.id }).expect(200);
    await status(item.id, false).expect(200);
    await status(item.id, true).expect(200);
    await status(item.id, true).expect(200);

    const logs = await database.getRepository(AuditLog).findBy({ entityId: item.id });
    expect(logs).toHaveLength(5);
    expect(logs.map((log) => log.action)).toEqual(expect.arrayContaining([
      'PRODUCT_CATEGORY_CREATED', 'PRODUCT_CATEGORY_UPDATED', 'PRODUCT_CATEGORY_PARENT_CHANGED',
      'PRODUCT_CATEGORY_ACTIVATED', 'PRODUCT_CATEGORY_DEACTIVATED',
    ]));
    expect(logs.every((log) => log.tenantId === tenant.id && log.actorUserId === owner.id)).toBe(true);
    expect(logs.find((log) => log.action === 'PRODUCT_CATEGORY_PARENT_CHANGED')?.metadata)
      .toBe(JSON.stringify({ from: null, to: root.id }));

    const spy = jest.spyOn(app.get(AuditService), 'log').mockRejectedValueOnce(new Error('Fallo simulado de auditoría'));
    try {
      await post('Alta revertida', 'AUD-3').expect(500);
      expect(await database.getRepository(ProductCategory).existsBy({ tenantId: tenant.id, code: 'AUD-3' })).toBe(false);
    } finally {
      spy.mockRestore();
    }
  });
});
