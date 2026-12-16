import { BadRequestException } from '@nestjs/common';

const QUANTITY_SCALE = 4;
const MONEY_SCALE = 2;
const DIMENSION_SCALE = 2;
const RATE_SCALE = 8;
const QUANTITY_FACTOR = 10n ** BigInt(QUANTITY_SCALE);
const RATE_FACTOR = 10n ** BigInt(RATE_SCALE);

function parseScaledBigInt(
  raw: string | number,
  scale: number,
  fieldLabel: string,
): bigint {
  const text = String(raw).trim().replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(text)) {
    throw new BadRequestException(`${fieldLabel} debe ser un número válido`);
  }
  const negative = text.startsWith('-');
  const unsigned = negative ? text.slice(1) : text;
  const [intPart, fracPart = ''] = unsigned.split('.');
  if (fracPart.length > scale) {
    throw new BadRequestException(
      `${fieldLabel} admite como máximo ${scale} decimales`,
    );
  }
  const padded = fracPart.padEnd(scale, '0');
  const value = BigInt(intPart + padded);
  return negative ? -value : value;
}

export function formatScaledBigInt(value: bigint, scale: number): string {
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const factor = 10n ** BigInt(scale);
  const intPart = abs / factor;
  const fracPart = (abs % factor).toString().padStart(scale, '0');
  return `${negative ? '-' : ''}${intPart.toString()}.${fracPart}`;
}

export function parsePositiveQuantity(raw: string | number): {
  scaled: bigint;
  formatted: string;
} {
  const scaled = parseScaledBigInt(raw, QUANTITY_SCALE, 'La cantidad');
  if (scaled <= 0n) {
    throw new BadRequestException('La cantidad debe ser mayor que cero');
  }
  return { scaled, formatted: formatScaledBigInt(scaled, QUANTITY_SCALE) };
}

export function parseNonNegativeMoney(
  raw: string | number,
  fieldLabel = 'El importe',
): { scaled: bigint; formatted: string } {
  const scaled = parseScaledBigInt(raw, MONEY_SCALE, fieldLabel);
  if (scaled < 0n) {
    throw new BadRequestException(`${fieldLabel} no puede ser negativo`);
  }
  return { scaled, formatted: formatScaledBigInt(scaled, MONEY_SCALE) };
}

export function parsePositiveDimensionCm(
  raw: string | number,
  fieldLabel = 'La medida en cm',
): { scaled: bigint; formatted: string } {
  const scaled = parseScaledBigInt(raw, DIMENSION_SCALE, fieldLabel);
  if (scaled <= 0n) {
    throw new BadRequestException(`${fieldLabel} debe ser mayor que cero`);
  }
  if (scaled > 100000n) {
    throw new BadRequestException(`${fieldLabel} supera el límite permitido`);
  }
  return { scaled, formatted: formatScaledBigInt(scaled, DIMENSION_SCALE) };
}

export function parsePositiveExchangeRate(
  raw: string | number,
  fieldLabel = 'La tasa de cambio',
): { scaled: bigint; formatted: string } {
  const scaled = parseScaledBigInt(raw, RATE_SCALE, fieldLabel);
  if (scaled <= 0n) {
    throw new BadRequestException(`${fieldLabel} debe ser mayor que cero`);
  }
  return { scaled, formatted: formatScaledBigInt(scaled, RATE_SCALE) };
}

/**
 * Multiplies quantity (scale 4) by unitPrice (scale 2) and rounds half-up to scale 2,
 * then subtracts optional line discount (scale 2).
 */
