import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  caracasMidnight,
  decimalText,
  decimalUnits,
  divideRounded,
  instantPattern,
  normalizeRate,
  Observation,
  Observations,
  PairKey,
  providerByPair,
} from './exchange-rate.types';

const defaultBcv = 'https://www.bcv.org.ve/';
const defaultBinance =
  'https://p2p.binance.com/bapi/c2c/v2/friendly/c2c/adv/search';
const bcvReferences = { 'USD/VES': 'dolar', 'EUR/VES': 'euro' } as const;
const sample = {
  asset: 'USDT',
  fiat: 'VES',
  tradeType: 'SELL',
  page: 1,
  rows: 20,
} as const;

async function providerText(value: string, options?: RequestInit) {
  let url: URL;
  try {
    url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password)
      throw new Error();
  } catch {
    throw new Error('INVALID_PROVIDER_URL');
  }
  const signal = AbortSignal.timeout(15_000);
  try {
    const response = await fetch(url, {
      ...options,
      signal,
      redirect: 'error',
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error('HTTP_' + response.status);
    }
    const stream = response.body?.getReader();
    if (!stream) throw new Error('EMPTY_RESPONSE');
    let size = 0;
    const decoder = new TextDecoder();
    const chunks: string[] = [];
    for (;;) {
      const chunk = await stream.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > 2_000_000) {
        await stream.cancel();
        throw new Error('RESPONSE_TOO_LARGE');
      }
      chunks.push(decoder.decode(chunk.value, { stream: true }));
    }
    return chunks.join('') + decoder.decode();
  } catch (error) {
    if (signal.aborted) throw new Error('TIMEOUT');
    if (error instanceof TypeError) {
      const code = (error.cause as { code?: string } | undefined)?.code;
      if (code && /CERT|UNABLE_TO_VERIFY_LEAF_SIGNATURE/.test(code)) {
        throw new Error('TLS_CERTIFICATE_INVALID');
      }
      throw new Error('HTTPS_REQUEST_FAILED');
    }
    throw error;
  }
}

export function parseBcv(
  html: string,
  pair: keyof typeof bcvReferences,
  capturedAt: Date,
  url: string,
): Observation {
  const reference = bcvReferences[pair];
  const dateTags = [...html.matchAll(/Fecha\s+Valor\s*:\s*<span\b([^>]*)>/gi)];
  const published = dateTags[0]?.[1].match(
    /\bcontent\s*=\s*["']([^"']+)["']/i,
  )?.[1];
  if (
    dateTags.length !== 1 ||
    !published ||
    !instantPattern.test(published) ||
    !/^\d{4}-\d\d-\d\dT00:00:00(?:\.\d{1,3})?-04:00$/.test(published)
  ) {
    return { error: 'INVALID_EFFECTIVE_DATE' };
  }
  const effectiveAt = new Date(published);
  if (
    !Number.isFinite(+effectiveAt) ||
    effectiveAt.toISOString().slice(0, 10) !== published.slice(0, 10)
  ) {
    return { error: 'INVALID_EFFECTIVE_DATE' };
  }
  const blocks = [
    ...html.matchAll(/<div\b[^>]*\sid\s*=\s*["']([^"']+)["'][^>]*>/gi),
  ].filter((match) => match[1] === reference);
  if (blocks.length !== 1) return { error: 'INVALID_CURRENCY_BLOCK' };
  const after = html.slice(blocks[0].index + blocks[0][0].length);
  const nextId = after.search(/<[^>]+\sid\s*=/i);
  const block = (nextId < 0 ? after : after.slice(0, nextId)).split(
    /Fecha\s+Valor/i,
  )[0];
  const values = [
    ...block.matchAll(/<strong\b[^>]*>\s*([^<]+?)\s*<\/strong>/gi),
  ];
  const raw = values[0]?.[1];
  const code = pair.split('/')[0];
  if (
    values.length !== 1 ||
    !new RegExp('\\b' + code + '\\b').test(block) ||
    !raw ||
    !/^(?:\d+|\d{1,3}(?:\.\d{3})+),\d{1,8}$/.test(raw)
  ) {
    return { error: 'INVALID_RATE' };
  }
  const rate = normalizeRate(raw.replace(/\./g, '').replace(',', '.'));
  if (!rate) return { error: 'INVALID_RATE' };
  return {
    reading: {
      rate,
      effectiveAt,
      capturedAt,
      sourceReference: url + '#' + reference,
      metadata: { reference, published },
    },
  };
}

