import { BadRequestException } from '@nestjs/common';

export const INVENTORY_DECIMAL_SCALE = 12;
const SCALE_FACTOR = 10n ** BigInt(INVENTORY_DECIMAL_SCALE);
const DECIMAL_PATTERN = /^(-)?(\d{1,18})(?:\.(\d{1,12}))?$/;

export function parseScaledDecimal(
  value: string,
  fieldLabel = 'cantidad',
): bigint {
  const trimmed = value.trim();
  const match = DECIMAL_PATTERN.exec(trimmed);
  if (!match) {
    throw new BadRequestException(
      `El valor de ${fieldLabel} no es un decimal exacto válido (hasta 18 enteros y 12 decimales).`,
    );
  }
  const [, sign, whole, fraction = ''] = match;
  const scaled =
    BigInt(whole) * SCALE_FACTOR +
    BigInt(fraction.padEnd(INVENTORY_DECIMAL_SCALE, '0'));
  return sign === '-' ? -scaled : scaled;
}

export function formatScaledDecimal(scaled: bigint): string {
  const negative = scaled < 0n;
  const abs = negative ? -scaled : scaled;
  const whole = abs / SCALE_FACTOR;
  const frac = (abs % SCALE_FACTOR)
    .toString()
    .padStart(INVENTORY_DECIMAL_SCALE, '0')
    .replace(/0+$/, '');
  const prefix = negative && abs !== 0n ? '-' : '';
  return frac
    ? `${prefix}${whole.toString()}.${frac}`
    : `${prefix}${whole.toString()}`;
}

export function normalizeDecimalString(
  value: string | number | null | undefined,
): string {
  if (value === null || value === undefined) return '0';
  return formatScaledDecimal(parseScaledDecimal(String(value)));
}

export function addDecimals(a: string, b: string): string {
  return formatScaledDecimal(parseScaledDecimal(a) + parseScaledDecimal(b));
}

export function subtractDecimals(a: string, b: string): string {
  return formatScaledDecimal(parseScaledDecimal(a) - parseScaledDecimal(b));
}

export function negateDecimal(value: string): string {
  return formatScaledDecimal(-parseScaledDecimal(value));
}

export function isZeroDecimal(value: string): boolean {
  return parseScaledDecimal(value) === 0n;
}

export function isIntegerDecimal(value: string): boolean {
  return parseScaledDecimal(value) % SCALE_FACTOR === 0n;
}

/**
 * Multiplica dos decimales de escala 12 sin redondeo.
 * Si el producto exacto requiere más de 12 decimales, retorna null para que el
 * llamador rechace la operación en lugar de redondear cantidades de inventario.
 */
export function multiplyDecimalsExact(a: string, b: string): string | null {
  const product = parseScaledDecimal(a) * parseScaledDecimal(b);
  if (product % SCALE_FACTOR !== 0n) return null;
  const scaled = product / SCALE_FACTOR;
  const abs = scaled < 0n ? -scaled : scaled;
  if (abs >= 10n ** 18n * SCALE_FACTOR) return null;
  return formatScaledDecimal(scaled);
}