export function computeLineSubtotal(
  quantity: string | number,
  unitPrice: string | number,
  lineDiscount: string | number = '0.00',
): {
  quantityFormatted: string;
  unitPriceFormatted: string;
  grossScaled: bigint;
  grossFormatted: string;
  discountScaled: bigint;
  discountFormatted: string;
  subtotalScaled: bigint;
  subtotalFormatted: string;
} {
  const qty = parsePositiveQuantity(quantity);
  const price = parseNonNegativeMoney(unitPrice, 'El precio unitario');
  const discount = parseNonNegativeMoney(lineDiscount, 'El descuento de línea');

  const rawProduct = qty.scaled * price.scaled; // scale 6
  const half = QUANTITY_FACTOR / 2n;
  const grossScaled = (rawProduct + half) / QUANTITY_FACTOR; // scale 2, half-up

  if (discount.scaled > grossScaled) {
    throw new BadRequestException(
      'El descuento de la línea no puede superar su subtotal',
    );
  }

  const subtotalScaled = grossScaled - discount.scaled;
  return {
    quantityFormatted: qty.formatted,
    unitPriceFormatted: price.formatted,
    grossScaled,
    grossFormatted: formatScaledBigInt(grossScaled, MONEY_SCALE),
    discountScaled: discount.scaled,
    discountFormatted: discount.formatted,
    subtotalScaled,
    subtotalFormatted: formatScaledBigInt(subtotalScaled, MONEY_SCALE),
  };
}

export function computeOrderPricing(
  lines: {
    grossScaled: bigint;
    discountScaled: bigint;
    subtotalScaled: bigint;
  }[],
  orderDiscountRaw: string | number = '0.00',
  paidAmountRaw: string | number = '0.00',
): {
  subtotalGrossScaled: bigint;
  subtotalGrossFormatted: string;
  lineDiscountsScaled: bigint;
  lineDiscountsFormatted: string;
  orderDiscountScaled: bigint;
  orderDiscountFormatted: string;
  totalDiscountScaled: bigint;
  totalDiscountFormatted: string;
  totalScaled: bigint;
  totalFormatted: string;
  balanceScaled: bigint;
  balanceFormatted: string;
} {
  const subtotalGrossScaled = sumMoneyScaled(lines.map((l) => l.grossScaled));
  const lineDiscountsScaled = sumMoneyScaled(
    lines.map((l) => l.discountScaled),
  );
  const netAfterLinesScaled = sumMoneyScaled(
    lines.map((l) => l.subtotalScaled),
  );
  const orderDiscount = parseNonNegativeMoney(
    orderDiscountRaw,
    'El descuento general del pedido',
  );

  if (orderDiscount.scaled > netAfterLinesScaled) {
    throw new BadRequestException(
      'El descuento general del pedido no puede superar el subtotal neto de las líneas',
    );
  }

  const totalDiscountScaled = lineDiscountsScaled + orderDiscount.scaled;
  const totalScaled = netAfterLinesScaled - orderDiscount.scaled;
  const paid = parseNonNegativeMoney(paidAmountRaw, 'El monto pagado');
  const balanceScaled =
    totalScaled > paid.scaled ? totalScaled - paid.scaled : 0n;

  return {
    subtotalGrossScaled,
    subtotalGrossFormatted: formatMoney(subtotalGrossScaled),
    lineDiscountsScaled,
    lineDiscountsFormatted: formatMoney(lineDiscountsScaled),
    orderDiscountScaled: orderDiscount.scaled,
    orderDiscountFormatted: orderDiscount.formatted,
    totalDiscountScaled,
    totalDiscountFormatted: formatMoney(totalDiscountScaled),
    totalScaled,
    totalFormatted: formatMoney(totalScaled),
    balanceScaled,
    balanceFormatted: formatMoney(balanceScaled),
  };
}

export function convertMoneyByRate(
  amountScaled: bigint,
  rateString: string,
): string {
  const rate = parsePositiveExchangeRate(rateString);
  const raw = amountScaled * rate.scaled; // scale 2 + 8 = 10
  const half = RATE_FACTOR / 2n;
  const converted = (raw + half) / RATE_FACTOR; // scale 2, half-up
  return formatMoney(converted);
}

export function sumMoneyScaled(values: bigint[]): bigint {
  return values.reduce((acc, current) => acc + current, 0n);
}

export function formatMoney(scaled: bigint): string {
  return formatScaledBigInt(scaled, MONEY_SCALE);
}
