import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request, { Response } from 'supertest';
import { App } from 'supertest/types';
import { DataSource, In } from 'typeorm';
import { AppModule } from '../src/app.module';
import {
  DeliveryMethodPageDto,
  DeliveryMethodResponseDto,
} from '../src/modules/catalogs/delivery-method.dto';
import { DeliveryMethod } from '../src/modules/catalogs/delivery-method.entity';
import { AuditLog } from '../src/modules/tenants/audit-log.entity';
import { AuditService } from '../src/modules/tenants/audit.service';
import {
  TenantMembership,
  TenantRole,
} from '../src/modules/tenants/tenant-membership.entity';
import { Tenant, TenantStatus } from '../src/modules/tenants/tenant.entity';
import { User } from '../src/modules/tenants/user.entity';

function responseBody<T = unknown>(response: Response): T {
  return response.body as T;
}

const requirements = {
  requiresAddress: true,
  requiresDate: false,
  allowsAdditionalCost: true,
  requiresTracking: false,
};
const route = '/api/tenants/active/catalogs/delivery-methods';

describe('Modalidades de entrega (PostgreSQL y API)', () => {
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

  const read = (path = route, token = owner) =>
    request(app.getHttpServer()).get(path).auth(token, { type: 'bearer' });
  const post = (body: object, token = owner) =>
    request(app.getHttpServer())
      .post(route)
      .auth(token, { type: 'bearer' })
      .send(body);
  const patch = (path: string, body: object, token = owner) =>
    request(app.getHttpServer())
      .patch(path)
      .auth(token, { type: 'bearer' })
      .send(body);

  beforeAll(async () => {
    app = (
      await Test.createTestingModule({ imports: [AppModule] }).compile()
    ).createNestApplication({ logger: false });
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    db = app.get(DataSource);
    const makeTenant = async () => {
      const tenant = await db.getRepository(Tenant).save({
        name: 'Prueba CRX-023',
        slug: randomUUID(),
        status: TenantStatus.ACTIVE,
      });
      return tenant.id;
    };
    const makeUser = async (activeTenant: string, role: TenantRole) => {
      const user = await db.getRepository(User).save({
        email: `${randomUUID()}@crx023.test`,
        passwordHash: 'fixture',
        firstName: role,
      });
      users.push(user.id);
      await db
        .getRepository(TenantMembership)
        .save({ tenantId: activeTenant, userId: user.id, role });
      return app
        .get(JwtService)
        .sign({ sub: user.id, email: user.email, tenantId: activeTenant });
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
      if (db)
        await db
          .getRepository(Tenant)
          .delete({ id: In([tenantId, foreignTenantId].filter(Boolean)) });
      if (users.length) await db.getRepository(User).delete({ id: In(users) });
    } finally {
      await app.close();
    }
  });

  it('normaliza el alta y conserva los booleanos al consultar y actualizar parcialmente', async () => {
    const created = responseBody<DeliveryMethodResponseDto>(
      await post({
        ...requirements,
        code: ' envio\t local ',
        name: ' Entrega   local ',
        description: '  Entrega a domicilio  ',
      }).expect(201),
    );
    expect(created).toMatchObject({
      ...requirements,
      tenantId,
      code: 'ENVIO LOCAL',
      name: 'Entrega local',
      description: 'Entrega a domicilio',
      isActive: true,
    });
    const path = `${route}/${created.id}`;
    await read(path, member).expect(200, created);
    const updated = responseBody<DeliveryMethodResponseDto>(
      await patch(
        path,
        {
          name: 'Entrega local extendida',
          description: null,
          requiresAddress: false,
          requiresDate: true,
          requiresTracking: true,
        },
        admin,
      ).expect(200),
    );
    expect(updated).toMatchObject({
      id: created.id,
      createdAt: created.createdAt,
      name: 'Entrega local extendida',
      description: null,
      requiresAddress: false,
      requiresDate: true,
      allowsAdditionalCost: true,
      requiresTracking: true,
    });
    await read(path).expect(200, updated);
  });

  it('valida campos, límites, booleanos y parámetros de listado', async () => {
    const valid = { ...requirements, code: 'RET', name: 'Retiro' };
    for (const invalid of [
      { name: undefined },
      { code: undefined },
      { name: ' \t ' },
      { code: null },
      { name: 'a'.repeat(101) },
      { code: 'a'.repeat(31) },
      { description: 'a'.repeat(256) },
      { description: 4 },
      { requiresAddress: undefined },
      { requiresDate: undefined },
      { allowsAdditionalCost: undefined },
      { requiresTracking: undefined },
      { requiresAddress: 'true' },
      { requiresDate: 1 },
      { allowsAdditionalCost: null },
      { requiresTracking: '' },
      { isActive: null },
      { tenantId },
      { additionalCost: 20 },
    ]) {
      await post({ ...valid, ...invalid }).expect(400);
    }
    const created = responseBody<DeliveryMethodResponseDto>(
      await post({
        ...valid,
        name: 'Á'.repeat(100),
        code: 'A'.repeat(30),
        description: 'B'.repeat(255),
        requiresAddress: false,
        allowsAdditionalCost: false,
        isActive: false,
      }).expect(201),
    );
    expect(created).toMatchObject({
      requiresAddress: false,
      requiresDate: false,
      allowsAdditionalCost: false,
      requiresTracking: false,
      isActive: false,
    });
    const path = `${route}/${created.id}`;
    await patch(path, { requiresTracking: null }).expect(400);
    await patch(`${path}/status`, { isActive: 'false' }).expect(400);
    await read(`${route}/no-es-uuid`).expect(400);
    for (const query of [
      'page=0',
      'pageSize=11',
      'status=otro',
      `tenantId=${foreignTenantId}`,
    ]) {
      await read(`${route}?${query}`).expect(400);
    }
  });

  it('impone unicidad normalizada por empresa incluso para inactivas y altas concurrentes', async () => {
    const definition = {
      ...requirements,
      name: 'Punto de encuentro',
      code: 'PTO ENC',
      isActive: false,
    };
    await post(definition).expect(201);
    await post(definition, foreign).expect(201);
    await post({ ...definition, name: ' PUNTO   de ENCUENTRO ', code: 'OTRO' })
      .expect(409)
      .expect(({ body }: Response) =>
        expect(body).toHaveProperty(
          'message',
          'Ya existe una modalidad con ese nombre en esta empresa.',
        ),
      );
    await post({ ...definition, name: 'Otra', code: ' pto\t enc ' })
      .expect(409)
      .expect(({ body }: Response) =>
        expect(body).toHaveProperty(
          'message',
          'Ya existe una modalidad con ese código en esta empresa.',
        ),
      );
    const outcomes = await Promise.all([
      post({ ...definition, name: 'Encomienda', code: 'ENC' }),
      post({ ...definition, name: 'ENCOMIENDA', code: 'ENC-2' }),
    ]);
    expect(outcomes.map(({ status }) => status).sort()).toEqual([201, 409]);
  });

  it('filtra y pagina en PostgreSQL conservando los indicadores de la empresa completa', async () => {
    await db.getRepository(DeliveryMethod).insert(
      Array.from({ length: 24 }, (_, index) => {
        const number = String(24 - index).padStart(2, '0');
        return {
          tenantId,
          name: `Evento ${number}`,
          code: `EVT-${number}`,
          isActive: index % 2 === 0,
        };
      }),
    );
    const all = responseBody<DeliveryMethodPageDto>(await read().expect(200));
    expect(all.items).toHaveLength(10);
    expect(all.total).toBe(all.stats.total);
    expect(all.stats.total).toBe(all.stats.active + all.stats.inactive);
    const second = responseBody<DeliveryMethodPageDto>(
      await read(`${route}?search=%20eVeNtO%20&status=active&page=2`).expect(
        200,
      ),
    );
    expect(second).toMatchObject({
      page: 2,
      pageSize: 10,
      totalPages: 2,
      total: 12,
      stats: all.stats,
    });
    expect(second.items.map(({ code }) => code)).toEqual(['EVT-22', 'EVT-24']);
    const byCode = responseBody<DeliveryMethodPageDto>(
      await read(
        `${route}?search=evt-03&status=inactive&page=9&pageSize=20`,
      ).expect(200),
    );
    expect(byCode).toMatchObject({
      page: 1,
      total: 1,
      items: [{ code: 'EVT-03' }],
      stats: all.stats,
    });
  });

  it('exige permisos y aísla listado, indicadores, detalle y mutaciones por empresa', async () => {
    const created = responseBody<DeliveryMethodResponseDto>(
      await post({
        ...requirements,
        name: 'Entrega en tienda',
        code: 'TDA',
      }).expect(201),
    );
    const path = `${route}/${created.id}`;
    await request(app.getHttpServer()).get(route).expect(401);
    await read(route, member).expect(200);
    await read(route, viewer).expect(403);
    await post(
      { ...requirements, name: 'Prueba rol', code: 'ROL' },
      member,
    ).expect(403);
    await patch(path, { requiresAddress: false }, member).expect(403);
    await patch(`${path}/status`, { isActive: false }, member).expect(403);
    await read(path, foreign).expect(404);
    await patch(path, { requiresAddress: false }, foreign).expect(404);
    await patch(`${path}/status`, { isActive: false }, foreign).expect(404);
    const other = responseBody<DeliveryMethodPageDto>(
      await read(route, foreign).expect(200),
    );
    expect(other).toMatchObject({
      total: 1,
      items: [{ tenantId: foreignTenantId }],
      stats: { total: 1, active: 0, inactive: 1 },
    });
  });

  it('audita requisitos y estado, conserva el UUID y revierte la escritura si falla su auditoría', async () => {
    const definition = {
      ...requirements,
      code: 'CTR',
      name: 'Entrega central',
    };
    const created = responseBody<DeliveryMethodResponseDto>(
      await post(definition).expect(201),
    );
    const path = `${route}/${created.id}`;
    const audit = jest
      .spyOn(app.get(AuditService), 'log')
      .mockRejectedValueOnce(new Error('Fallo de prueba'));
    try {
      await patch(path, { requiresAddress: false, isActive: false }).expect(
        500,
      );
      await read(path).expect(200, created);
    } finally {
      audit.mockRestore();
    }
    await patch(path, { requiresAddress: false, isActive: false }).expect(200);
    await patch(`${path}/status`, { isActive: false }).expect(200);
    const inactive = responseBody<DeliveryMethodResponseDto>(
      await read(path, member).expect(200),
    );
    expect(inactive).toMatchObject({
      id: created.id,
      requiresAddress: false,
      isActive: false,
    });
    await patch(`${path}/status`, { isActive: true }).expect(200);
    await request(app.getHttpServer())
      .delete(path)
      .auth(owner, { type: 'bearer' })
      .expect(404);

    const logs = await db
      .getRepository(AuditLog)
      .findBy({ tenantId, entityId: created.id, entityType: 'DeliveryMethod' });
    expect(logs).toHaveLength(4);
    expect(logs.every((log) => log.actorUserId === users[0])).toBe(true);
    expect(
      Object.fromEntries(
        logs.map((log) => [log.action, JSON.parse(log.metadata!) as unknown]),
      ),
    ).toEqual({
      DELIVERY_METHOD_CREATED: {
        ...definition,
        description: null,
        isActive: true,
      },
      DELIVERY_METHOD_UPDATED: {
        before: { requiresAddress: true },
        after: { requiresAddress: false },
      },
      DELIVERY_METHOD_DEACTIVATED: { before: true, after: false },
      DELIVERY_METHOD_ACTIVATED: { before: false, after: true },
    });
  });

  it('la clave compuesta permite conservar referencias y rechazar vínculos de otra empresa', async () => {
    const { id } = responseBody<DeliveryMethodResponseDto>(
      await post({
        ...requirements,
        code: 'HIST',
        name: 'Entrega histórica',
      }).expect(201),
    );
    const rollback = new Error('Revertir tabla de referencias de prueba');
    await expect(
      db.transaction(async (manager) => {
        await manager.query(`
        CREATE TABLE delivery_method_test_reference (
          "tenantId" uuid NOT NULL,
          "deliveryMethodId" uuid NOT NULL,
          FOREIGN KEY ("tenantId", "deliveryMethodId") REFERENCES delivery_methods ("tenantId", id)
        )
      `);
        const attach = (companyId: string) =>
          manager.query(
            'INSERT INTO delivery_method_test_reference VALUES ($1, $2)',
            [companyId, id],
          );
        await attach(tenantId);
        await expect(
          manager.transaction(() => attach(foreignTenantId)),
        ).rejects.toMatchObject({ driverError: { code: '23503' } });
        await manager.update(
          DeliveryMethod,
          { tenantId, id },
          { isActive: false },
        );
        await expect(
          manager.transaction(() =>
            manager.delete(DeliveryMethod, { tenantId, id }),
          ),
        ).rejects.toMatchObject({ driverError: { code: '23503' } });
        const reference: { deliveryMethodId: string }[] = await manager.query(
          'SELECT "deliveryMethodId" FROM delivery_method_test_reference WHERE "tenantId" = $1',
          [tenantId],
        );
        expect(reference).toEqual([{ deliveryMethodId: id }]);
        throw rollback;
      }),
    ).rejects.toBe(rollback);
  });
});
