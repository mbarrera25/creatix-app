/// <reference lib="es2023.intl" />
import { Pipe, PipeTransform } from '@angular/core';

const formatter = new Intl.NumberFormat('es-VE', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const formattedZero = formatter.format(0);

@Pipe({ name: 'exchangeRateDisplay' })
export class ExchangeRateDisplayPipe implements PipeTransform {
  transform(value: string): string | null {
    if (!/^\d+(?:\.\d+)?$/.test(value)) return null;

    const formatted = formatter.format(value as Intl.StringNumericLiteral);
    return formatted === formattedZero && /[1-9]/.test(value)
      ? formatted + ' (tasa positiva redondeada)'
      : formatted;
  }
}
