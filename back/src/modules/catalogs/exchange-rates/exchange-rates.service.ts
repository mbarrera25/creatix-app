import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { AuditService } from '../../tenants/audit.service';
import { TenantPermission } from '../../tenants/tenant-authorization.service';
import { CatalogAccessService } from '../catalog-access.service';
import { catalogPage } from '../catalog-page.dto';
import {
  CreateExchangeRateDto,
  ExchangeRateListDto,
  ResolveExchangeRateDto,
} from './exchange-rate.dto';
import { ExchangeRateSyncService } from './exchange-rate-sync.service';
import {
  CaptureMethod,
  decimalText,
  decimalUnits,
  divideRounded,
  normalizeRate,
  providerByPair,
  rateScale,
  Provider,
} from './exchange-rate.types';

type Rate = {
  id: string;
  sourceCurrencyId: string;
  targetCurrencyId: string;
  sourceCode: string;
  targetCode: string;
  provider: Provider;
  captureMethod: CaptureMethod;
  rate: string;
  effectiveAt: Date;
  capturedAt: Date;
  createdAt: Date;
  status: 'current' | 'scheduled' | 'historical';
  sourceReference: string | null;
  notes: string | null;
  createdBy: string | null;
  readingId: string | null;
  metadata: Record<string, string | number> | null;
};

const tenantRates = 'FROM tenant_exchange_rates WHERE "tenantId" = $1';
const current = 'ORDER BY "effectiveAt" DESC, revision DESC';
const stream =
  '"sourceCurrencyId", "targetCurrencyId", provider, "captureMethod"';
// Determine the active revision before applying the history filters.
const history =
  'WITH history AS (SELECT r.*, s.code AS "sourceCode", t.code AS "targetCode", ' +
  "CASE WHEN r.\"effectiveAt\" > $2 THEN 'scheduled' WHEN r.id = active.id THEN 'current' ELSE 'historical' END AS status " +
  'FROM tenant_exchange_rates r JOIN currencies s ON s.id = r."sourceCurrencyId" ' +
  'JOIN currencies t ON t.id = r."targetCurrencyId" LEFT JOIN (' +
  'SELECT DISTINCT ON (' +
  stream +
  ') id ' +
  tenantRates +
  ' AND "effectiveAt" <= $2 ' +
  'ORDER BY ' +
  stream +
  ', "effectiveAt" DESC, revision DESC) active ON active.id = r.id WHERE r."tenantId" = $1) ';
const columns =
  'id, "sourceCurrencyId", "targetCurrencyId", "sourceCode", "targetCode", provider, "captureMethod", ' +
  'rate, "effectiveAt", "capturedAt", "createdAt", status, "sourceReference"';
const sortColumns: Record<string, string> = {
  effectiveAt: '"effectiveAt"',
  createdAt: '"createdAt"',
  rate: 'rate',
  pair: '"sourceCode" || \'/\' || "targetCode"',
};
type RateLeg = Pick<
  Rate,
  | 'id'
  | 'rate'
  | 'effectiveAt'
  | 'sourceCurrencyId'
  | 'targetCurrencyId'
  | 'provider'
  | 'captureMethod'
>;
type Resolution =
  | { status: 'unavailable' }
  | {
      status: 'available';
      rate: string;
      ratio: { numerator: string; denominator: string };
      references: Array<RateLeg & { inverted: boolean }>;
    };

@Injectable()
export class ExchangeRatesService {
  constructor(
    private readonly db: DataSource,
    private readonly access: CatalogAccessService,
    private readonly audit: AuditService,
    private readonly sync: ExchangeRateSyncService,
  ) {}

