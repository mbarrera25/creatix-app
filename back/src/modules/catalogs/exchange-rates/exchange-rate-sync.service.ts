import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { AuditService } from '../../tenants/audit.service';
import { TenantPermission } from '../../tenants/tenant-authorization.service';
import { CatalogAccessService } from '../catalog-access.service';
import { UpdateExchangeRateSettingsDto } from './exchange-rate.dto';
import { ExchangeRateProviders } from './exchange-rate.providers';
import {
  normalizeRate,
  Observation,
  Observations,
  PairKey,
  pairKeys,
  PairResult,
  providerByPair,
  SyncMode,
} from './exchange-rate.types';

type Pair = {
  sourceCurrencyId: string;
  targetCurrencyId: string;
  eligible: boolean;
};
type Settings = { mode: SyncMode; pairs: PairKey[] };
type LastRun = { runId: string; finishedAt: Date; results: PairResult[] };
type Trigger =
  { slot: string } | { tenantId: string | undefined; userId: string };
const systemActor = 'exchange-rate-scheduler';
const defaultSettings: Settings = { mode: 'MANUAL', pairs: [] };
const syncLock = 1_743_000_000;
type Target = { id: string };

export function summarizeRun(results: PairResult[]) {
  const errors = results.filter(({ status }) => status === 'ERROR').length;
  return {
    errors,
    status:
      errors === 0
        ? 'SUCCESS'
        : errors === results.length
          ? 'FAILED'
          : 'PARTIAL',
  };
}

@Injectable()
export class ExchangeRateSyncService {
  private readonly logger = new Logger(ExchangeRateSyncService.name);

  constructor(
    private readonly db: DataSource,
    private readonly access: CatalogAccessService,
    private readonly audit: AuditService,
    private readonly providers: ExchangeRateProviders,
  ) {}

  private async settings(manager: EntityManager, tenantId: string) {
    const [settings] = await manager.query<Settings[]>(
      'SELECT mode, pairs FROM exchange_rate_settings WHERE "tenantId" = $1',
      [tenantId],
    );
    return settings ?? defaultSettings;
  }

  async pairs(manager: EntityManager, tenantId: string) {
    const currencies = await manager.query<
      Array<{ id: string; code: string; eligible: boolean }>
    >(
      'SELECT c.id, c.code, c."isActive" AND COALESCE(tc.enabled, false) AS eligible ' +
        'FROM currencies c LEFT JOIN tenant_currencies tc ON tc."currencyId" = c.id AND tc."tenantId" = $1 ' +
        'WHERE c.code = ANY($2)',
      [tenantId, ['USD', 'EUR', 'USDT', 'VES']],
    );
    const byCode = new Map(
      currencies.map((currency) => [currency.code, currency]),
    );
    const pairs = new Map<PairKey, Pair>();
    for (const key of pairKeys) {
      const [sourceCode, targetCode] = key.split('/');
      const source = byCode.get(sourceCode);
      const target = byCode.get(targetCode);
      if (source && target)
        pairs.set(key, {
          sourceCurrencyId: source.id,
          targetCurrencyId: target.id,
          eligible: source.eligible && target.eligible,
        });
    }
    return pairs;
  }

  async configuration(userId: string, tenantId: string | undefined) {
    const tenant = await this.access.requireTenant(
      this.db.manager,
      userId,
      tenantId,
      TenantPermission.CATALOGS_VIEW,
    );
    const [settings, pairs, lastRun] = await Promise.all([
      this.settings(this.db.manager, tenant.id),
      this.pairs(this.db.manager, tenant.id),
      this.lastRun(tenant.id),
    ]);
    return {
      mode: settings.mode,
      pairs: pairKeys.map((pair) => ({
        key: pair,
        provider: providerByPair[pair],
        enabled: settings.pairs.includes(pair),
        ...pairs.get(pair),
        lastResult:
          lastRun?.results.find((result) => result.pair === pair) ?? null,
      })),
      lastRun,
    };
  }

  async lastRun(tenantId: string) {
    const [run] = await this.db.manager.query<LastRun[]>(
      'SELECT "runId", "finishedAt", results FROM tenant_exchange_rate_runs WHERE "tenantId" = $1 ' +
        'ORDER BY "finishedAt" DESC, "runId" DESC LIMIT 1',
      [tenantId],
    );
    return run ? { ...run, ...summarizeRun(run.results) } : null;
  }

