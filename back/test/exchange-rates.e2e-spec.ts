import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource, In } from 'typeorm';
import { AppModule } from '../src/app.module';
import { Currency } from '../src/modules/catalogs/currency.entity';
import { ExchangeRateSyncService } from '../src/modules/catalogs/exchange-rates/exchange-rate-sync.service';
import { ExchangeRatesService } from '../src/modules/catalogs/exchange-rates/exchange-rates.service';
import { TenantCurrency } from '../src/modules/catalogs/tenant-currency.entity';
import { AuditLog } from '../src/modules/tenants/audit-log.entity';
import { AuditService } from '../src/modules/tenants/audit.service';
import {
  TenantMembership,
  TenantRole,
} from '../src/modules/tenants/tenant-membership.entity';
import { Tenant, TenantStatus } from '../src/modules/tenants/tenant.entity';
import { User } from '../src/modules/tenants/user.entity';

type Body = {
  id: string;
  runId: string;
  items: Array<{ id: string; rate: string; status: string; readingId: string }>;
};
type Actor = { tenantId: string; token: string; userId: string };
const route = '/api/tenants/active/catalogs/exchange-rates';
const runIds = new Set<string>();

describe('Tasas de cambio (PostgreSQL y API)', () => {
  let app: INestApplication<App>;
  let db: DataSource;
  let sync: ExchangeRateSyncService;
  let ids: Record<string, string>;
  let owner: Actor;
  let other: Actor;
  let member: Actor;
  let viewer: Actor;
  const tenants: string[] = [];
  const users: string[] = [];

  const get = (path = '', actor = owner) =>
    request(app.getHttpServer())
      .get(route + path)
      .auth(actor.token, { type: 'bearer' });
  const post = (path: string, body = {}, actor = owner) =>
    request(app.getHttpServer())
      .post(route + path)
      .auth(actor.token, { type: 'bearer' })
      .send(body);
  const settings = (pairs: string[], mode = 'MANUAL', actor = owner) =>
    request(app.getHttpServer())
      .patch(route + '/settings')
      .auth(actor.token, { type: 'bearer' })
      .send({ mode, pairs });
  const pair = (source = 'USD', target = 'VES') => ({
    sourceCurrencyId: ids[source],
    targetCurrencyId: ids[target],
  });
  const resolve = (query = {}, actor = owner) =>
    get('/resolve', actor).query({
      ...pair(),
      provider: 'BCV',
      captureMethod: 'AUTOMATIC',
      ...query,
    });

  async function makeTenant() {
    const tenant = await db.manager.save(Tenant, {
      name: 'Prueba CRX-021',
      slug: randomUUID(),
      status: TenantStatus.ACTIVE,
    });
    tenants.push(tenant.id);
    await db.manager.insert(
      TenantCurrency,
      ['USD', 'EUR', 'USDT', 'VES', 'COP'].map((code) => ({
        tenantId: tenant.id,
        currencyId: ids[code],
        enabled: true,
      })),
    );
    return tenant.id;
  }

  async function makeUser(tenantId: string, role: TenantRole): Promise<Actor> {
    const user = await db.manager.save(User, {
      email: randomUUID() + '@crx021.test',
      passwordHash: 'fixture',
      firstName: role,
    });
    users.push(user.id);
    await db.manager.save(TenantMembership, {
      tenantId,
      userId: user.id,
      role,
    });
    return {
      tenantId,
      userId: user.id,
      token: app
        .get(JwtService)
        .sign({ sub: user.id, tenantId, email: user.email }),
    };
  }

  function mockProviders(date: string) {
    let usd = '10,12345678';
    let failBinance = false;
    const request = jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation((input) => {
        if (input instanceof URL && input.hostname === 'www.bcv.org.ve') {
          return Promise.resolve(
            new Response(
              '<div id="dolar"><span>USD</span><strong>' +
                usd +
                '</strong></div>' +
                '<div id="euro"><span>EUR</span><strong>20,00000001</strong></div>' +
                '<span>Fecha Valor: <span content="' +
                date +
                'T00:00:00-04:00">BCV</span></span>',
            ),
          );
        }
        return Promise.resolve(
          new Response(
            '{"data":[{"adv":{"price":"30.05"}},{"adv":{"price":"30.17"}}]}',
            {
              status: failBinance ? 503 : 200,
            },
          ),
        );
      });
    return {
      request,
      changeUsd: (rate: string) => {
        usd = rate;
      },
      failBinance: () => {
        failBinance = true;
      },
    };
  }

  async function syncNow(actor = owner) {
    const response = await post('/sync', {}, actor).expect(200);
    runIds.add((response.body as Body).runId);
    return response;
  }

  async function scheduled(slot: string) {
    const result = await sync.run({ slot });
    if (result) runIds.add(result.runId);
    return result;
  }

  beforeAll(async () => {
    const config = new ConfigService({
      EXCHANGE_RATES_DAYS: 'Mon,Tue,Wed,Thu,Fri',
      EXCHANGE_RATES_TIMES: '14:30,16:30,18:30,20:30',
      EXCHANGE_RATES_TIME_ZONE: 'America/Caracas',
      EXCHANGE_RATES_SCHEDULER_ENABLED: 'true',
      EXCHANGE_RATES_BCV_URL: 'https://www.bcv.org.ve/',
      EXCHANGE_RATES_BINANCE_URL:
        'https://p2p.binance.com/bapi/c2c/v2/friendly/c2c/adv/search',
      // Database options are supplied by the integration-test environment.
    });
    const test = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ConfigService)
      .useValue(config)
      .compile();
    app = test.createNestApplication({ logger: false });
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
    sync = app.get(ExchangeRateSyncService);
    ids = Object.fromEntries(
      (await db.manager.find(Currency)).map(({ id, code }) => [code, id]),
    );
  });

  beforeEach(async () => {
    const first = await makeTenant();
    owner = await makeUser(first, TenantRole.OWNER);
    member = await makeUser(first, TenantRole.MEMBER);
    viewer = await makeUser(first, TenantRole.VIEWER);
    other = await makeUser(await makeTenant(), TenantRole.OWNER);
    mockProviders('2026-12-01');
  });

  afterEach(async () => {
    jest.mocked(globalThis.fetch).mockRestore();
    if (tenants.length) {
      await db.manager.delete(AuditLog, { tenantId: In(tenants) });
      await db.manager.delete(Tenant, { id: In(tenants.splice(0)) });
    }
    if (users.length)
      await db.manager.delete(User, { id: In(users.splice(0)) });
    if (runIds.size) {
      await db.query(
        'DELETE FROM exchange_rate_readings WHERE "runId" = ANY($1)',
        [[...runIds]],
      );
      await db.query('DELETE FROM exchange_rate_runs WHERE id = ANY($1)', [
        [...runIds],
      ]);
      runIds.clear();
    }
  });

  afterAll(async () => {
    await app?.close();
    jest.restoreAllMocks();
  });

  it('registra cron con el horario de Creatix y ejecuta su callback de forma idempotente', async () => {
    const registry = app.get(SchedulerRegistry);
    const jobs = registry.getCronJobs();
    expect([...jobs.keys()]).toEqual([
      'exchange-rates-14:30',
      'exchange-rates-16:30',
      'exchange-rates-18:30',
      'exchange-rates-20:30',
    ]);
    const job = registry.getCronJob('exchange-rates-14:30');
    expect(job.cronTime.source).toBe('0 30 14 * * 1,2,3,4,5');
    expect(job.cronTime.timeZone).toBe('America/Caracas');
    expect(job.isActive).toBe(true);
    for (const scheduledJob of jobs.values()) await scheduledJob.stop();
    await get('/settings')
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({
          mode: 'MANUAL',
          schedule: { timeZone: 'America/Caracas' },
        }),
      );
    await settings(['USD/VES'], 'AUTOMATIC').expect(204);
    await job.fireOnTick();
    const response = await get('/sync').expect(200);
    const { lastRun } = response.body as { lastRun: { runId: string } | null };
    expect(lastRun).not.toBeNull();
    if (lastRun) runIds.add(lastRun.runId);
    await job.fireOnTick();
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    await get().expect(({ body }) => expect(body).toMatchObject({ total: 1 }));
  });

  it('valida permisos, configuración, empresa activa y mantiene independientes las preferencias monetarias', async () => {
    await get('', viewer).expect(403);
    await get('', member).expect(200);
    await settings(['USD/VES'], 'MANUAL', member).expect(403);
    await post('/sync', {}, member).expect(403);
    await post('', {}, viewer).expect(400);
    await settings(['USD/VES', 'USD/VES']).expect(400);
    await settings([], 'AUTOMATIC').expect(400);
    await settings(['USD/VES']).expect(204);
    await verifySettings(other, false);
    await verifySettings(owner, true);
    expect(
      await db.manager.findOneBy(Tenant, { id: owner.tenantId }),
    ).toMatchObject({
      baseCurrencyId: null,
      defaultCurrencyId: null,
    });
    const [audit] = await db.manager.findBy(AuditLog, {
      tenantId: owner.tenantId,
      action: 'EXCHANGE_RATE_SETTINGS_UPDATED',
    });
    expect(audit.actorUserId).toBe(owner.userId);
    expect(JSON.parse(audit.metadata ?? '{}')).toMatchObject({
      enabled: ['USD/VES'],
      disabled: [],
    });
    await post('/sync', {}, other).expect(400);
  });

  async function verifySettings(actor: Actor, enabled: boolean) {
    const result = await get('/settings', actor).expect(200);
    const { pairs } = result.body as { pairs: Array<{ key: string }> };
    expect(pairs.find(({ key }) => key === 'USD/VES')).toMatchObject({
      ...pair(),
      key: 'USD/VES',
      provider: 'BCV',
      enabled,
      eligible: true,
      lastResult: null,
    });
  }

  it('registra fuente y método explícitos, aísla detalle, conserva históricos y pagina en el servidor', async () => {
    const draft = {
      ...pair(),
      provider: 'BCV',
      effectiveAt: '2026-01-02T12:34:56-04:00',
      sourceReference: 'Publicación aprobada',
    };
    await post('', { ...draft, rate: '0.000000001' }).expect(400);
    await post('', { ...draft, rate: '0.00000000' }).expect(400);
    await post('', { ...draft, rate: '1', ...pair('VES', 'VES') }).expect(400);
    await post('', { ...draft, rate: '1', tenantId: other.tenantId }).expect(
      400,
    );
    await post('', { ...draft, rate: '1', ...pair('USD', 'MXN') }).expect(400);
    await post('', { ...draft, rate: '1' }, member).expect(403);
    const historic = (
      await post('', {
        ...draft,
        rate: '9007199254740993.12345678',
        notes: 'Privada',
      }).expect(201)
    ).body as Body;
    const revision = (await post('', { ...draft, rate: '3.01' }).expect(201))
      .body as Body;
    const future = (
      await post('', {
        ...draft,
        rate: '4',
        effectiveAt: '2099-01-01T00:00:00Z',
      }).expect(201)
    ).body as Body;
    await get('/' + historic.id, other).expect(404);
    await get('/' + historic.id)
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({
          rate: '9007199254740993.12345678',
          notes: 'Privada',
          provider: 'BCV',
          status: 'historical',
          captureMethod: 'MANUAL',
          effectiveAt: '2026-01-02T16:34:56.000Z',
          createdBy: owner.userId,
        }),
      );
    await get('', other)
      .expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ total: 0 }));
    await get('/history')
      .query({
        ...pair(),
        pageSize: 1,
        page: 2,
        sort: '-rate',
        search: 'USD/VES',
      })
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({
          total: 3,
          totalPages: 3,
          items: [{ id: future.id }],
        }),
      );
    await get()
      .query({ status: 'current', captureMethod: 'MANUAL', provider: 'BCV' })
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({ total: 1, items: [{ id: revision.id }] }),
      );
    await get()
      .query({
        status: 'scheduled',
        from: '2098-01-01T00:00:00Z',
        to: '2100-01-01T00:00:00Z',
      })
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({ total: 1, items: [{ id: future.id }] }),
      );
    await resolve({
      at: '2026-01-03T00:00:00Z',
      captureMethod: 'MANUAL',
    }).expect(({ body }) =>
      expect(body).toMatchObject({
        rate: '3.01',
        references: [{ id: revision.id }],
      }),
    );
    await resolve({
      at: '2026-01-01T00:00:00Z',
      captureMethod: 'MANUAL',
    }).expect({ status: 'unavailable' });
    await resolve({
      at: '2099-01-02T00:00:00Z',
      captureMethod: 'MANUAL',
    }).expect(({ body }) => expect(body).toMatchObject({ rate: '4' }));
    await resolve().expect({ status: 'unavailable' });
    const audit = await db.manager.findBy(AuditLog, {
      tenantId: owner.tenantId,
      action: 'EXCHANGE_RATE_CREATED',
    });
    expect(audit).toHaveLength(3);
    expect(audit.every(({ actorUserId }) => actorUserId === owner.userId)).toBe(
      true,
    );
  });

  it('comparte consultas entre empresas, aplica modo automático y permite actualizar ahora en modo manual', async () => {
    const third = await makeUser(await makeTenant(), TenantRole.OWNER);
    await settings(['USD/VES', 'EUR/VES'], 'AUTOMATIC').expect(204);
    await settings(['EUR/VES', 'USDT/VES'], 'AUTOMATIC', other).expect(204);
    await settings(['USD/VES'], 'MANUAL', third).expect(204);
    const slot = 'suite-' + randomUUID();
    await scheduled(slot);
    await scheduled(slot);
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
    await get().expect(({ body }) => expect(body).toMatchObject({ total: 2 }));
    await get('', other).expect(({ body }) =>
      expect(body).toMatchObject({ total: 2 }),
    );
    await get('', third).expect(({ body }) =>
      expect(body).toMatchObject({ total: 0 }),
    );
    const [first, second] = await Promise.all([
      get().query({ ...pair('EUR') }),
      get('', other).query({ ...pair('EUR') }),
    ]);
    const a = (first.body as Body).items[0].id;
    const b = (second.body as Body).items[0].id;
    expect(a).not.toBe(b);
    const [detailA, detailB] = await Promise.all([
      get('/' + a),
      get('/' + b, other),
    ]);
    expect((detailA.body as { readingId: string }).readingId).toBe(
      (detailB.body as { readingId: string }).readingId,
    );
    const entries = await db.manager.findBy(AuditLog, {
      tenantId: owner.tenantId,
      action: 'EXCHANGE_RATE_IMPORTED',
    });
    expect(entries).toHaveLength(2);
    expect(
      entries.every(
        ({ actorUserId, metadata }) =>
          actorUserId === null && metadata?.includes('exchange-rate-scheduler'),
      ),
    ).toBe(true);
    await syncNow(third);
    await get('', third).expect(({ body }) =>
      expect(body).toMatchObject({ total: 1 }),
    );
    await post('', {
      ...pair('COP', 'EUR'),
      provider: 'MANUAL',
      rate: '2',
      effectiveAt: '2026-01-01T00:00:00Z',
    }).expect(201);
    const [{ count }] = await db.query<Array<{ count: number }>>(
      'SELECT count(*)::int AS count FROM exchange_rate_runs WHERE slot = $1',
      [slot],
    );
    expect(count).toBe(1);
  });

  it('deduplica futuras por última revisión, conserva A → B → A y reporta fallos parciales', async () => {
    jest.mocked(globalThis.fetch).mockRestore();
    const providers = mockProviders('2099-12-01');
    await settings(['USD/VES', 'USDT/VES']).expect(204);
    await syncNow();
    expect((await syncNow()).body).toMatchObject({
      status: 'SUCCESS',
      results: [{ status: 'UNCHANGED' }, { status: 'UNCHANGED' }],
    });
    providers.changeUsd('11,12345678');
    providers.failBinance();
    expect((await syncNow()).body).toMatchObject({
      status: 'PARTIAL',
      errors: 1,
    });
    providers.changeUsd('10,12345678');
    await syncNow();
    await get()
      .query({ ...pair(), sort: 'createdAt', status: 'scheduled' })
      .expect(({ body }) =>
        expect(body).toMatchObject({
          total: 3,
          items: [
            { rate: '10.12345678' },
            { rate: '11.12345678' },
            { rate: '10.12345678' },
          ],
        }),
      );
    await resolve().expect({ status: 'unavailable' });
    await resolve({ at: '2099-12-01T04:00:00Z' }).expect(({ body }) =>
      expect(body).toMatchObject({ rate: '10.12345678' }),
    );
    await get()
      .query({ ...pair('USDT') })
      .expect(({ body }) =>
        expect(body).toMatchObject({ total: 1, items: [{ rate: '30.11' }] }),
      );
    await get('/sync').expect(({ body }) =>
      expect(body).toMatchObject({ lastRun: { status: 'PARTIAL' } }),
    );
    await get('/indicators').expect(({ body }) => {
      const data = body as {
        currentPairs: number;
        currentRates: Array<{ key: string; rate: unknown }>;
      };
      expect(data.currentPairs).toBe(1);
      expect(
        data.currentRates.find(({ key }) => key === 'USD/VES')?.rate,
      ).toBeNull();
    });
    expect(
      await db.manager.countBy(AuditLog, {
        tenantId: owner.tenantId,
        action: 'EXCHANGE_RATE_PROVIDER_CORRECTED',
      }),
    ).toBe(2);
  });

  it('resuelve tasas inversas y cruzadas con referencias y redondeo exacto', async () => {
    const input = { provider: 'BCV', effectiveAt: '2026-01-01T00:00:00Z' };
    const from = (
      await post('', { ...input, ...pair('USD'), rate: '2' }).expect(201)
    ).body as Body;
    const to = (
      await post('', { ...input, ...pair('EUR'), rate: '3' }).expect(201)
    ).body as Body;
    await resolve({
      ...pair('VES', 'USD'),
      captureMethod: 'MANUAL',
      strategy: 'inverse',
    }).expect(({ body }) =>
      expect(body).toMatchObject({
        rate: '0.5',
        references: [{ id: from.id, inverted: true }],
      }),
    );
    await resolve({
      ...pair('USD', 'EUR'),
      captureMethod: 'MANUAL',
      strategy: 'cross',
      pivotCurrencyId: ids.VES,
    }).expect(({ body }) =>
      expect(body).toMatchObject({
        ratio: {
          numerator: '20000000000000000',
          denominator: '30000000000000000',
        },
        references: [
          { id: from.id, inverted: false },
          { id: to.id, inverted: true },
        ],
      }),
    );
    await get('/resolve')
      .query(pair('USD', 'USD'))
      .expect(({ body }) =>
        expect(body).toMatchObject({ rate: '1', references: [] }),
      );
    await get('/resolve').query(pair()).expect(400);
    expect(
      app
        .get(ExchangeRatesService)
        .convertAmount('1.005', { numerator: '1', denominator: '1' }, 2),
    ).toBe('1.01');
    expect(
      app
        .get(ExchangeRatesService)
        .convertAmount('-1.005', { numerator: '1', denominator: '1' }, 2),
    ).toBe('-1.01');
  });

  it('bloquea réplicas durante HTTPS sin transacción abierta y revalida el modo antes de distribuir', async () => {
    await settings(['USD/VES'], 'AUTOMATIC').expect(204);
    let entered!: () => void;
    const enteredFetch = new Promise<void>((resolve) => {
      entered = resolve;
    });
    let release!: () => void;
    const unblock = new Promise<void>((resolve) => {
      release = resolve;
    });
    const fetch = jest.mocked(globalThis.fetch);
    const implementation = fetch.getMockImplementation()!;
    fetch.mockImplementationOnce(async (url, options) => {
      entered();
      await unblock;
      return implementation(url, options);
    });
    const slot = 'suite-' + randomUUID();
    const running = scheduled(slot);
    try {
      await enteredFetch;
      const [session] = await db.query<
        Array<{ state: string; inTransaction: boolean }>
      >(
        'SELECT a.state, a.xact_start IS NOT NULL AS "inTransaction" FROM pg_locks l JOIN pg_stat_activity a ON a.pid = l.pid ' +
          "WHERE l.locktype = 'advisory' AND l.objid = 1743000000 AND l.granted",
      );
      expect(session).toEqual({ state: 'idle', inTransaction: false });
      await post('/sync').expect(409);
      expect(await scheduled(slot)).toBeUndefined();
      await settings(['USD/VES'], 'MANUAL').expect(204);
    } finally {
      release();
      await running;
    }
    expect(fetch).toHaveBeenCalledTimes(1);
    await get().expect(({ body }) => expect(body).toMatchObject({ total: 0 }));
    await syncNow();
    await get().expect(({ body }) => expect(body).toMatchObject({ total: 1 }));
  });

  it('recupera la coordinación tras un proceso interrumpido sin volver a ejecutar el mismo disparo', async () => {
    const slot = 'interrupted-' + randomUUID();
    const [{ id }] = await db.query<Array<{ id: string }>>(
      "INSERT INTO exchange_rate_runs (slot,\"startedAt\",state,results) VALUES ($1,now(),'RUNNING','[]') RETURNING id",
      [slot],
    );
    runIds.add(id);
    await settings(['USD/VES'], 'AUTOMATIC').expect(204);
    expect(await scheduled(slot)).toBeUndefined();
    expect(globalThis.fetch).not.toHaveBeenCalled();
    const [record] = await db.query<
      Array<{ state: string; failureReason: string }>
    >('SELECT state, "failureReason" FROM exchange_rate_runs WHERE id = $1', [
      id,
    ]);
    expect(record).toEqual({
      state: 'INTERRUPTED',
      failureReason: 'LOCK_HOLDER_LOST',
    });
    await scheduled('next-' + randomUUID());
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it('revierte tasas y lecturas ante un fallo de auditoría y libera el bloqueo', async () => {
    await settings(['USD/VES'], 'AUTOMATIC').expect(204);
    const audit = jest
      .spyOn(app.get(AuditService), 'log')
      .mockRejectedValueOnce(new Error('Fallo simulado'));
    const slot = 'failure-' + randomUUID();
    try {
      await expect(scheduled(slot)).rejects.toThrow('Fallo simulado');
    } finally {
      audit.mockRestore();
    }
    const [run] = await db.query<Array<{ id: string; state: string }>>(
      'SELECT id, state FROM exchange_rate_runs WHERE slot = $1',
      [slot],
    );
    runIds.add(run.id);
    expect(run.state).toBe('FAILED');
    expect(
      await db.query<unknown[]>(
        'SELECT 1 FROM exchange_rate_readings WHERE "runId" = $1',
        [run.id],
      ),
    ).toHaveLength(0);
    await get().expect(({ body }) => expect(body).toMatchObject({ total: 0 }));
    expect(await scheduled(slot)).toBeUndefined();
    await syncNow();
    await get().expect(({ body }) => expect(body).toMatchObject({ total: 1 }));
  });
});
