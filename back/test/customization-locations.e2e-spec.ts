import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request, { Response } from 'supertest';
import { App } from 'supertest/types';
import { DataSource, In } from 'typeorm';
import { AppModule } from '../src/app.module';
import {
  CustomizationLocationPageDto,
  CustomizationLocationResponseDto,
} from '../src/modules/catalogs/customization-location.dto';
import { CustomizationLocation } from '../src/modules/catalogs/customization-location.entity';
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

const route = '/api/tenants/active/catalogs/customization-locations';

describe('Ubicaciones de personalización (PostgreSQL y API)', () => {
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
        name: 'Prueba CRX-019',
        slug: randomUUID(),
        status: TenantStatus.ACTIVE,
      });
      return tenant.id;
    };
    const makeUser = async (activeTenant: string, role: TenantRole) => {
      const user = await db.getRepository(User).save({
        email: `${randomUUID()}@crx019.test`,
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

  it('crea, normaliza, consulta por UUID y edita sin cambiar identidad', async () => {
    const created = responseBody<CustomizationLocationResponseDto>(
      await post({
        name: '  PECHO\t  izquierdo  ',
        code: ' pecho\n izq  ',
        description: '  Área superior de la prenda  ',
      }).expect(201),
    );
    expect(created).toMatchObject({
      tenantId,
      name: 'PECHO izquierdo',
      code: 'PECHO IZQ',
      description: 'Área superior de la prenda',
      isActive: true,
    });
    expect(typeof created.id).toBe('string');
    expect(typeof created.createdAt).toBe('string');
    expect(typeof created.updatedAt).toBe('string');
    const path = `${route}/${created.id}`;
    await read(path, member).expect(200, created);
    await patch(
      path,
      { name: '  PECHO  Izquierdo XL ', description: null },
      admin,
    )
      .expect(200)
      .expect((response) =>
        expect(responseBody(response)).toMatchObject({
          id: created.id,
          name: 'PECHO Izquierdo XL',
          code: 'PECHO IZQ',
          description: null,
          createdAt: created.createdAt,
        }),
      );
  });

  it('valida tipos, estados, límites, campos obligatorios y parámetros de página', async () => {
    const valid = { name: 'Válida', code: 'VAL' };
    for (const body of [
      {},
      { name: 'Sin código' },
      { code: 'SIN-NOMBRE' },
      { ...valid, name: ' \t ' },
      { ...valid, code: null },
      { ...valid, name: 'a'.repeat(101) },
      { ...valid, code: 'a'.repeat(31) },
      { ...valid, description: 'a'.repeat(256) },
      { ...valid, description: 7 },
      { ...valid, isActive: 'true' },
      { ...valid, isActive: null },
      { ...valid, tenantId },
    ])
      await post(body).expect(400);

    const created = responseBody<CustomizationLocationResponseDto>(
      await post({ ...valid, isActive: false }).expect(201),
    );
    expect(created).toMatchObject({ isActive: false, description: null });
    const boundary = {
      name: 'Á'.repeat(100),
      code: 'B'.repeat(30),
      description: 'C'.repeat(255),
    };
    await post(boundary)
      .expect(201)
      .expect((response) =>
        expect(responseBody(response)).toMatchObject(boundary),
      );
    await patch(`${route}/${created.id}`, { name: null }).expect(400);
    await patch(`${route}/${created.id}/status`, { isActive: 1 }).expect(400);
    await read(`${route}/no-es-uuid`).expect(400);
    for (const query of [
      'page=0',
      'pageSize=11',
      'pageSize=101',
      'status=otro',
      `tenantId=${foreignTenantId}`,
      `search=${'x'.repeat(101)}`,
    ]) {
      await read(`${route}?${query}`).expect(400);
    }
  });

  it('protege unicidad de nombre y código incluso para inactivos y altas concurrentes', async () => {
    const created = responseBody<CustomizationLocationResponseDto>(
      await post({
        name: 'Manga derecha',
        code: 'MANGA DER',
        isActive: false,
      }).expect(201),
    );
    await post({ name: '  MANGA   derecha  ', code: 'OTRO' })
      .expect(409)
      .expect((response) =>
        expect(responseBody<{ message: string }>(response).message).toMatch(
          /nombre/,
        ),
      );
    await post({ name: 'Otro', code: ' manga\tder ' })
      .expect(409)
      .expect((response) =>
        expect(responseBody<{ message: string }>(response).message).toMatch(
          /código/,
        ),
      );
    const second = responseBody<CustomizationLocationResponseDto>(
      await post({ name: 'Manga izquierda', code: 'MANGA IZQ' }).expect(201),
    );
    await patch(`${route}/${second.id}`, { code: created.code }).expect(409);
    await patch(`${route}/${second.id}`, { name: created.name }).expect(409);

    const outcomes = await Promise.all([
      post({ name: 'Frente completo', code: 'FRENTE' }),
      post({ name: 'FRENTE COMPLETO', code: 'FRENTE2' }),
    ]);
    expect(outcomes.map(({ status }) => status).sort()).toEqual([201, 409]);
    const locations = db.getRepository(CustomizationLocation);
    await expect(
      locations.insert({ tenantId, name: 'MANGA DERECHA', code: 'DIRECTO' }),
    ).rejects.toMatchObject({
      driverError: { constraint: 'UQ_customization_locations_tenant_name' },
    });
    await expect(
      locations.insert({
        tenantId,
        name: 'Duplicado por código',
        code: 'MANGA DER',
      }),
    ).rejects.toMatchObject({
      driverError: { constraint: 'UQ_customization_locations_tenant_code' },
    });
    await expect(
      locations.insert({
        tenantId,
        name: 'Nombre directo',
        code: ' no  canonico ',
      }),
    ).rejects.toMatchObject({
      driverError: { constraint: 'CHK_customization_locations_code' },
    });
  });

  it('combina búsqueda y estado antes de paginar y devuelve los indicadores del tenant completo', async () => {
    await db.getRepository(CustomizationLocation).insert(
      Array.from({ length: 24 }, (_, index) => {
        const number = String(24 - index).padStart(2, '0');
        return {
          tenantId,
          name: `Lateral ${number}`,
          code: `LAT-${number}`,
          isActive: index % 2 === 0,
        };
      }),
    );
    const unfiltered = responseBody<CustomizationLocationPageDto>(
      await read().expect(200),
    );
    expect(unfiltered).toMatchObject({
      page: 1,
      pageSize: 10,
      total: unfiltered.stats.total,
    });
    expect(unfiltered.items).toHaveLength(10);
    expect(unfiltered.stats.total).toBe(
      unfiltered.stats.active + unfiltered.stats.inactive,
    );

    const filtered = responseBody<CustomizationLocationPageDto>(
      await read(`${route}?search=%20lAtErAl%20&status=active&page=2`).expect(
        200,
      ),
    );
    expect(filtered).toMatchObject({
      page: 2,
      pageSize: 10,
      totalPages: 2,
      total: 12,
      stats: unfiltered.stats,
    });
    expect(filtered.items.map(({ code }) => code)).toEqual([
      'LAT-22',
      'LAT-24',
    ]);
    await read(`${route}?search=lat-03&status=inactive&page=9&pageSize=20`)
      .expect(200)
      .expect((response) =>
        expect(responseBody(response)).toMatchObject({
          page: 1,
          pageSize: 20,
          total: 1,
          totalPages: 1,
          items: [{ code: 'LAT-03' }],
          stats: unfiltered.stats,
        }),
      );
    await read(`${route}?search=%25`)
      .expect(200)
      .expect((response) =>
        expect(responseBody(response)).toMatchObject({
          items: [],
          total: 0,
          page: 1,
          totalPages: 1,
          stats: unfiltered.stats,
        }),
      );
  });

  it('acota listado, indicadores, detalle y mutaciones por tenant y permiso vigente', async () => {
    const definition = { name: 'Espalda completa', code: 'ESP' };
    const created = responseBody<CustomizationLocationResponseDto>(
      await post(definition).expect(201),
    );
    await post(definition, foreign).expect(201);
    const path = `${route}/${created.id}`;
    await request(app.getHttpServer()).get(route).expect(401);
    await read(route, member).expect(200);
    await read(route, viewer).expect(403);
    await post({ name: 'Prueba rol', code: 'ROL' }, member).expect(403);
    await patch(path, { name: 'Cambio' }, member).expect(403);
    await patch(`${path}/status`, { isActive: false }, member).expect(403);
    await read(path, foreign).expect(404);
    await patch(path, { name: 'Cambio' }, foreign).expect(404);
    await patch(`${path}/status`, { isActive: false }, foreign).expect(404);
    await read(route, foreign)
      .expect(200)
      .expect((response) =>
        expect(responseBody(response)).toMatchObject({
          total: 1,
          items: [{ tenantId: foreignTenantId }],
          stats: { total: 1, active: 1, inactive: 0 },
        }),
      );
    await db
      .getRepository(TenantMembership)
      .update({ tenantId, role: TenantRole.VIEWER }, { isActive: false });
    await read(route, viewer).expect(403);
  });

  it('conserva UUID e historial, audita los cambios de datos y estado y omite eventos repetidos', async () => {
    const created = responseBody<CustomizationLocationResponseDto>(
      await post({ name: 'Frontal', code: 'FRO' }).expect(201),
    );
    const path = `${route}/${created.id}`;
    await patch(path, {
      description: 'Centro de la cara frontal',
      isActive: false,
    }).expect(200);
    await patch(`${path}/status`, { isActive: false }).expect(200);
    await read(path, member)
      .expect(200)
      .expect((response) =>
        expect(responseBody(response)).toMatchObject({
          id: created.id,
          isActive: false,
        }),
      );
    await patch(`${path}/status`, { isActive: true })
      .expect(200)
      .expect((response) =>
        expect(
          responseBody<CustomizationLocationResponseDto>(response).id,
        ).toBe(created.id),
      );
    const logs = await db.getRepository(AuditLog).findBy({
      tenantId,
      entityId: created.id,
      entityType: 'CustomizationLocation',
    });
    expect(logs).toHaveLength(4);
    expect(logs.every((log) => log.actorUserId === users[0])).toBe(true);
    const events = Object.fromEntries(
      logs.map((log) => [log.action, JSON.parse(log.metadata!) as unknown]),
    );
    expect(events).toEqual({
      CUSTOMIZATION_LOCATION_CREATED: {
        name: 'Frontal',
        code: 'FRO',
        description: null,
        isActive: true,
      },
      CUSTOMIZATION_LOCATION_UPDATED: {
        before: { description: null },
        after: { description: 'Centro de la cara frontal' },
      },
      CUSTOMIZATION_LOCATION_DEACTIVATED: { before: true, after: false },
      CUSTOMIZATION_LOCATION_ACTIVATED: { before: false, after: true },
    });
  });

  it('revierte la mutación cuando falla la auditoría de la transacción', async () => {
    const created = responseBody<CustomizationLocationResponseDto>(
      await post({ name: 'Envolvente', code: 'ENV' }).expect(201),
    );
    const path = `${route}/${created.id}`;
    const audit = jest
      .spyOn(app.get(AuditService), 'log')
      .mockRejectedValueOnce(new Error('Fallo de auditoría de prueba'));
    try {
      await patch(path, {
        description: 'Cambio que se revierte',
        isActive: false,
      }).expect(500);
      await read(path).expect(200, created);
    } finally {
      audit.mockRestore();
    }
  });
});
