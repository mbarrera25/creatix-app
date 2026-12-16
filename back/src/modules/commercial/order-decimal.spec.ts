import { BadRequestException } from '@nestjs/common';
import {
  computeLineSubtotal,
  computeOrderPricing,
  convertMoneyByRate,
  formatMoney,
  parseNonNegativeMoney,
  parsePositiveDimensionCm,
  parsePositiveExchangeRate,
  parsePositiveQuantity,
  sumMoneyScaled,
} from './order-decimal';

describe('order-decimal', () => {
  it('calcula subtotales de línea con aritmética decimal exacta y redondeo half-up', () => {
    const line = computeLineSubtotal('3', '12.35');
    expect(line.quantityFormatted).toBe('3.0000');
    expect(line.unitPriceFormatted).toBe('12.35');
    expect(line.grossFormatted).toBe('37.05');
    expect(line.subtotalFormatted).toBe('37.05');

    const fractional = computeLineSubtotal('1.5', '10.01');
    expect(fractional.subtotalFormatted).toBe('15.02'); // 15.015 -> 15.02 half-up

    const discounted = computeLineSubtotal('2', '25.00', '5.00');
    expect(discounted.grossFormatted).toBe('50.00');
    expect(discounted.subtotalFormatted).toBe('45.00');

    const total = sumMoneyScaled([
      line.subtotalScaled,
      discounted.subtotalScaled,
    ]);
    expect(formatMoney(total)).toBe('82.05');
  });

  it('calcula totales de pedido con descuentos por línea, descuento general y conversión de moneda', () => {
    const l1 = computeLineSubtotal('2', '20.00', '5.00'); // gross 40, disc 5, net 35
    const l2 = computeLineSubtotal('1', '15.00', '0.00'); // gross 15, disc 0, net 15
    const pricing = computeOrderPricing([l1, l2], '10.00', '0.00');

    expect(pricing.subtotalGrossFormatted).toBe('55.00');
    expect(pricing.lineDiscountsFormatted).toBe('5.00');
    expect(pricing.orderDiscountFormatted).toBe('10.00');
    expect(pricing.totalDiscountFormatted).toBe('15.00');
    expect(pricing.totalFormatted).toBe('40.00');
    expect(pricing.balanceFormatted).toBe('40.00');

    expect(convertMoneyByRate(pricing.totalScaled, '54.25000000')).toBe(
      '2170.00',
    );
  });

  it('rechaza cantidades, dimensiones, tasas o descuentos inválidos', () => {
    expect(() => parsePositiveQuantity('0')).toThrow(BadRequestException);
    expect(() => parsePositiveQuantity('-2')).toThrow(BadRequestException);
    expect(() => parseNonNegativeMoney('-0.01')).toThrow(BadRequestException);
    expect(() => parsePositiveDimensionCm('0')).toThrow(BadRequestException);
    expect(() => parsePositiveExchangeRate('0')).toThrow(BadRequestException);
    expect(() => computeLineSubtotal('1', '10.00', '10.01')).toThrow(
      BadRequestException,
    );
    const l1 = computeLineSubtotal('1', '20.00', '5.00'); // net 15
    expect(() => computeOrderPricing([l1], '15.01')).toThrow(
      BadRequestException,
    );
  });
});
