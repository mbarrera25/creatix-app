import { ClientDocumentType } from './client.entity';

export function collapseSpaces(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

export function normalizeOptionalText(
  value: string | null | undefined,
): string | null {
  if (value === undefined || value === null) return null;
  const cleaned = collapseSpaces(value);
  return cleaned.length > 0 ? cleaned : null;
}

export function normalizeMultilineOptionalText(
  value: string | null | undefined,
): string | null {
  if (value === undefined || value === null) return null;
  const cleaned = value.trim();
  return cleaned.length > 0 ? cleaned : null;
}

export function normalizeTextKey(value: string): string {
  return collapseSpaces(value)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();
}

export function normalizeDigits(
  value: string | null | undefined,
): string | null {
  if (!value) return null;
  const digits = value.replace(/\D+/g, '');
  return digits.length > 0 ? digits : null;
}

export function normalizeDocument(
  type: ClientDocumentType | null | undefined,
  number: string | null | undefined,
): string | null {
  const cleaned = normalizeOptionalText(number);
  if (!cleaned) return null;
  const alnum = cleaned.replace(/[^a-zA-Z0-9]+/g, '').toUpperCase();
  if (!alnum) return null;
  return type ? `${type}-${alnum}` : alnum;
}

export function formatDocumentDisplay(
  type: ClientDocumentType | null | undefined,
  number: string | null | undefined,
): string | null {
  const cleaned = normalizeOptionalText(number);
  if (!cleaned) return null;
  if (!type || type === ClientDocumentType.OTHER) return cleaned;
  const upper = cleaned.toUpperCase();
  if (upper.startsWith(`${type}-`)) return cleaned;
  return `${type}-${cleaned}`;
}

export function normalizeInstagram(
  value: string | null | undefined,
): string | null {
  const cleaned = normalizeOptionalText(value);
  if (!cleaned) return null;
  const handle = cleaned.replace(/^@+/, '').replace(/\s+/g, '');
  if (!handle) return null;
  return `@${handle}`;
}

export function normalizeEmail(
  value: string | null | undefined,
): string | null {
  const cleaned = normalizeOptionalText(value);
  return cleaned ? cleaned.toLowerCase() : null;
}
