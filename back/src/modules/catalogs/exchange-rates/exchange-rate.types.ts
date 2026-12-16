export const providers = ['MANUAL', 'BCV', 'BINANCE_P2P', 'OTHER'] as const;
export const captureMethods = ['MANUAL', 'AUTOMATIC'] as const;
export const syncModes = ['MANUAL', 'AUTOMATIC'] as const;
export const pairKeys = ['USD/VES', 'EUR/VES', 'USDT/VES'] as const;
export type PairKey = (typeof pairKeys)[number];
export type Provider = (typeof providers)[number];
export type ExternalProvider = 'BCV' | 'BINANCE_P2P';
export type CaptureMethod = (typeof captureMethods)[number];
export type SyncMode = (typeof syncModes)[number];

export const providerByPair = {
  'USD/VES': 'BCV',
  'EUR/VES': 'BCV',
  'USDT/VES': 'BINANCE_P2P',
} as const satisfies Record<PairKey, ExternalProvider>;

export const ratePattern = /^\d{1,22}(?:\.\d{1,8})?$/;
export const instantPattern =
  /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?(?:Z|[+-]\d\d:\d\d)$/;
export const rateScale = 100_000_000n;

export function decimalUnits(value: string, precision = 8): bigint {
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole + fraction.padEnd(precision, '0'));
}

export function decimalText(units: bigint, precision = 8): string {
  const digits = units.toString().padStart(precision + 1, '0');
  if (!precision) return digits;
  const fraction = digits.slice(-precision).replace(/0+$/, '');
  return digits.slice(0, -precision) + (fraction ? '.' + fraction : '');
}

export function divideRounded(numerator: bigint, denominator: bigint): bigint {
  return (numerator + denominator / 2n) / denominator;
}

export function normalizeRate(value: string): string | undefined {
  if (!ratePattern.test(value)) return;
  const units = decimalUnits(value);
  if (units > 0n) return decimalText(units);
}

export const caracas = 'America/Caracas';
const caracasClock = new Intl.DateTimeFormat('en-CA', {
  timeZone: caracas,
  weekday: 'short',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function caracasTime(instant: Date) {
  const parts = new Map(
    caracasClock.formatToParts(instant).map(({ type, value }) => [type, value]),
  );
  return {
    day: parts.get('weekday'),
    date: [parts.get('year'), parts.get('month'), parts.get('day')].join('-'),
    time: [parts.get('hour'), parts.get('minute')].join(':'),
  };
}

export function caracasMidnight(instant: Date) {
  const { date } = caracasTime(instant);
  const utcMidnight = Date.parse(date + 'T00:00:00Z');
  const localHour = Number(
    caracasTime(new Date(utcMidnight + 12 * 3600_000)).time.slice(0, 2),
  );
  return new Date(utcMidnight + (12 - localHour) * 3600_000);
}

export type Reading = {
  rate: string;
  effectiveAt: Date;
  capturedAt: Date;
  sourceReference: string;
  metadata: Record<string, string | number>;
};
export type Observation = { reading: Reading } | { error: string };
export type Observations = Map<PairKey, Observation>;

export type PairResult = {
  pair: PairKey;
  provider: ExternalProvider;
  status: 'UPDATED' | 'UNCHANGED' | 'ERROR';
  error?: string;
  queriedAt: Date;
  processed: number;
};
