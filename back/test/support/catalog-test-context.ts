import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request, { Response } from 'supertest';
import { App } from 'supertest/types';
import { DataSource, In } from 'typeorm';
import { AppModule } from '../../src/app.module';
import {
  TenantMembership,
  TenantRole,
} from '../../src/modules/tenants/tenant-membership.entity';
import { Tenant, TenantStatus } from '../../src/modules/tenants/tenant.entity';
import { User } from '../../src/modules/tenants/user.entity';

export function bodyOf<T>(response: Response): T {
  return response.body as T;
}

export async function openCatalogTestContext(catalog: string) {
  const app: INestApplication<App> = (
    await Test.createTestingModule({ imports: [AppModule] }).compile()
  ).createNestApplication({ logger: false });
  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  );
  await app.init();
  const db = app.get(DataSource);
  const tenants: string[] = [];
  const users: string[] = [];
  const close = async () => {
    try {
      if (tenants.length)
        await db.getRepository(Tenant).delete({ id: In(tenants) });
      if (users.length) await db.getRepository(User).delete({ id: In(users) });
    } finally {
      await app.close();
    }
  };
  const createTenant = async () => {
    const tenant = await db.getRepository(Tenant).save({
      name: `Prueba ${catalog}`,
      slug: randomUUID(),
      status: TenantStatus.ACTIVE,
    });
    tenants.push(tenant.id);
    return tenant.id;
  };
  const createUser = async (tenantId: string, role: TenantRole) => {
    const user = await db.getRepository(User).save({
      email: `${randomUUID()}@${catalog}.test`,
      passwordHash: 'fixture',
      firstName: role,
    });
    users.push(user.id);
    await db
      .getRepository(TenantMembership)
      .save({ tenantId, userId: user.id, role });
    const token = app
      .get(JwtService)
      .sign({ sub: user.id, email: user.email, tenantId });
    return { token, id: user.id };
  };
  try {
    const tenantId = await createTenant();
    const foreignTenantId = await createTenant();
    const owner = await createUser(tenantId, TenantRole.OWNER);
    const admin = await createUser(tenantId, TenantRole.ADMIN);
    const member = await createUser(tenantId, TenantRole.MEMBER);
    const viewer = await createUser(tenantId, TenantRole.VIEWER);
    const foreign = await createUser(foreignTenantId, TenantRole.OWNER);
    const client = request(app.getHttpServer());
    const route = `/api/tenants/active/catalogs/${catalog}`;
    return {
      app,
      db,
      client,
      route,
      tenantId,
      foreignTenantId,
      owner,
      admin,
      member,
      viewer,
      foreign,
      close,
      list: (query = '', token = owner.token) =>
        client.get(route + query).auth(token, { type: 'bearer' }),
      find: (id: string, token = owner.token) =>
        client.get(`${route}/${id}`).auth(token, { type: 'bearer' }),
      post: (body: object, token = owner.token) =>
        client.post(route).auth(token, { type: 'bearer' }).send(body),
      patch: (id: string, body: object, token = owner.token) =>
        client
          .patch(`${route}/${id}`)
          .auth(token, { type: 'bearer' })
          .send(body),
    };
  } catch (error) {
    await close();
    throw error;
  }
}