  async list(
    userId: string,
    tenantId: string | undefined,
    query: ExchangeRateListDto,
  ) {
    if (query.from && query.to && new Date(query.from) >= new Date(query.to)) {
      throw new BadRequestException(
        'El rango de vigencia debe tener un inicio anterior al fin.',
      );
    }
    return this.db.transaction('REPEATABLE READ', async (manager) => {
      const tenant = await this.access.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.CATALOGS_VIEW,
      );
      const values: unknown[] = [tenant.id, new Date()];
      const filters: string[] = [];
      for (const [value, expression] of [
        [query.sourceCurrencyId, '"sourceCurrencyId" = '],
        [query.targetCurrencyId, '"targetCurrencyId" = '],
        [query.provider, 'provider = '],
        [query.captureMethod, '"captureMethod" = '],
        [query.status, 'status = '],
        [query.from, '"effectiveAt" >= '],
        [query.to, '"effectiveAt" < '],
      ]) {
        if (value) filters.push(expression + '$' + values.push(value));
      }
      if (query.search) {
        const parameter = '$' + values.push(query.search);
        filters.push(
          "strpos(lower(\"sourceCode\" || '/' || \"targetCode\" || ' ' || provider || ' ' || " +
            'coalesce("sourceReference", \'\')), lower(' +
            parameter +
            ')) > 0',
        );
      }
      const where = filters.length ? ' WHERE ' + filters.join(' AND ') : '';
      const [{ total }] = await manager.query<Array<{ total: number }>>(
        history + 'SELECT count(*)::int AS total FROM history' + where,
        values,
      );
      const page = catalogPage(query, total);
      const descending = query.sort.startsWith('-');
      const sort = sortColumns[query.sort.replace(/^-/, '')];
      const limit = '$' + values.push(page.pageSize);
      const offset = '$' + values.push((page.page - 1) * page.pageSize);
      const items = await manager.query<Rate[]>(
        history +
          'SELECT ' +
          columns +
          ' FROM history' +
          where +
          ' ORDER BY ' +
          sort +
          (descending ? ' DESC' : ' ASC') +
          ', revision DESC LIMIT ' +
          limit +
          ' OFFSET ' +
          offset,
        values,
      );
      return { ...page, items: items.map(rateResponse) };
    });
  }

  async detail(userId: string, tenantId: string | undefined, id: string) {
    const tenant = await this.access.requireTenant(
      this.db.manager,
      userId,
      tenantId,
      TenantPermission.CATALOGS_VIEW,
    );
    const [rate] = await this.db.manager.query<Rate[]>(
      history +
        'SELECT ' +
        columns +
        ', notes, "createdBy", "readingId", ' +
        '(SELECT metadata FROM exchange_rate_readings WHERE id = h."readingId") AS metadata ' +
        'FROM history h WHERE h.id = $3',
      [tenant.id, new Date(), id],
    );
    if (!rate) throw new NotFoundException('Tasa de cambio no disponible.');
    return rateResponse(rate);
  }

  async create(
    userId: string,
    tenantId: string | undefined,
    input: CreateExchangeRateDto,
  ) {
    const rate = normalizeRate(input.rate);
    if (!rate)
      throw new BadRequestException(
        'La tasa debe ser positiva y tener hasta ocho decimales.',
      );
    const source = input.sourceCurrencyId.toLowerCase();
    const target = input.targetCurrencyId.toLowerCase();
    if (source === target)
      throw new BadRequestException('Selecciona monedas diferentes.');
    const effectiveAt = new Date(input.effectiveAt);
    if (!Number.isFinite(+effectiveAt) || +effectiveAt < -62_135_596_800_000) {
      throw new BadRequestException('Fecha de vigencia inválida.');
    }
    const id = await this.db.transaction(async (manager) => {
      const tenant = await this.access.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.CATALOGS_MANAGE,
        true,
      );
      const [{ count }] = await manager.query<Array<{ count: number }>>(
        'SELECT count(*)::int AS count FROM tenant_currencies tc JOIN currencies c ON c.id = tc."currencyId" ' +
          'WHERE tc."tenantId" = $1 AND c.id = ANY($2) AND tc.enabled AND c."isActive"',
        [tenant.id, [source, target]],
      );
      if (count !== 2)
        throw new BadRequestException(
          'Ambas monedas deben estar habilitadas en la empresa.',
        );
      const notes = input.notes?.trim() || null;
      const sourceReference = input.sourceReference?.trim() || null;
      const [saved] = await manager.query<Array<{ id: string }>>(
        'INSERT INTO tenant_exchange_rates ("tenantId","sourceCurrencyId","targetCurrencyId",provider,"captureMethod",' +
          'rate,"effectiveAt","capturedAt","sourceReference",notes,"createdBy") ' +
          "VALUES ($1,$2,$3,$4,'MANUAL',$5,$6,clock_timestamp(),$7,$8,$9) RETURNING id",
        [
          tenant.id,
          source,
          target,
          input.provider,
          rate,
          effectiveAt,
          sourceReference,
          notes,
          userId,
        ],
      );
      await this.audit.log(
        tenant.id,
        userId,
        'EXCHANGE_RATE_CREATED',
        'exchange_rate',
        saved.id,
        {
          sourceCurrencyId: source,
          targetCurrencyId: target,
          provider: input.provider,
          captureMethod: 'MANUAL',
          rate,
          effectiveAt,
          sourceReference,
        },
        manager,
      );
      return saved.id;
    });
    return { id };
  }

  async indicators(userId: string, tenantId: string | undefined) {
    const tenant = await this.access.requireTenant(
      this.db.manager,
      userId,
      tenantId,
      TenantPermission.CATALOGS_VIEW,
    );
    const [config, currencies, counts] = await Promise.all([
      this.sync.configuration(userId, tenant.id),
      this.db.manager.query<
        Array<{ id: string; code: string; name: string; enabled: boolean }>
      >(
        'SELECT c.id, c.code, c.name, tc.enabled AND c."isActive" AS enabled ' +
          'FROM tenant_currencies tc JOIN currencies c ON c.id = tc."currencyId" WHERE tc."tenantId" = $1 ORDER BY c.code',
        [tenant.id],
      ),
      this.db.manager.query<Array<{ count: number }>>(
        'SELECT count(DISTINCT ("sourceCurrencyId","targetCurrencyId"))::int AS count ' +
          tenantRates +
          ' AND "effectiveAt" <= $2',
        [tenant.id, new Date()],
      ),
    ]);
    const now = new Date();
    const currentRates = await Promise.all(
      config.pairs.map(async (pair) => {
        if (!pair.sourceCurrencyId || !pair.targetCurrencyId)
          return { ...pair, rate: null };
        const [rate] = await this.db.manager.query<Rate[]>(
          'SELECT id, rate, "effectiveAt", "capturedAt" ' +
            tenantRates +
            ' AND "sourceCurrencyId" = $2 AND "targetCurrencyId" = $3 AND provider = $4 ' +
            'AND "captureMethod" = \'AUTOMATIC\' AND "effectiveAt" <= $5 ' +
            current +
            ' LIMIT 1',
          [
            tenant.id,
            pair.sourceCurrencyId,
            pair.targetCurrencyId,
            providerByPair[pair.key],
            now,
          ],
        );
        return { ...pair, rate: rate ? rateResponse(rate) : null };
      }),
    );
    return {
      mode: config.mode,
      lastRun: config.lastRun,
      currentPairs: counts[0].count,
      currentRates,
      currencies,
    };
  }

  async resolveRequest(
    userId: string,
    tenantId: string | undefined,
    query: ResolveExchangeRateDto,
  ) {
    const tenant = await this.access.requireTenant(
      this.db.manager,
      userId,
      tenantId,
      TenantPermission.CATALOGS_VIEW,
    );
    return this.resolve(tenant.id, query);
  }

  // Internal callers may pass their transaction manager to pin lookups to the operation snapshot.
  async resolve(
    tenantId: string,
    query: ResolveExchangeRateDto,
    manager?: EntityManager,
  ): Promise<Resolution> {
    if (!manager)
      return this.db.transaction('REPEATABLE READ', (snapshot) =>
        this.resolve(tenantId, query, snapshot),
      );
    const source = query.sourceCurrencyId.toLowerCase();
    const target = query.targetCurrencyId.toLowerCase();
    const at = query.at ? new Date(query.at) : new Date();
    const allowed = await manager.query<unknown[]>(
      'SELECT 1 FROM tenant_currencies WHERE "tenantId" = $1 AND "currencyId" = ANY($2)',
      [tenantId, [...new Set([source, target])]],
    );
    if (allowed.length !== (source === target ? 1 : 2))
      return { status: 'unavailable' };
    if (source === target)
      return {
        status: 'available',
        rate: '1',
        ratio: { numerator: '1', denominator: '1' },
        references: [],
      };
    if (!query.provider || !query.captureMethod || !Number.isFinite(+at)) {
      throw new BadRequestException(
        'Especifica una fuente, un método de captura y una fecha válidos.',
      );
    }
    const find = async (from: string, to: string, inverted: boolean) => {
      const [leg] = await manager.query<RateLeg[]>(
        'SELECT id, rate, "effectiveAt", "sourceCurrencyId", "targetCurrencyId", provider, "captureMethod" ' +
          tenantRates +
          ' AND "sourceCurrencyId" = $2 AND "targetCurrencyId" = $3 AND "effectiveAt" <= $4 ' +
          'AND provider = $5 AND "captureMethod" = $6 ' +
          current +
          ' LIMIT 1',
        [tenantId, from, to, at, query.provider, query.captureMethod],
      );
      return leg && { ...rateResponse(leg), inverted };
    };
    const strategy = query.strategy ?? 'direct';
    let references: Array<RateLeg & { inverted: boolean }>;
    if (strategy === 'cross') {
      const pivot = query.pivotCurrencyId?.toLowerCase();
      if (!pivot || pivot === source || pivot === target) {
        throw new BadRequestException(
          'Selecciona una tercera moneda para el cruce.',
        );
      }
      const [first, second] = await Promise.all([
        (async () =>
          (await find(source, pivot, false)) ??
          (await find(pivot, source, true)))(),
        (async () =>
          (await find(pivot, target, false)) ??
          (await find(target, pivot, true)))(),
      ]);
      if (!first || !second) return { status: 'unavailable' };
      references = [first, second];
    } else {
      const leg =
        strategy === 'inverse'
          ? await find(target, source, true)
          : await find(source, target, false);
      if (!leg) return { status: 'unavailable' };
      references = [leg];
    }
    let numerator = 1n;
    let denominator = 1n;
    for (const { rate, inverted } of references) {
      const units = decimalUnits(rate);
      numerator *= inverted ? rateScale : units;
      denominator *= inverted ? units : rateScale;
    }
    const precision = 60;
    return {
      status: 'available',
      rate: decimalText(
        divideRounded(numerator * 10n ** BigInt(precision), denominator),
        precision,
      ),
      ratio: {
        numerator: numerator.toString(),
        denominator: denominator.toString(),
      },
      references,
    };
  }

  convertAmount(
    amount: string,
    ratio: { numerator: string; denominator: string },
    targetPrecision: number,
  ) {
    const inputPrecision = amount.split('.')[1]?.length ?? 0;
    const inputScale = 10n ** BigInt(inputPrecision);
    const unsignedAmount = amount.replace(/^-/, '');
    const converted = divideRounded(
      decimalUnits(unsignedAmount, inputPrecision) *
        BigInt(ratio.numerator) *
        10n ** BigInt(targetPrecision),
      inputScale * BigInt(ratio.denominator),
    );
    return (
      (amount.startsWith('-') && converted > 0n ? '-' : '') +
      decimalText(converted, targetPrecision)
    );
  }
}

function rateResponse<T extends { rate: string }>(rate: T): T {
  return { ...rate, rate: normalizeRate(rate.rate) ?? rate.rate };
}
