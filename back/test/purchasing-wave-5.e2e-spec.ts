import { Currency } from '../src/modules/catalogs/currency.entity';
import { TenantCurrency } from '../src/modules/catalogs/tenant-currency.entity';
import { Client } from '../src/modules/commercial/client.entity';
import {
  Order,
  OrderPaymentStatus,
  OrderProductionStatus,
  OrderStatus,
} from '../src/modules/commercial/order.entity';
import {
  OrderCostItemDto,
  OrderProfitabilityDto,
} from '../src/modules/purchasing/order-cost.dto';
import {
  OrderCostClass,
  OrderCostPrecision,
  OrderCostType,
} from '../src/modules/purchasing/order-cost.entity';
import { Branch } from '../src/modules/tenants/branch.entity';
import { Tenant } from '../src/modules/tenants/tenant.entity';
import { bodyOf, openCatalogTestContext } from './support/catalog-test-context';

describe('Sprint 6 Ola 5 — Rentabilidad individual por pedido (CREAT-64)', () => {
  let ctx: Awaited<ReturnType<typeof openCatalogTestContext>>;

  let branchId: string;
  let clientId: string;
  let eurId: string;
  let usdId: string;
  let vesId: string;
  let copId: string;

  const makeOrder = async (params: {
    orderNumber: string;
    totalAmount: string;
    paidAmount: string;
    balanceAmount: string;
    baseTotalAmount: string;
  }) => {
    const order = await ctx.db.getRepository(Order).save(
      ctx.db.getRepository(Order).create({
        tenantId: ctx.tenantId,
        orderNumber: params.orderNumber,
        clientId,
        branchId,
        currencyId: eurId,
        currencyCode: 'EUR',
        orderDate: '2026-12-18',
        status: OrderStatus.CONFIRMED,
        paymentStatus:
          Number(params.paidAmount) <= 0
            ? OrderPaymentStatus.UNPAID
            : Number(params.balanceAmount) > 0
              ? OrderPaymentStatus.PARTIAL
              : OrderPaymentStatus.PAID,
        productionStatus: OrderProductionStatus.IN_PRODUCTION,
        subtotalAmount: params.totalAmount,
        lineDiscountsTotal: '0.00',
        orderDiscountAmount: '0.00',
        discountAmount: '0.00',
        totalAmount: params.totalAmount,
        paidAmount: params.paidAmount,
        balanceAmount: params.balanceAmount,
        baseCurrencyId: vesId,
        baseCurrencyCode: 'VES',
        exchangeRateValue: '100.00000000',
        exchangeRateSource: 'BCV_MANUAL',
        baseTotalAmount: params.baseTotalAmount,
        deliverySnapshot: {
          clientId,
          clientName: 'Camila Rojas',
          clientWhatsapp: null,
          clientPhone: null,
          addressId: null,
          addressType: 'STANDARD',
          addressLabel: null,
          addressLine: null,
          city: null,
          state: null,
          reference: null,
          courierAgency: null,
          agencyBranch: null,
          contactId: null,
          contactName: null,
          contactRole: null,
          contactPhone: null,
          contactWhatsapp: null,
          deliveryNotes: null,
          capturedAt: new Date().toISOString(),
        },
        createdByUserId: ctx.owner.id,
        ownerUserId: ctx.owner.id,
        updatedByUserId: ctx.owner.id,
      } as Partial<Order>),
    );
    return order.id;
  };

  beforeAll(async () => {
    ctx = await openCatalogTestContext('purchasing-w5');

    const branch = await ctx.db.getRepository(Branch).save(
      ctx.db.getRepository(Branch).create({
        tenantId: ctx.tenantId,
        name: 'Sucursal Rentabilidad',
        isActive: true,
      }),
    );
    branchId = branch.id;

    const currencyRepo = ctx.db.getRepository(Currency);
    const ensureCurrency = async (
      code: string,
      name: string,
      symbol: string,
    ) => {
      let cur = await currencyRepo.findOne({ where: { code } });
      if (!cur) {
        cur = await currencyRepo.save(
          currencyRepo.create({
            code,
            kind: 'FIAT',
            name,
            symbol,
            precision: 2,
          }),
        );
      }
      return cur;
    };
    const eur = await ensureCurrency('EUR', 'Euro', '€');
    const usd = await ensureCurrency('USD', 'Dólar estadounidense', '$');
    const ves = await ensureCurrency('VES', 'Bolívar venezolano', 'Bs.');
    const cop = await ensureCurrency('COP', 'Peso colombiano', 'COP$');
    eurId = eur.id;
    usdId = usd.id;
    vesId = ves.id;
    copId = cop.id;

    const tcRepo = ctx.db.getRepository(TenantCurrency);
    for (const cid of [eurId, usdId, vesId, copId]) {
      const existing = await tcRepo.findOne({
        where: { tenantId: ctx.tenantId, currencyId: cid },
      });
      if (!existing) {
        await tcRepo.save(
          tcRepo.create({
            tenantId: ctx.tenantId,
            currencyId: cid,
            enabled: true,
          }),
        );
      } else if (!existing.enabled) {
        existing.enabled = true;
        await tcRepo.save(existing);
      }
    }

    await ctx.db.getRepository(Tenant).update(ctx.tenantId, {
      defaultCurrencyId: eurId,
      baseCurrencyId: vesId,
    });

    // 1 EUR = 100 VES | 1 USD = 80 VES (COP intencionalmente sin tasa para probar INCOMPLETE_CONVERSION)
    await ctx.client
      .post('/api/tenants/active/catalogs/exchange-rates')
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({
        sourceCurrencyId: eurId,
        targetCurrencyId: vesId,
        rate: '100.00',
        provider: 'BCV',
        effectiveAt: '2026-12-10T10:00:00.000Z',
      })
      .expect(201);

    await ctx.client
      .post('/api/tenants/active/catalogs/exchange-rates')
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({
        sourceCurrencyId: usdId,
        targetCurrencyId: vesId,
        rate: '80.00',
        provider: 'BCV',
        effectiveAt: '2026-12-10T10:00:00.000Z',
      })
      .expect(201);

    const client = await ctx.db.getRepository(Client).save(
      ctx.db.getRepository(Client).create({
        tenantId: ctx.tenantId,
        fullName: 'Camila Rojas',
        normalizedName: 'camila rojas',
        isActive: true,
        createdByUserId: ctx.owner.id,
        updatedByUserId: ctx.owner.id,
      }),
    );
    clientId = client.id;
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('no asume costo cero cuando faltan costos, calcula rentabilidad provisional y confirmada en EUR y VES sin doble cómputo', async () => {
    const orderId = await makeOrder({
      orderNumber: 'PED-W5-POS',
      totalAmount: '135.00',
      paidAmount: '90.00',
      balanceAmount: '45.00',
      baseTotalAmount: '13500.00',
    });

    // 1. Sin costos: NO asume costo cero
    const emptyRes = await ctx.client
      .get(`/api/tenants/active/orders/${orderId}/costs/profitability`)
      .auth(ctx.owner.token, { type: 'bearer' })
      .expect(200);
    const empty = bodyOf<OrderProfitabilityDto>(emptyRes);
    expect(empty.completenessStatus).toBe('NO_COSTS');
    expect(empty.isProvisional).toBe(true);
    expect(empty.totalCostAmount).toBeNull();
    expect(empty.profitAmount).toBeNull();
    expect(empty.marginPercent).toBeNull();
    expect(empty.netSaleAmount).toBe('135.00');
    expect(empty.collectedAmount).toBe('90.00');
    expect(empty.clientBalanceAmount).toBe('45.00');

    // 2. Registrar costos reales (58.50 EUR: 36.00 + 18.00 + 4.50) + estimado (3.00 EUR)
    await ctx.client
      .post(`/api/tenants/active/orders/${orderId}/costs`)
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({
        concept: '9 Franelas algodón (en USD: 45 USD = 36.00 EUR)',
        costClass: OrderCostClass.DIRECT,
        costType: OrderCostType.MATERIALS,
        precision: OrderCostPrecision.REAL,
        costDate: '2026-12-18',
        currencyId: usdId,
        amount: '45.00',
      })
      .expect(201);

    await ctx.client
      .post(`/api/tenants/active/orders/${orderId}/costs`)
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({
        concept: 'Impresión DTF y empaques',
        costClass: OrderCostClass.DIRECT,
        costType: OrderCostType.EXTERNAL_SERVICES,
        precision: OrderCostPrecision.REAL,
        costDate: '2026-12-18',
        currencyId: eurId,
        amount: '22.50',
      })
      .expect(201);

    const estRes = await ctx.client
      .post(`/api/tenants/active/orders/${orderId}/costs`)
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({
        concept: 'Papel siliconado y cinta térmica (est.)',
        costClass: OrderCostClass.INDIRECT,
        costType: OrderCostType.CONSUMABLES,
        precision: OrderCostPrecision.ESTIMATED,
        costDate: '2026-12-18',
        currencyId: eurId,
        amount: '3.00',
      })
      .expect(201);
    const estCost = bodyOf<OrderCostItemDto>(estRes);

    // 3. Rentabilidad provisional en EUR: venta 135.00 - costo 61.50 = +73.50 (54.44%)
    const provRes = await ctx.client
      .get(`/api/tenants/active/orders/${orderId}/costs/profitability`)
      .auth(ctx.owner.token, { type: 'bearer' })
      .expect(200);
    const prov = bodyOf<OrderProfitabilityDto>(provRes);
    expect(prov.completenessStatus).toBe('PROVISIONAL');
    expect(prov.isProvisional).toBe(true);
    expect(prov.realCostAmount).toBe('58.50');
    expect(prov.estimatedCostAmount).toBe('3.00');
    expect(prov.totalCostAmount).toBe('61.50');
    expect(prov.profitAmount).toBe('73.50');
    expect(prov.marginApplicable).toBe(true);
    expect(prov.marginPercent).toBe('54.44');
    expect(prov.marginStatus).toBe('POSITIVE');
    expect(prov.collectedAmount).toBe('90.00');
    expect(prov.clientBalanceAmount).toBe('45.00');
    expect(prov.conversionTrace.length).toBeGreaterThanOrEqual(2);

    // 4. Análisis en moneda base (VES) usando snapshots históricos:
    // Venta: 13500.00 VES | Costos: 45 USD*80=3600 + 22.50*100=2250 + 3*100=300 = 6150.00 VES | Utilidad: 7350.00 VES (54.44%)
    const baseRes = await ctx.client
      .get(`/api/tenants/active/orders/${orderId}/costs/profitability`)
      .query({ analysisCurrency: 'BASE' })
      .auth(ctx.owner.token, { type: 'bearer' })
      .expect(200);
    const baseProf = bodyOf<OrderProfitabilityDto>(baseRes);
    expect(baseProf.analysisCurrencyMode).toBe('BASE');
    expect(baseProf.analysisCurrencyCode).toBe('VES');
    expect(baseProf.netSaleAmount).toBe('13500.00');
    expect(baseProf.totalCostAmount).toBe('6150.00');
    expect(baseProf.profitAmount).toBe('7350.00');
    expect(baseProf.marginPercent).toBe('54.44');

    // 5. Sustituir estimado (3.00) por real (2.50) -> pasa a CONFIRMED sin doble cómputo
    await ctx.client
      .post(`/api/tenants/active/orders/${orderId}/costs`)
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({
        concept: 'Consumibles reales confirmados',
        costClass: OrderCostClass.INDIRECT,
        costType: OrderCostType.CONSUMABLES,
        precision: OrderCostPrecision.REAL,
        costDate: '2026-12-19',
        currencyId: eurId,
        amount: '2.50',
        replaceEstimatedCostId: estCost.id,
      })
      .expect(201);

    const confRes = await ctx.client
      .get(`/api/tenants/active/orders/${orderId}/costs/profitability`)
      .auth(ctx.owner.token, { type: 'bearer' })
      .expect(200);
    const conf = bodyOf<OrderProfitabilityDto>(confRes);
    expect(conf.completenessStatus).toBe('CONFIRMED');
    expect(conf.isProvisional).toBe(false);
    expect(conf.totalCostAmount).toBe('61.00');
    expect(conf.profitAmount).toBe('74.00');
    expect(conf.marginPercent).toBe('54.81');
    expect(conf.replacedCostsCount).toBe(1);
  });

  it('maneja margen negativo, venta cero (margen no aplicable), conversión incompleta y aislamiento multiempresa', async () => {
    // Caso A: Margen negativo (venta 50.00 EUR, costo 65.00 EUR -> -15.00 EUR / -30.00%)
    const negOrderId = await makeOrder({
      orderNumber: 'PED-W5-NEG',
      totalAmount: '50.00',
      paidAmount: '50.00',
      balanceAmount: '0.00',
      baseTotalAmount: '5000.00',
    });
    await ctx.client
      .post(`/api/tenants/active/orders/${negOrderId}/costs`)
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({
        concept: 'Reimpresión por defecto de tela',
        costClass: OrderCostClass.DIRECT,
        costType: OrderCostType.MATERIALS,
        precision: OrderCostPrecision.REAL,
        costDate: '2026-12-18',
        currencyId: eurId,
        amount: '65.00',
      })
      .expect(201);

    const negRes = await ctx.client
      .get(`/api/tenants/active/orders/${negOrderId}/costs/profitability`)
      .auth(ctx.owner.token, { type: 'bearer' })
      .expect(200);
    const neg = bodyOf<OrderProfitabilityDto>(negRes);
    expect(neg.completenessStatus).toBe('CONFIRMED');
    expect(neg.profitAmount).toBe('-15.00');
    expect(neg.marginPercent).toBe('-30.00');
    expect(neg.marginStatus).toBe('NEGATIVE');

    // Caso B: Venta cero (muestra / cortesía 0.00 EUR con costo 12.00 EUR -> margen no aplicable)
    const zeroOrderId = await makeOrder({
      orderNumber: 'PED-W5-ZERO',
      totalAmount: '0.00',
      paidAmount: '0.00',
      balanceAmount: '0.00',
      baseTotalAmount: '0.00',
    });
    await ctx.client
      .post(`/api/tenants/active/orders/${zeroOrderId}/costs`)
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({
        concept: 'Muestra promocional',
        costClass: OrderCostClass.DIRECT,
        costType: OrderCostType.MATERIALS,
        precision: OrderCostPrecision.REAL,
        costDate: '2026-12-18',
        currencyId: eurId,
        amount: '12.00',
      })
      .expect(201);

    const zeroRes = await ctx.client
      .get(`/api/tenants/active/orders/${zeroOrderId}/costs/profitability`)
      .auth(ctx.owner.token, { type: 'bearer' })
      .expect(200);
    const zero = bodyOf<OrderProfitabilityDto>(zeroRes);
    expect(zero.marginApplicable).toBe(false);
    expect(zero.marginPercent).toBeNull();
    expect(zero.marginLabel).toContain('No aplicable');
    expect(zero.profitAmount).toBe('-12.00');

    // Caso C: Conversión incompleta (costo en COP sin tasa hacia EUR/VES -> no suma heterogéneos)
    const incOrderId = await makeOrder({
      orderNumber: 'PED-W5-INC',
      totalAmount: '100.00',
      paidAmount: '0.00',
      balanceAmount: '100.00',
      baseTotalAmount: '10000.00',
    });
    await ctx.client
      .post(`/api/tenants/active/orders/${incOrderId}/costs`)
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({
        concept: 'Insumo en COP sin tasa registrada',
        costClass: OrderCostClass.DIRECT,
        costType: OrderCostType.MATERIALS,
        precision: OrderCostPrecision.REAL,
        costDate: '2026-12-18',
        currencyId: copId,
        amount: '50000.00',
      })
      .expect(201);

    const incRes = await ctx.client
      .get(`/api/tenants/active/orders/${incOrderId}/costs/profitability`)
      .auth(ctx.owner.token, { type: 'bearer' })
      .expect(200);
    const inc = bodyOf<OrderProfitabilityDto>(incRes);
    expect(inc.completenessStatus).toBe('INCOMPLETE_CONVERSION');
    expect(inc.isProvisional).toBe(true);
    expect(inc.unconvertedCostsCount).toBe(1);
    expect(inc.profitAmount).toBeNull();
    expect(inc.marginPercent).toBeNull();

    // Caso D: Permisos VIEWER (200) y aislamiento multiempresa (404)
    await ctx.client
      .get(`/api/tenants/active/orders/${negOrderId}/costs/profitability`)
      .auth(ctx.viewer.token, { type: 'bearer' })
      .expect(200);

    await ctx.client
      .get(`/api/tenants/active/orders/${negOrderId}/costs/profitability`)
      .auth(ctx.foreign.token, { type: 'bearer' })
      .expect(404);
  });
});