type Advertisement = {
  adv?: { price?: unknown; asset?: unknown; fiatUnit?: unknown };
};

export function parseBinance(
  body: unknown,
  capturedAt: Date,
  url: string,
): Observation {
  const response = body as {
    success?: unknown;
    code?: unknown;
    data?: Advertisement[];
  } | null;
  if (
    response?.success === false ||
    (response?.code != null && response.code !== '000000') ||
    !Array.isArray(response?.data) ||
    response.data.length > sample.rows
  ) {
    return { error: 'INVALID_RESPONSE' };
  }
  const exactPrecision = 30;
  const prices = response.data.flatMap((entry) => {
    const adv = entry?.adv;
    const price = adv?.price;
    if (
      (adv?.asset != null && adv.asset !== sample.asset) ||
      (adv?.fiatUnit != null && adv.fiatUnit !== sample.fiat) ||
      typeof price !== 'string' ||
      !/^\d{1,22}(?:\.\d{1,30})?$/.test(price)
    )
      return [];
    const units = decimalUnits(price, exactPrecision);
    return units > 0n ? [units] : [];
  });
  if (!prices.length) return { error: 'NO_VALID_PRICES' };
  prices.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const middle = Math.floor(prices.length / 2);
  const sum = prices[middle] + prices[Math.floor((prices.length - 1) / 2)];
  const rate = normalizeRate(
    decimalText(divideRounded(sum, 2n * 10n ** BigInt(exactPrecision - 8))),
  );
  if (!rate) return { error: 'MEDIAN_OUT_OF_RANGE' };
  return {
    reading: {
      rate,
      capturedAt,
      effectiveAt: caracasMidnight(capturedAt),
      sourceReference: url,
      metadata: {
        ...sample,
        validPrices: prices.length,
        reference: 'P2P_MARKET',
      },
    },
  };
}

@Injectable()
export class BcvRateProvider {
  constructor(private readonly config: ConfigService) {}

  async read(pairs: Array<keyof typeof bcvReferences>): Promise<Observations> {
    const url = this.config.get<string>('EXCHANGE_RATES_BCV_URL', defaultBcv);
    const html = await providerText(url);
    const capturedAt = new Date();
    return new Map(
      pairs.map((pair) => [pair, parseBcv(html, pair, capturedAt, defaultBcv)]),
    );
  }
}

@Injectable()
export class BinanceRateProvider {
  constructor(private readonly config: ConfigService) {}

  async read(): Promise<Observations> {
    const url = this.config.get<string>(
      'EXCHANGE_RATES_BINANCE_URL',
      defaultBinance,
    );
    const body = await providerText(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sample),
    });
    let parsed: unknown;
    try {
      parsed = JSON.parse(
        body,
        (key, value: unknown, context?: { source: string }): unknown =>
          key === 'price' && typeof value === 'number'
            ? context?.source
            : value,
      );
    } catch {
      return new Map([['USDT/VES', { error: 'INVALID_RESPONSE' }]]);
    }
    return new Map([
      ['USDT/VES', parseBinance(parsed, new Date(), defaultBinance)],
    ]);
  }
}

@Injectable()
export class ExchangeRateProviders {
  constructor(
    private readonly bcv: BcvRateProvider,
    private readonly binance: BinanceRateProvider,
  ) {}

  async read(pairs: PairKey[]) {
    const bcvPairs = pairs.filter(
      (pair): pair is keyof typeof bcvReferences =>
        providerByPair[pair] === 'BCV',
    );
    const binancePairs = pairs.filter(
      (pair) => providerByPair[pair] === 'BINANCE_P2P',
    );
    const requests = await Promise.all([
      this.tryRead(bcvPairs, () => this.bcv.read(bcvPairs)),
      this.tryRead(binancePairs, () => this.binance.read()),
    ]);
    return new Map(requests.flatMap((result) => [...result]));
  }

  private async tryRead(
    pairs: PairKey[],
    read: () => Promise<Observations>,
  ): Promise<Observations> {
    if (!pairs.length) return new Map();
    try {
      return await read();
    } catch (error) {
      const reason =
        error instanceof Error && /^[A-Z0-9_]+$/.test(error.message)
          ? error.message
          : 'PROVIDER_ERROR';
      return new Map(pairs.map((pair) => [pair, { error: reason }]));
    }
  }
}