  async update(
    userId: string,
    tenantId: string | undefined,
    dto: UpdateExchangeRateSettingsDto,
  ) {
    await this.db.transaction(async (manager) => {
      const tenant = await this.access.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.CATALOGS_MANAGE,
        true,
      );
      const available = await this.pairs(manager, tenant.id);
      if (dto.pairs.some((pair) => !available.get(pair)?.eligible)) {
        throw new BadRequestException(
          'Habilita ambas monedas en el catálogo antes de configurar el par.',
        );
      }
      if (dto.mode === 'AUTOMATIC' && dto.pairs.length === 0) {
        throw new BadRequestException(
          'Selecciona al menos un par para el modo automático.',
        );
      }
      const before = await this.settings(manager, tenant.id);
      const after = {
        mode: dto.mode,
        pairs: pairKeys.filter((pair) => dto.pairs.includes(pair)),
      };
      if (
        before.mode === after.mode &&
        before.pairs.join() === after.pairs.join()
      )
        return;
      await manager.query(
        'INSERT INTO exchange_rate_settings ("tenantId", mode, pairs) VALUES ($1,$2,$3) ' +
          'ON CONFLICT ("tenantId") DO UPDATE SET mode = EXCLUDED.mode, pairs = EXCLUDED.pairs',
        [tenant.id, after.mode, after.pairs],
      );
      await this.audit.log(
        tenant.id,
        userId,
        'EXCHANGE_RATE_SETTINGS_UPDATED',
        'exchange_rate_settings',
        tenant.id,
        {
          before,
          after,
          enabled: after.pairs.filter((pair) => !before.pairs.includes(pair)),
          disabled: before.pairs.filter((pair) => !after.pairs.includes(pair)),
        },
        manager,
      );
    });
  }

  async run(trigger: Trigger) {
    const manual = 'userId' in trigger;
    const runner = this.db.createQueryRunner();
    // Hold the session across both phases so a lost connection also invalidates the write phase.
    const connection = (await runner.connect()) as { end(): Promise<void> };
    const manager = runner.manager;
    let locked = false;
    let runId: string | undefined;
    try {
      const tenant = manual
        ? await this.access.requireTenant(
            manager,
            trigger.userId,
            trigger.tenantId,
            TenantPermission.CATALOGS_MANAGE,
          )
        : null;
      const [lock] = await manager.query<Array<{ locked: boolean }>>(
        'SELECT pg_try_advisory_lock($1) AS locked',
        [syncLock],
      );
      locked = lock.locked;
      if (!locked) {
        if (manual)
          throw new ConflictException(
            'Ya hay una sincronización en curso. Inténtalo en unos segundos.',
          );
        return;
      }
      // Previous holders cannot still persist through the required PostgreSQL session.
      await manager.query(
        'UPDATE exchange_rate_runs SET state = \'INTERRUPTED\', "finishedAt" = clock_timestamp(), ' +
          "\"failureReason\" = 'LOCK_HOLDER_LOST' WHERE state = 'RUNNING'",
      );
      const slot = 'slot' in trigger ? trigger.slot : null;
      if (
        slot &&
        (
          await manager.query<unknown[]>(
            'SELECT 1 FROM exchange_rate_runs WHERE slot = $1',
            [slot],
          )
        ).length
      )
        return;
      const targets = tenant
        ? [{ id: tenant.id }]
        : await manager.query<Target[]>(
            'SELECT t.id FROM tenants t JOIN exchange_rate_settings s ON s."tenantId" = t.id ' +
              "WHERE t.status = 'ACTIVE' AND s.mode = 'AUTOMATIC' AND cardinality(s.pairs) > 0 ORDER BY t.id",
          );
      const needed = new Map<PairKey, Pair>();
      for (const { id } of targets) {
        const [settings, pairs] = await Promise.all([
          this.settings(manager, id),
          this.pairs(manager, id),
        ]);
        for (const key of settings.pairs) {
          const pair = pairs.get(key);
          if (pair?.eligible) needed.set(key, pair);
        }
      }
      if (manual && needed.size === 0)
        throw new BadRequestException(
          'Configura un par con ambas monedas habilitadas.',
        );
      const startedAt = new Date();
      const [claim] = await manager.query<Array<{ id: string }>>(
        "INSERT INTO exchange_rate_runs (slot,\"startedAt\",state,results) VALUES ($1,$2,'RUNNING','[]') " +
          'ON CONFLICT (slot) DO NOTHING RETURNING id',
        [slot, startedAt],
      );
      if (!claim) return;
      runId = claim.id;
      const observations = await this.providers.read([...needed.keys()]);
      const { finishedAt, globalResults, tenantResults } =
        await manager.transaction((transaction) =>
          this.persist(
            transaction,
            trigger,
            claim.id,
            startedAt,
            targets,
            needed,
            observations,
          ),
        );
      this.logger.log({
        runId,
        startedAt,
        finishedAt,
        trigger: manual ? 'USER' : systemActor,
        providers: globalResults,
        processed: globalResults.reduce(
          (total, pair) => total + pair.processed,
          0,
        ),
        ...summarizeRun(manual ? tenantResults : globalResults),
      });
      return {
        runId,
        finishedAt,
        results: tenantResults,
        ...summarizeRun(manual ? tenantResults : globalResults),
      };
    } catch (error) {
      if (runId) {
        try {
          await manager.query(
            'UPDATE exchange_rate_runs SET state = \'FAILED\', "finishedAt" = clock_timestamp(), ' +
              "\"failureReason\" = 'SYNC_ABORTED' WHERE id = $1 AND state = 'RUNNING'",
            [runId],
          );
        } catch {
          this.logger.error({ runId, reason: 'SYNC_STATE_UNAVAILABLE' });
        }
        this.logger.error({
          runId,
          reason: error instanceof Error ? error.name : 'SYNC_ABORTED',
        });
      }
      throw error;
    } finally {
      try {
        if (locked)
          await runner.query('SELECT pg_advisory_unlock($1)', [syncLock]);
      } catch {
        // Discard the session if unlock failed so a locked client never returns to the pool.
        await connection.end();
      } finally {
        await runner.release();
      }
    }
  }

  private async persist(
    manager: EntityManager,
    trigger: Trigger,
    runId: string,
    startedAt: Date,
    targets: Target[],
    needed: Map<PairKey, Pair>,
    observations: Observations,
  ) {
    const manual = 'userId' in trigger;
    const observedAt = new Date();
    const shared = new Map<
      PairKey,
      Awaited<ReturnType<ExchangeRateSyncService['storeReading']>>
    >();
    const globalResults: PairResult[] = [];
    for (const [pair, currencies] of needed) {
      const saved = await this.storeReading(
        manager,
        runId,
        pair,
        currencies,
        observations.get(pair),
        observedAt,
      );
      shared.set(pair, saved);
      globalResults.push(saved.result);
    }
    let tenantResults: PairResult[] = [];
    for (const { id } of targets) {
      if (manual) {
        await this.access.requireTenant(
          manager,
          trigger.userId,
          id,
          TenantPermission.CATALOGS_MANAGE,
          true,
        );
      } else {
        const active = await manager.query<unknown[]>(
          "SELECT id FROM tenants WHERE id = $1 AND status = 'ACTIVE' FOR NO KEY UPDATE",
          [id],
        );
        if (!active.length) continue;
      }
      // Currency availability and mode may have changed while the provider request was running.
      const settings = await this.settings(manager, id);
      if (!manual && settings.mode !== 'AUTOMATIC') continue;
      if (manual && !settings.pairs.length) {
        throw new ConflictException(
          'La configuración de sincronización cambió durante la consulta.',
        );
      }
      const available = await this.pairs(manager, id);
      const actor = manual ? trigger.userId : undefined;
      const results: PairResult[] = [];
      for (const pair of settings.pairs) {
        const currencies = available.get(pair);
        const value = shared.get(pair);
        if (!currencies?.eligible || !value) {
          results.push({
            pair,
            provider: providerByPair[pair],
            status: 'ERROR',
            queriedAt: observedAt,
            processed: 0,
            error: currencies?.eligible
              ? 'PAIR_CONFIGURATION_CHANGED'
              : 'CURRENCIES_DISABLED',
          });
        } else {
          results.push(
            await this.distribute(manager, id, actor, runId, currencies, value),
          );
        }
      }
      if (!results.length && !manual) continue;
      const finishedAt = new Date();
      await manager.query(
        'INSERT INTO tenant_exchange_rate_runs ("tenantId","runId","finishedAt",results) VALUES ($1,$2,$3,$4)',
        [id, runId, finishedAt, JSON.stringify(results)],
      );
      await this.audit.log(
        id,
        actor,
        'EXCHANGE_RATE_SYNC_EXECUTED',
        'exchange_rate_run',
        runId,
        {
          trigger: manual ? 'USER' : systemActor,
          startedAt,
          finishedAt,
          results,
          ...summarizeRun(results),
        },
        manager,
      );
      if (manual) tenantResults = results;
    }
    const finishedAt = new Date();
    await manager.query(
      'UPDATE exchange_rate_runs SET results = $2, "finishedAt" = $3, state = \'COMPLETED\' WHERE id = $1',
      [runId, JSON.stringify(globalResults), finishedAt],
    );
    return { finishedAt, globalResults, tenantResults };
  }

  private async storeReading(
    manager: EntityManager,
    runId: string,
    pair: PairKey,
    currencies: Pair,
    observed: Observation | undefined,
    finishedAt: Date,
  ) {
    const provider = providerByPair[pair];
    const base = { pair, provider };
    const value =
      observed && 'reading' in observed ? observed.reading : undefined;
    if (!value) {
      const result: PairResult = {
        ...base,
        status: 'ERROR',
        queriedAt: finishedAt,
        processed: 0,
        error:
          observed && 'error' in observed ? observed.error : 'INVALID_RESPONSE',
      };
      return { result };
    }
    const { sourceCurrencyId, targetCurrencyId } = currencies;
    const key = [
      provider,
      sourceCurrencyId,
      targetCurrencyId,
      value.effectiveAt,
    ];
    const [previous] = await manager.query<
      Array<{ id: string; rate: string; capturedAt: Date }>
    >(
      'SELECT id, rate, "capturedAt" FROM exchange_rate_readings ' +
        'WHERE provider = $1 AND "sourceCurrencyId" = $2 AND "targetCurrencyId" = $3 AND "effectiveAt" = $4 ' +
        'ORDER BY revision DESC LIMIT 1',
      key,
    );
    let readingId = previous?.id;
    const changed = !previous || normalizeRate(previous.rate) !== value.rate;
    if (changed) {
      [{ id: readingId }] = await manager.query<Array<{ id: string }>>(
        'INSERT INTO exchange_rate_readings (provider,"sourceCurrencyId","targetCurrencyId","effectiveAt",' +
          '"runId",rate,"capturedAt","sourceReference",metadata) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id',
        [
          ...key,
          runId,
          value.rate,
          value.capturedAt,
          value.sourceReference,
          JSON.stringify(value.metadata),
        ],
      );
    }
    const result: PairResult = {
      ...base,
      status: changed ? 'UPDATED' : 'UNCHANGED',
      queriedAt: value.capturedAt,
      processed:
        typeof value.metadata.validPrices === 'number'
          ? value.metadata.validPrices
          : 1,
    };
    return { result, readingId, correction: changed && !!previous };
  }

  private async distribute(
    manager: EntityManager,
    tenantId: string,
    actor: string | undefined,
    runId: string,
    currencies: Pair,
    value: Awaited<ReturnType<ExchangeRateSyncService['storeReading']>>,
  ): Promise<PairResult> {
    const { readingId, correction, result } = value;
    if (!readingId) return result;
    const [inserted] = await manager.query<Array<{ id: string }>>(
      'INSERT INTO tenant_exchange_rates ("tenantId","sourceCurrencyId","targetCurrencyId",provider,"captureMethod",' +
        'rate,"effectiveAt","capturedAt","sourceReference","readingId") ' +
        'SELECT $1,"sourceCurrencyId","targetCurrencyId",provider,\'AUTOMATIC\',rate,"effectiveAt","capturedAt","sourceReference",id ' +
        'FROM exchange_rate_readings WHERE id = $2 ON CONFLICT ("tenantId","readingId") DO NOTHING RETURNING id',
      [tenantId, readingId],
    );
    if (inserted)
      await this.audit.log(
        tenantId,
        actor,
        correction
          ? 'EXCHANGE_RATE_PROVIDER_CORRECTED'
          : 'EXCHANGE_RATE_IMPORTED',
        'exchange_rate',
        inserted.id,
        {
          ...currencies,
          pair: result.pair,
          provider: result.provider,
          readingId,
          runId,
          process: actor ? undefined : systemActor,
        },
        manager,
      );
    return { ...result, status: inserted ? 'UPDATED' : 'UNCHANGED' };
  }
}
