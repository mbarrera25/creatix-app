import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request, { Response } from 'supertest';
import { App } from 'supertest/types';
import { DataSource, In } from 'typeorm';
import { AppModule } from '../src/app.module';
import { seedCurrencies } from '../src/database/seed-currencies';
import { TenantCurrencyPageDto } from '../src/modules/catalogs/currency.dto';
import {
  CURRENCY_FINANCIAL_CHECKS,
  CurrencyFinancialCheck,
} from '../src/modules/catalogs/currency-financial-restrictions';
import { Currency } from '../src/modules/catalogs/currency.entity';
import { TenantCurrency } from '../src/modules/catalogs/tenant-currency.entity';
import { AuditLog } from '../src/modules/tenants/audit-log.entity';
import { AuditService } from '../src/modules/tenants/audit.service';
import {
  TenantMembership,
  TenantRole,
} from '../src/modules/tenants/tenant-membership.entity';
import { Tenant, TenantStatus } from '../src/modules/tenants/tenant.entity';
import { User } from '../src/modules/tenants/user.entity';

const route = '/api/tenants/active/catalogs/currencies';
const page = (response: Response) => response.body as TenantCurrencyPageDto;

describe('Monedas (PostgreSQL y API)', () => {
  let app: INestApplication<App>;
  let db: DataSource;
  let ids: Record<string, string>;
  let tenantId: string;
  let ownerId: string;
  let owner: string;
  let member: string;
  let viewer: string;
  const tenants: string[] = [];
  const users: string[] = [];
  const temporaryCurrencies: string[] = [];
  const checks: CurrencyFinancialCheck[] = [];

  const read = (suffix = '', token = owner) =>
    request(app.getHttpServer())
      .get(route + suffix)
      .auth(token, { type: 'bearer' });
  const change = (suffix: string, body: object, token = owner) =>
    request(app.getHttpServer())
      .patch(route + suffix)
      .auth(token, { type: 'bearer' })
      .send(body);
  const status = (code: string, enabled: boolean, token = owner) =>
    change(`/${ids[code]}/status`, { enabled }, token);
  const settings = (base?: string, preferred?: string, token = owner) =>
    change(
      '/settings',
      { baseCurrencyId: base, defaultCurrencyId: preferred },
      token,
    );

  async function makeTenant() {
    const entity = await db.manager.save(Tenant, {
      name: 'Prueba CRX-020',
      slug: randomUUID(),
      status: TenantStatus.ACTIVE,
    });
    tenants.push(entity.id);
    return entity.id;
  }

  async function makeUser(activeTenant: string, role: TenantRole) {
    const user = await db.manager.save(User, {
      email: `${randomUUID()}@crx020.test`,
      passwordHash: 'fixture',
      firstName: role,
    });
    users.push(user.id);
    await db.manager.save(TenantMembership, {
      tenantId: activeTenant,
      userId: user.id,
      role,
    });
    const token = app
      .get(JwtService)
      .sign({ sub: user.id, email: user.email, tenantId: activeTenant });
    return { token, userId: user.id };
  }

  beforeAll(async () => {
    app = (
      await Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(CURRENCY_FINANCIAL_CHECKS)
        .useValue(checks)
        .compile()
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
    ids = Object.fromEntries(
      (await db.manager.find(Currency)).map(({ id, code }) => [code, id]),
    );
  });

  beforeEach(async () => {
    tenantId = await makeTenant();
    ({ token: owner, userId: ownerId } = await makeUser(
      tenantId,
      TenantRole.OWNER,
    ));
    ({ token: member } = await makeUser(tenantId, TenantRole.MEMBER));
    ({ token: viewer } = await makeUser(tenantId, TenantRole.VIEWER));
  });

  afterEach(() => {
    checks.length = 0;
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    try {
      if (tenants.length) await db.manager.delete(Tenant, { id: In(tenants) });
      if (users.length) await db.manager.delete(User, { id: In(users) });
      if (temporaryCurrencies.length)
        await db.manager.delete(Currency, { id: In(temporaryCurrencies) });
    } finally {
      await app?.close();
    }
  });

  it('inicializa el catálogo global una sola vez y deja las preferencias pendientes', async () => {
    const runner = db.createQueryRunner();
    try {
      await seedCurrencies(runner);
      await seedCurrencies(runner);
    } finally {
      await runner.release();
    }
    const result = page(await read('/global').expect(200));
    expect(
      result.items.map(({ code, symbol, precision }) => [
        code,
        symbol,
        precision,
      ]),
    ).toEqual([
      ['COP', '$', 2],
      ['EUR', '€', 2],
      ['MXN', '$', 2],
      ['USD', '$', 2],
      ['USDT', 'USDT', 6],
      ['VES', 'Bs.', 2],
    ]);
    expect(result.items.find(({ code }) => code === 'USDT')?.kind).toBe('CRYPTO');
    expect(result.items.every(({ id, code }) => ids[code] === id)).toBe(true);
    await expect(
      db.manager.save(Currency, {
        code: 'USD',
        name: 'Duplicada',
        symbol: '$',
        precision: 2,
      }),
    ).rejects.toMatchObject({ code: '23505' });
    expect(page(await read().expect(200)).stats).toEqual({
      enabled: 0,
      baseCurrency: null,
      defaultCurrency: null,
      financialCheck: 'not_applicable',
      baseChangeReason: null,
    });
  });

  it('pagina y ordena en PostgreSQL, busca por código, nombre y símbolo y mantiene indicadores globales', async () => {
    await status('USD', true).expect(204);
    await status('VES', true).expect(204);
    const result = page(
      await read('?page=2&pageSize=1&enabled=true&sort=-code').expect(200),
    );
    expect(result).toMatchObject({
      total: 2,
      totalPages: 2,
      page: 2,
      stats: { enabled: 2 },
      items: [{ code: 'USD' }],
    });
    expect(
      page(await read('?search=venezolano').expect(200)).items.map(
        ({ code }) => code,
      ),
    ).toEqual(['VES']);
    expect(
      page(await read('?search=usd').expect(200)).items.map(({ code }) => code),
    ).toEqual(['USD', 'USDT']);
    expect(
      page(await read('?search=%24&enabled=false').expect(200)).items.map(
        ({ code }) => code,
      ),
    ).toEqual(['COP', 'MXN']);
    expect(page(await read('?search=ausente').expect(200)).stats.enabled).toBe(
      2,
    );
    for (const query of [
      '?page=0',
      '?pageSize=101',
      '?sort=unknown',
      '?enabled=1',
      '?tenantId=other',
    ]) {
      await read(query).expect(400);
    }
  });

  it('protege permisos, DTOs y catálogos de solo lectura', async () => {
    await request(app.getHttpServer()).get(route).expect(401);
    await read('', member).expect(200);
    await read('', viewer).expect(403);
    await read('/global', viewer).expect(403);
    await status('USD', true, member).expect(403);
    await settings(ids.USD, ids.USD, member).expect(403);
    await change(`/${ids.USD}/status`, { enabled: 'true' }).expect(400);
    await change(`/${ids.USD}/status`, { enabled: true, tenantId }).expect(400);
    await change('/settings', { defaultCurrencyId: null }).expect(400);
    await change('/settings', { tenantId, baseCurrencyId: ids.USD }).expect(
      400,
    );
    await settings().expect(400);
    await request(app.getHttpServer())
      .post(route + '/global')
      .auth(owner, { type: 'bearer' })
      .send({ code: 'CAD' })
      .expect(404);
  });

  it('inicializa las dos preferencias juntas, admite coincidencia y conserva el otro campo al cambiar una', async () => {
    await status('USD', true).expect(204);
    await settings(ids.USD).expect(409);
    await settings(ids.USD, ids.VES).expect(409);
    expect(page(await read().expect(200)).stats.baseCurrency).toBeNull();
    await settings(ids.USD, ids.USD).expect(204);
    await status('USD', false).expect(409);
    await status('VES', true).expect(204);
    await settings(undefined, ids.VES).expect(204);
    await status('USD', false).expect(409);
    await status('VES', false).expect(409);
    expect(page(await read().expect(200)).stats).toMatchObject({
      baseCurrency: { code: 'USD' },
      defaultCurrency: { code: 'VES' },
    });
  });

  it('aísla la disponibilidad y las preferencias sobre los mismos UUID globales', async () => {
    const otherTenant = await makeTenant();
    const { token: other } = await makeUser(otherTenant, TenantRole.OWNER);
    await status('USD', true).expect(204);
    await settings(ids.USD, ids.USD).expect(204);
    await settings(ids.USD, ids.USD, other).expect(409);
    await status('VES', true, other).expect(204);
    await settings(ids.VES, ids.VES, other).expect(204);
    expect(page(await read('', other).expect(200)).stats).toMatchObject({
      enabled: 1,
      baseCurrency: { code: 'VES' },
    });
    expect(page(await read().expect(200)).stats).toMatchObject({
      enabled: 1,
      baseCurrency: { code: 'USD' },
    });
    await expect(
      db.manager.update(Tenant, otherTenant, { baseCurrencyId: ids.USD }),
    ).rejects.toMatchObject({ code: '23503' });
    await expect(
      db.manager.update(
        TenantCurrency,
        { tenantId, currencyId: ids.USD },
        { enabled: false },
      ),
    ).rejects.toMatchObject({ code: '23503' });
  });

  it('bloquea cambios según las consultas financieras y permite cambiar la predeterminada de forma independiente', async () => {
    for (const code of ['USD', 'VES', 'EUR'])
      await status(code, true).expect(204);
    await settings(ids.USD, ids.USD).expect(204);
    const operations = Object.freeze([
      { tenantId, currencyId: ids.USD, amount: '24.50' },
    ]);
    const baseChangeReason =
      'La moneda base está protegida porque existen operaciones financieras.';
    const obligationsReason = 'Existen obligaciones pendientes en esta moneda.';
    checks.push({
      inspect: (manager, tenant, currencyIds) => {
        expect(manager.queryRunner?.isTransactionActive).toBe(true);
        return Promise.resolve({
          baseChangeReason: operations.some((op) => op.tenantId === tenant.id)
            ? baseChangeReason
            : null,
          disableReasons: new Map(
            tenant.id === tenantId && currencyIds.includes(ids.VES)
              ? [[ids.VES, obligationsReason]]
              : [],
          ),
        });
      },
    });
    const result = page(await read().expect(200));
    expect(result.stats).toMatchObject({
      financialCheck: 'checked',
      baseChangeReason,
    });
    expect(result.items.find(({ code }) => code === 'VES')?.disableReason).toBe(
      obligationsReason,
    );
    await settings(ids.EUR, ids.EUR)
      .expect(409)
      .expect(({ body }: Response) => {
        expect(body).toMatchObject({ message: baseChangeReason });
      });
    await status('VES', false)
      .expect(409)
      .expect(({ body }: Response) => {
        expect(body).toMatchObject({ message: obligationsReason });
      });
    await settings(undefined, ids.EUR).expect(204);
    expect(page(await read().expect(200)).stats).toMatchObject({
      baseCurrency: { code: 'USD' },
      defaultCurrency: { code: 'EUR' },
    });
    expect(operations).toEqual([
      { tenantId, currencyId: ids.USD, amount: '24.50' },
    ]);
    checks.length = 0;
    checks.push({ inspect: () => Promise.reject(new Error('No disponible')) });
    await settings(ids.EUR).expect(503);
    await status('VES', false).expect(503);
    expect(await db.manager.findOneBy(Tenant, { id: tenantId })).toMatchObject({
      baseCurrencyId: ids.USD,
    });
    expect(
      await db.manager.findOneBy(TenantCurrency, {
        tenantId,
        currencyId: ids.VES,
      }),
    ).toMatchObject({ enabled: true });
  });

  it('conserva el UUID empresarial y muestra referencias a monedas retiradas', async () => {
    const extra = await db.manager.save(Currency, {
      code: 'XTS',
      name: 'Moneda de prueba',
      symbol: 't',
      precision: 2,
    });
    temporaryCurrencies.push(extra.id);
    await change(`/${extra.id}/status`, { enabled: true }).expect(204);
    const before = await db.manager.findOneByOrFail(TenantCurrency, {
      tenantId,
      currencyId: extra.id,
    });
    await db.manager.update(Currency, extra.id, { isActive: false });
    const other = (await makeUser(await makeTenant(), TenantRole.OWNER)).token;
    expect(page(await read('?search=XTS', other).expect(200)).items).toEqual(
      [],
    );
    await change(`/${extra.id}/status`, { enabled: true }, other).expect(404);
    await settings(extra.id, extra.id).expect(409);
    await change(`/${extra.id}/status`, { enabled: false }).expect(204);
    await change(`/${extra.id}/status`, { enabled: true }).expect(409);
    expect(page(await read('?search=XTS').expect(200)).items).toMatchObject([
      { id: extra.id, isActive: false, enabled: false },
    ]);
    expect(page(await read('/global?search=XTS').expect(200)).items).toEqual(
      [],
    );
    expect(
      await db.manager.findOneBy(TenantCurrency, {
        tenantId,
        currencyId: extra.id,
      }),
    ).toMatchObject({
      id: before.id,
      enabled: false,
    });
    await expect(db.manager.delete(Currency, extra.id)).rejects.toMatchObject({
      code: '23503',
    });
  });

  it('registra valores anteriores y nuevos y revierte mutaciones cuando falla la auditoría', async () => {
    await status('USD', true).expect(204);
    await status('USD', true).expect(204);
    await status('VES', true).expect(204);
    await settings(ids.USD, ids.USD).expect(204);
    await settings(ids.VES, ids.VES).expect(204);
    await status('USD', false).expect(204);
    const events = await db.manager.findBy(AuditLog, { tenantId });
    expect(events).toHaveLength(7);
    expect(
      events.every(
        (event) => event.actorUserId === ownerId && !!event.createdAt,
      ),
    ).toBe(true);
    for (const action of [
      'BASE_CURRENCY_CHANGED',
      'DEFAULT_CURRENCY_CHANGED',
    ]) {
      expect(
        events
          .filter((event) => event.action === action)
          .map((event) => event.metadata),
      ).toEqual(
        expect.arrayContaining([
          JSON.stringify({ before: null, after: ids.USD }),
          JSON.stringify({ before: ids.USD, after: ids.VES }),
        ]),
      );
    }
    expect(
      events.find((event) => event.action === 'CURRENCY_DISABLED')?.metadata,
    ).toBe(
      JSON.stringify({
        currencyId: ids.USD,
        code: 'USD',
        before: true,
        after: false,
      }),
    );
    const audit = app.get<AuditService>(AuditService);
    const original = audit.log.bind(audit) as AuditService['log'];
    jest
      .spyOn(audit, 'log')
      .mockImplementation((...args) =>
        args[2] === 'DEFAULT_CURRENCY_CHANGED'
          ? Promise.reject(new Error('Auditoría no disponible'))
          : original(...args),
      );
    await status('USD', true).expect(204);
    await settings(ids.USD, ids.USD).expect(500);
    expect(page(await read().expect(200)).stats).toMatchObject({
      baseCurrency: { code: 'VES' },
      defaultCurrency: { code: 'VES' },
    });
    expect(await db.manager.countBy(AuditLog, { tenantId })).toBe(8);
  });

  it('serializa habilitaciones y carreras entre asignar y deshabilitar', async () => {
    await Promise.all([
      status('USD', true).expect(204),
      status('USD', true).expect(204),
    ]);
    expect(
      await db.manager.countBy(TenantCurrency, {
        tenantId,
        currencyId: ids.USD,
      }),
    ).toBe(1);
    expect(
      await db.manager.countBy(AuditLog, {
        tenantId,
        action: 'CURRENCY_ENABLED',
      }),
    ).toBe(1);
    await status('VES', true).expect(204);
    await settings(ids.USD, ids.USD).expect(204);
    const [assign, disable] = await Promise.all([
      settings(undefined, ids.VES),
      status('VES', false),
    ]);
    expect([assign.status, disable.status].sort()).toEqual([204, 409]);
    const result = page(await read().expect(200));
    expect(result.items.find(({ code }) => code === 'VES')?.enabled).toBe(
      result.stats.defaultCurrency?.code === 'VES',
    );
  });
});
