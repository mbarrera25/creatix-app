import { ConfigService } from '@nestjs/config';
import {
  BinanceRateProvider,
  BcvRateProvider,
  ExchangeRateProviders,
  parseBcv,
  parseBinance,
} from './exchange-rate.providers';

const captured = new Date('2026-12-15T02:34:00Z');
const url = 'https://example.test/';
const bcv = (value = '1.234,56780001', date = '2026-12-16T00:00:00-04:00') =>
  '<div id="euro"><span>EUR</span><strong>55,30</strong></div>' +
  '<div id="dolar"><span>USD</span><strong>' +
  value +
  '</strong></div>' +
  '<div>Fecha Valor: <span property="dc:date" content="' +
  date +
  '">16 diciembre</span></div>' +
  '<span content="2020-01-01T00:00:00-04:00">otro indicador</span>';

describe('Adaptadores de tasas de cambio', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('normaliza miles y conserva ocho decimales con la vigencia publicada del BCV', () => {
    expect(parseBcv(bcv(), 'USD/VES', captured, url)).toEqual({
      reading: {
        rate: '1234.56780001',
        capturedAt: captured,
        effectiveAt: new Date('2026-12-16T04:00:00Z'),
        sourceReference: url + '#dolar',
        metadata: {
          reference: 'dolar',
          published: '2026-12-16T00:00:00-04:00',
        },
      },
    });
    expect(parseBcv(bcv(), 'EUR/VES', captured, url)).toMatchObject({
      reading: { rate: '55.3' },
    });
  });

  it.each(['', '2026-02-30T00:00:00-04:00', '2026-12-16T00:00:00+00:00'])(
    'rechaza la vigencia BCV ausente o inválida (%s)',
    (date) => {
      expect(parseBcv(bcv('3,00', date), 'USD/VES', captured, url)).toEqual({
        error: 'INVALID_EFFECTIVE_DATE',
      });
    },
  );

  it.each(['0,0000', '13.34,56', '1e9', '0,000000001'])(
    'aísla una tasa BCV inválida (%s)',
    (value) => {
      expect(parseBcv(bcv(value), 'USD/VES', captured, url)).toEqual({
        error: 'INVALID_RATE',
      });
      expect(parseBcv(bcv(value), 'EUR/VES', captured, url)).toMatchObject({
        reading: { rate: '55.3' },
      });
    },
  );

  it('rechaza la moneda ausente y bloques inconsistentes', () => {
    expect(
      parseBcv(
        bcv().replace('id="dolar"', 'id="otra"'),
        'USD/VES',
        captured,
        url,
      ),
    ).toEqual({ error: 'INVALID_CURRENCY_BLOCK' });
    expect(
      parseBcv(bcv().replace('>USD<', '>COP<'), 'USD/VES', captured, url),
    ).toEqual({ error: 'INVALID_RATE' });
  });

  it.each([
    [['12', '10', '11'], '11'],
    [['10.000000008', '9.000000001'], '9.5'],
    [
      ['9007199254740993.00000001', '9007199254740993.00000002'],
      '9007199254740993.00000002',
    ],
  ])('calcula la mediana exacta de %j', (prices, rate) => {
    expect(
      parseBinance(
        { data: prices.map((price) => ({ adv: { price } })) },
        captured,
        url,
      ),
    ).toMatchObject({
      reading: {
        rate,
        effectiveAt: new Date('2026-12-14T04:00:00Z'),
        metadata: {
          validPrices: prices.length,
          rows: 20,
          page: 1,
          tradeType: 'SELL',
        },
      },
    });
  });

  it('descarta precios inválidos y distingue muestra vacía y respuesta fallida', () => {
    const data = [
      null,
      {},
      { adv: { price: null } },
      ...['NaN', 'Infinity', '-1', '0', '1e3'].map((price) => ({
        adv: { price },
      })),
      { adv: { price: '300', fiatUnit: 'USD' } },
    ];
    expect(parseBinance({ data }, captured, url)).toEqual({
      error: 'NO_VALID_PRICES',
    });
    expect(parseBinance({ success: false, data }, captured, url)).toEqual({
      error: 'INVALID_RESPONSE',
    });
    expect(
      parseBinance(
        { data: [...data, { adv: { price: '45.123' } }] },
        captured,
        url,
      ),
    ).toMatchObject({
      reading: { rate: '45.123', metadata: { validPrices: 1 } },
    });
    expect(
      parseBinance(
        { data: [{ adv: { price: '0.000000001' } }] },
        captured,
        url,
      ),
    ).toEqual({ error: 'MEDIAN_OUT_OF_RANGE' });
  });

  it('limita HTTPS a 15 segundos, realiza un único GET BCV y conserva el resultado de Binance', async () => {
    const config = new ConfigService({
      EXCHANGE_RATES_BINANCE_URL:
        'https://p2p.binance.com/private-route?fixture=1',
    });
    const providers = new ExchangeRateProviders(
      new BcvRateProvider(config),
      new BinanceRateProvider(config),
    );
    jest.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
      expect(ms).toBe(15_000);
      const controller = new AbortController();
      // Model the timeout signal deterministically without waiting on the real clock.
      Object.defineProperty(controller.signal, 'aborted', { get: () => true });
      return controller.signal;
    });
    const fetch = jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation((input, init) => {
        if (input instanceof URL && input.hostname === 'www.bcv.org.ve')
          return Promise.reject(new DOMException('Timeout', 'TimeoutError'));
        expect(input).toEqual(
          new URL('https://p2p.binance.com/private-route?fixture=1'),
        );
        expect(init).toMatchObject({ method: 'POST', redirect: 'error' });
        expect(
          JSON.parse(typeof init?.body === 'string' ? init.body : '{}'),
        ).toEqual({
          asset: 'USDT',
          fiat: 'VES',
          tradeType: 'SELL',
          page: 1,
          rows: 20,
        });
        return Promise.resolve(
          new Response(
            '{"code":"000000","success":true,"data":[{"adv":{"price":9007199254740993.12345678}}]}',
          ),
        );
      });
    const result = await providers.read(['USD/VES', 'EUR/VES', 'USDT/VES']);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(result.get('USD/VES')).toEqual({ error: 'TIMEOUT' });
    expect(result.get('EUR/VES')).toEqual({ error: 'TIMEOUT' });
    expect(result.get('USDT/VES')).toMatchObject({
      reading: {
        rate: '9007199254740993.12345678',
        sourceReference:
          'https://p2p.binance.com/bapi/c2c/v2/friendly/c2c/adv/search',
      },
    });
  });
});
