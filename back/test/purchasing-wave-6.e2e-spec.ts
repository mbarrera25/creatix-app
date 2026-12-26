import { Currency } from '../src/modules/catalogs/currency.entity';
import { TenantCurrency } from '../src/modules/catalogs/tenant-currency.entity';
import {
  UnitDimension,
  UnitOfMeasure,
  UnitOrigin,
} from '../src/modules/catalogs/unit-of-measure.entity';
import { Client } from '../src/modules/commercial/client.entity';
import {
  Order,
  OrderPaymentStatus,
  OrderProductionStatus,
  OrderStatus,
} from '../src/modules/commercial/order.entity';
import {
  ExpenseResponseDto,
  PayablesPageDto,
} from '../src/modules/purchasing/expense-payment.dto';
import {
  ExpenseCategory,
  ExpenseScope,
  PaymentRateDirection,
  PurchasingPaymentMethod,
} from '../src/modules/purchasing/expense-payment.entity';
import {
  OrderCostItemDto,
  OrderProfitabilityDto,
} from '../src/modules/purchasing/order-cost.dto';
import {
  OrderCostClass,
  OrderCostPrecision,
  OrderCostType,
} from '../src/modules/purchasing/order-cost.entity';
import {
  PurchaseDetailDto,
  PurchaseFormOptionsResponseDto,
  PurchasePageDto,
  PurchasingDashboardResponseDto,
} from '../src/modules/purchasing/purchase.dto';
import {
  PurchaseDestination,
  PurchaseLineItemType,
  PurchaseLineKind,
  PurchasePaymentStatus,
  PurchaseReceptionStatus,
  PurchaseStatus,
} from '../src/modules/purchasing/purchase.entity';
import { SupplierResponseDto } from '../src/modules/purchasing/supplier.dto';
import {
  SupplierDocumentType,
  SupplierPersonType,
} from '../src/modules/purchasing/supplier.entity';
import {
  InventoryControl,
  Product,
  ProductType,
  ProductVariant,
  SupplyPreference,
} from '../src/modules/products/product.entity';
import { WarehouseLocation } from '../src/modules/inventory/warehouse-location.entity';
import {
  Warehouse,
  WarehouseType,
} from '../src/modules/inventory/warehouse.entity';
import { Branch } from '../src/modules/tenants/branch.entity';
import { Tenant } from '../src/modules/tenants/tenant.entity';
import { bodyOf, openCatalogTestContext } from './support/catalog-test-context';

describe('Sprint 6 Ola 6 — Validación integral, dashboard y regresión (CREAT-66)', () => {
  let ctx: Awaited<ReturnType<typeof openCatalogTestContext>>;
  const purchasesBase = '/api/tenants/active/purchases';
  const suppliersBase = '/api/tenants/active/suppliers';
  const expensesBase = '/api/tenants/active/expenses';
  const payablesBase = '/api/tenants/active/payables';

  let branchAId: string;
  let branchBId: string;
  let warehouseId: string;
  let locationId: string;
  let eurId: string;
  let usdId: string;
  let vesId: string;
  let unitId: string;
  let productId: string;
  let variantId: string;
  let order12Id: string;
  let order15Id: string;
  let order18Id: string;
  let supplierTextilesId: string;
  let supplierDtfId: string;

  beforeAll(async () => {
    ctx = await openCatalogTestContext('purchasing-w6');

    const [branchA, branchB] = await Promise.all([
      ctx.db.getRepository(Branch).save(
        ctx.db.getRepository(Branch).create({
          tenantId: ctx.tenantId,
          name: 'Sucursal Centro',
          isActive: true,
        }),
      ),
      ctx.db.getRepository(Branch).save(
        ctx.db.getRepository(Branch).create({
          tenantId: ctx.tenantId,
          name: 'Taller Chacao',
          isActive: true,
        }),
      ),
    ]);
    branchAId = branchA.id;
    branchBId = branchB.id;

    const warehouse = await ctx.db.getRepository(Warehouse).save(
      ctx.db.getRepository(Warehouse).create({
        tenantId: ctx.tenantId,
        branchId: branchAId,
        code: 'ALM-W6',
        name: 'Almacén Central W6',
        type: WarehouseType.PHYSICAL,
        isTransit: false,
        isActive: true,
      }),
    );
    warehouseId = warehouse.id;

    const loc = await ctx.db.getRepository(WarehouseLocation).save(
      ctx.db.getRepository(WarehouseLocation).create({
        tenantId: ctx.tenantId,
        warehouseId,
        code: 'GEN',
        name: 'General',
        isDefault: true,
        isActive: true,
      }),
    );
    locationId = loc.id;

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
    eurId = eur.id;
    usdId = usd.id;
    vesId = ves.id;

    const tcRepo = ctx.db.getRepository(TenantCurrency);
    for (const cid of [eurId, usdId, vesId]) {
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
      defaultCurrencyId: usdId,
      baseCurrencyId: vesId,
    });

    // 1 EUR = 100 VES | 1 USD = 80 VES (1 USD = 0.80 EUR exacto)
    await ctx.client
      .post('/api/tenants/active/catalogs/exchange-rates')
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({
        sourceCurrencyId: eurId,
        targetCurrencyId: vesId,
        rate: '100.00',
        provider: 'BCV',
        effectiveAt: '2026-12-01T10:00:00.000Z',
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
        effectiveAt: '2026-12-01T10:00:00.000Z',
      })
      .expect(201);

    const unitRepo = ctx.db.getRepository(UnitOfMeasure);
    let unit = await unitRepo.findOne({
      where: { origin: UnitOrigin.STANDARD, isActive: true },
    });
    if (!unit) {
      unit = await unitRepo.save(
        unitRepo.create({
          tenantId: ctx.tenantId,
          name: 'Unidad W6',
          code: `UW6_${Date.now().toString().slice(-4)}`,
          symbol: 'ud',
          dimension: UnitDimension.QUANTITY,
          origin: UnitOrigin.COMPANY,
          conversionFactor: '1',
          isBaseUnit: false,
          isActive: true,
        }),
      );
    }
    unitId = unit.id;

    const product = await ctx.db.getRepository(Product).save(
      ctx.db.getRepository(Product).create({
        tenantId: ctx.tenantId,
        code: 'FRA-W6',
        name: 'Franela Algodón W6',
        baseUnitId: unitId,
        type: ProductType.BASE,
        inventoryControl: InventoryControl.EXACT,
        supplyPreference: SupplyPreference.HYBRID,
        sellable: true,
        purchasable: true,
        customizable: true,
        manufacturable: false,
        isActive: true,
      }),
    );
    productId = product.id;

    const variant = await ctx.db.getRepository(ProductVariant).save(
      ctx.db.getRepository(ProductVariant).create({
        tenantId: ctx.tenantId,
        productId: product.id,
        combinationKey: 'w6-negra-m',
        isActive: true,
      }),
    );
    variantId = variant.id;

    const client = await ctx.db.getRepository(Client).save(
      ctx.db.getRepository(Client).create({
        tenantId: ctx.tenantId,
        fullName: 'María Fernanda Gómez',
        normalizedName: 'maria fernanda gomez',
        isActive: true,
        createdByUserId: ctx.owner.id,
        updatedByUserId: ctx.owner.id,
      }),
    );

    const saveOrder = async (orderNumber: string, totalAmount: string) => {
      const order = await ctx.db.getRepository(Order).save(
        ctx.db.getRepository(Order).create({
          tenantId: ctx.tenantId,
          orderNumber,
          clientId: client.id,
          branchId: branchAId,
          currencyId: eurId,
          currencyCode: 'EUR',
          orderDate: '2026-12-16',
          status: OrderStatus.CONFIRMED,
          paymentStatus: OrderPaymentStatus.PARTIAL,
          productionStatus: OrderProductionStatus.IN_PRODUCTION,
          subtotalAmount: totalAmount,
          lineDiscountsTotal: '0.00',
          orderDiscountAmount: '0.00',
          discountAmount: '0.00',
          totalAmount,
          paidAmount: '50.00',
          balanceAmount: (Number(totalAmount) - 50).toFixed(2),
          baseCurrencyId: vesId,
          baseCurrencyCode: 'VES',
          exchangeRateValue: '100.00000000',
          exchangeRateSource: 'BCV_MANUAL',
          baseTotalAmount: (Number(totalAmount) * 100).toFixed(2),
          deliverySnapshot: {
            clientId: client.id,
            clientName: 'María Fernanda Gómez',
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

    order12Id = await saveOrder('PED-0012', '135.00');
    order15Id = await saveOrder('PED-0015', '90.00');
    order18Id = await saveOrder('PED-0018', '75.00');

    const sup1 = bodyOf<SupplierResponseDto>(
      await ctx.client
        .post(suppliersBase)
        .auth(ctx.owner.token, { type: 'bearer' })
        .send({
          personType: SupplierPersonType.LEGAL,
          name: 'Textiles Caracas C.A.',
          documentType: SupplierDocumentType.J,
          documentNumber: '40123456-7',
        })
        .expect(201),
    );
    supplierTextilesId = sup1.id;

    const sup2 = bodyOf<SupplierResponseDto>(
      await ctx.client
        .post(suppliersBase)
        .auth(ctx.owner.token, { type: 'bearer' })
        .send({
          personType: SupplierPersonType.LEGAL,
          name: 'DTF Express Lab',
        })
        .expect(201),
    );
    supplierDtfId = sup2.id;
  });

  afterAll(async () => {
    if (ctx) await ctx.close();
  });

  it('cubre flujo integral: compra bajo demanda 9 franelas, distribución múltiple, stock parcial, artículo libre, gasto general, abono multimoneda, reversión, rentabilidad, dashboard y filtros', async () => {
    // 1. Compra bajo demanda para pedido PED-0012 (9 franelas a 4 EUR = 36 EUR) + servicio libre DTF (18 EUR) + empaques (4.50 EUR)
    const onDemand = bodyOf<PurchaseDetailDto>(
      await ctx.client
        .post(purchasesBase)
        .auth(ctx.owner.token, { type: 'bearer' })
        .send({
          supplierId: supplierDtfId,
          branchId: branchAId,
          purchaseDate: '2026-12-16',
          currencyId: eurId,
          defaultDestination: PurchaseDestination.ORDER,
          confirm: true,
          lines: [
            {
              itemType: PurchaseLineItemType.CATALOG,
              lineKind: PurchaseLineKind.GOOD,
              productId,
              variantId,
              unitOfMeasureId: unitId,
              quantity: '9',
              unitPrice: '4.00',
              destination: PurchaseDestination.ORDER,
            },
            {
              itemType: PurchaseLineItemType.FREE,
              lineKind: PurchaseLineKind.SERVICE,
              description: 'Impresión DTF pecho y espalda',
              unitSymbol: 'serv',
              quantity: '1',
              unitPrice: '18.00',
              destination: PurchaseDestination.ORDER,
            },
            {
              itemType: PurchaseLineItemType.FREE,
              lineKind: PurchaseLineKind.GOOD,
              description: 'Empaques y etiquetas',
              unitSymbol: 'pack',
              quantity: '9',
              unitPrice: '0.50',
              destination: PurchaseDestination.ORDER,
            },
          ],
        })
        .expect(201),
    );
    expect(onDemand.status).toBe(PurchaseStatus.CONFIRMED);
    expect(onDemand.totalAmount).toBe('58.50');
    expect(onDemand.paymentStatus).toBe(PurchasePaymentStatus.UNPAID);

    // Asignar todas las líneas al pedido PED-0012
    for (const line of onDemand.lines) {
      await ctx.client
        .put(`${purchasesBase}/${onDemand.id}/lines/${line.id}/allocations`)
        .auth(ctx.owner.token, { type: 'bearer' })
        .send({
          allocations: [{ orderId: order12Id, quantity: line.quantity }],
        })
        .expect(200);
    }

    // Costo estimado de consumibles (3.00 EUR) en PED-0012
    const estCost = bodyOf<OrderCostItemDto>(
      await ctx.client
        .post(`/api/tenants/active/orders/${order12Id}/costs`)
        .auth(ctx.owner.token, { type: 'bearer' })
        .send({
          concept: 'Cinta térmica y consumibles estimados',
          costClass: OrderCostClass.INDIRECT,
          costType: OrderCostType.CONSUMABLES,
          precision: OrderCostPrecision.ESTIMATED,
          costDate: '2026-12-16',
          currencyId: eurId,
          amount: '3.00',
        })
        .expect(201),
    );
    expect(estCost.precision).toBe(OrderCostPrecision.ESTIMATED);

    // Rentabilidad PED-0012: venta 135.00 EUR, costo 61.50 EUR, utilidad 73.50 EUR, margen 54.44% (PROVISIONAL)
    const prof = bodyOf<OrderProfitabilityDto>(
      await ctx.client
        .get(`/api/tenants/active/orders/${order12Id}/costs/profitability`)
        .auth(ctx.owner.token, { type: 'bearer' })
        .expect(200),
    );
    expect(prof.completenessStatus).toBe('PROVISIONAL');
    expect(prof.netSaleAmount).toBe('135.00');
    expect(prof.totalCostAmount).toBe('61.50');
    expect(prof.profitAmount).toBe('73.50');
    expect(prof.marginPercent).toBe('54.44');

    // 2. Compra en USD a crédito para inventario + distribución múltiple (20 franelas a 5 USD = 100 USD)
    const multiPurchase = bodyOf<PurchaseDetailDto>(
      await ctx.client
        .post(purchasesBase)
        .auth(ctx.owner.token, { type: 'bearer' })
        .send({
          supplierId: supplierTextilesId,
          branchId: branchAId,
          purchaseDate: '2026-12-18',
          currencyId: usdId,
          defaultDestination: PurchaseDestination.INVENTORY,
          confirm: true,
          lines: [
            {
              itemType: PurchaseLineItemType.CATALOG,
              lineKind: PurchaseLineKind.GOOD,
              productId,
              variantId,
              unitOfMeasureId: unitId,
              quantity: '20',
              unitPrice: '5.00',
              destination: PurchaseDestination.INVENTORY,
            },
          ],
        })
        .expect(201),
    );
    const franelaLine = multiPurchase.lines[0];

    // Distribuir 9 a PED-0015 y 5 a PED-0018 (14 asignadas, 6 sin asignar), impedir excedentes
    await ctx.client
      .put(
        `${purchasesBase}/${multiPurchase.id}/lines/${franelaLine.id}/allocations`,
      )
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({
        allocations: [
          { orderId: order15Id, quantity: '9' },
          { orderId: order18Id, quantity: '5' },
        ],
      })
      .expect(200);

    await ctx.client
      .put(
        `${purchasesBase}/${multiPurchase.id}/lines/${franelaLine.id}/allocations`,
      )
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({
        allocations: [
          { orderId: order15Id, quantity: '15' },
          { orderId: order18Id, quantity: '10' },
        ],
      })
      .expect(400);

    // 3. Recepción parcial de 12 unidades a inventario + verificación de stock + reversión auditada
    const recRes = bodyOf<PurchaseDetailDto>(
      await ctx.client
        .post(`${purchasesBase}/${multiPurchase.id}/receptions`)
        .auth(ctx.owner.token, { type: 'bearer' })
        .set('Idempotency-Key', 'rec-w6-001')
        .send({
          warehouseId,
          locationId,
          receptionDate: '2026-12-18',
          reference: 'GUIA-W6-1',
          lines: [{ purchaseLineId: franelaLine.id, quantity: '12' }],
        })
        .expect(201),
    );
    expect(recRes.receptionStatus).toBe(PurchaseReceptionStatus.PARTIAL);

    const stockRes = await ctx.client
      .get('/api/tenants/active/inventory/stock')
      .auth(ctx.owner.token, { type: 'bearer' })
      .query({ search: 'FRA-W6' })
      .expect(200);
    expect(JSON.stringify(stockRes.body)).toContain('12');

    // Reversión de la recepción
    const postedRec = recRes.receptions[0];
    const revRec = bodyOf<PurchaseDetailDto>(
      await ctx.client
        .post(
          `${purchasesBase}/${multiPurchase.id}/receptions/${postedRec.id}/reverse`,
        )
        .auth(ctx.owner.token, { type: 'bearer' })
        .send({ reason: 'Corrección de conteo físico en taller' })
        .expect(200),
    );
    expect(revRec.receptionStatus).toBe(PurchaseReceptionStatus.PENDING);

    // 4. Abono multimoneda (1.600 VES a tasa 80 = 20 USD sobre compra de 100 USD) + reversión de pago
    const payRes = bodyOf<PurchaseDetailDto>(
      await ctx.client
        .post(`${purchasesBase}/${multiPurchase.id}/payments`)
        .auth(ctx.owner.token, { type: 'bearer' })
        .set('Idempotency-Key', 'pay-w6-001')
        .send({
          paymentMethod: PurchasingPaymentMethod.PAGO_MOVIL,
          currencyId: vesId,
          amount: '1600.00',
          exchangeRateValue: '80.00',
          rateDirection: PaymentRateDirection.DIVIDE,
          paymentDate: '2026-12-19',
          reference: 'PM-W6-8891',
        })
        .expect(201),
    );
    expect(payRes.paidAmount).toBe('20.00');
    expect(payRes.balanceAmount).toBe('80.00');
    expect(payRes.paymentStatus).toBe(PurchasePaymentStatus.PARTIAL);

    const payablesRes = bodyOf<PayablesPageDto>(
      await ctx.client
        .get(payablesBase)
        .auth(ctx.owner.token, { type: 'bearer' })
        .expect(200),
    );
    expect(payablesRes.summary.balancesByCurrency.length).toBe(2); // EUR (58.50) y USD (80.00) separados sin mezclar

    // Reversión del pago y nuevo abono definitivo
    const paymentId = payRes.payments[0].id;
    const revPay = bodyOf<PurchaseDetailDto>(
      await ctx.client
        .post(
          `${purchasesBase}/${multiPurchase.id}/payments/${paymentId}/reverse`,
        )
        .auth(ctx.owner.token, { type: 'bearer' })
        .send({ reason: 'Referencia bancaria duplicada' })
        .expect(200),
    );
    expect(revPay.paidAmount).toBe('0.00');
    expect(revPay.paymentStatus).toBe(PurchasePaymentStatus.UNPAID);

    await ctx.client
      .post(`${purchasesBase}/${multiPurchase.id}/payments`)
      .auth(ctx.owner.token, { type: 'bearer' })
      .set('Idempotency-Key', 'pay-w6-002')
      .send({
        paymentMethod: PurchasingPaymentMethod.ZELLE,
        currencyId: usdId,
        amount: '40.00',
        paymentDate: '2026-12-19',
        reference: 'ZELLE-W6-22',
      })
      .expect(201);

    // 5. Gasto operativo general en otra sucursal (Taller Chacao)
    const expRes = bodyOf<ExpenseResponseDto>(
      await ctx.client
        .post(expensesBase)
        .auth(ctx.owner.token, { type: 'bearer' })
        .send({
          expenseDate: '2026-12-17',
          concept: 'Electricidad taller Chacao',
          category: ExpenseCategory.ELECTRICITY,
          scope: ExpenseScope.GENERAL,
          branchId: branchBId,
          currencyId: usdId,
          amount: '35.00',
          paymentMethod: PurchasingPaymentMethod.TRANSFER,
          receiptReference: 'ELEC-120',
        })
        .expect(201),
    );
    expect(expRes.scope).toBe(ExpenseScope.GENERAL);

    // 6. Filtros de listado de compras (por pedido, fecha, moneda, proveedor, destino) y form-options.orders
    const opts = bodyOf<PurchaseFormOptionsResponseDto>(
      await ctx.client
        .get(`${purchasesBase}/form-options`)
        .auth(ctx.owner.token, { type: 'bearer' })
        .expect(200),
    );
    expect(opts.orders.some((o) => o.orderNumber === 'PED-0015')).toBe(true);

    const byOrder = bodyOf<PurchasePageDto>(
      await ctx.client
        .get(purchasesBase)
        .auth(ctx.owner.token, { type: 'bearer' })
        .query({
          orderId: order15Id,
          currencyId: usdId,
          supplierId: supplierTextilesId,
          dateFrom: '2026-12-17',
          dateTo: '2026-12-20',
        })
        .expect(200),
    );
    expect(byOrder.total).toBe(1);
    expect(byOrder.items[0].id).toBe(multiPurchase.id);
    expect(byOrder.items[0].associatedOrderNumbers).toContain('PED-0015');

    // 7. Dashboard de compras y gastos: separación por moneda + filtro por sucursal + análisis en USD
    const dashAll = bodyOf<PurchasingDashboardResponseDto>(
      await ctx.client
        .get(`${purchasesBase}/dashboard`)
        .auth(ctx.owner.token, { type: 'bearer' })
        .query({
          dateFrom: '2026-12-01',
          dateTo: '2026-12-31',
          analysisCurrencyId: usdId,
        })
        .expect(200),
    );
    expect(dashAll.analysisCurrency?.code).toBe('USD');
    expect(dashAll.purchasesByCurrency).toEqual([
      {
        currencyCode: 'EUR',
        count: 1,
        totalAmount: '58.50',
        paidAmount: '0.00',
        balanceAmount: '58.50',
      },
      {
        currencyCode: 'USD',
        count: 1,
        totalAmount: '100.00',
        paidAmount: '40.00',
        balanceAmount: '60.00',
      },
    ]);
    expect(dashAll.expensesByCurrency).toEqual([
      {
        currencyCode: 'USD',
        count: 1,
        totalAmount: '35.00',
        generalCount: 1,
        generalAmount: '35.00',
        orderCount: 0,
        orderAmount: '0.00',
      },
    ]);
    expect(dashAll.paymentsByCurrency).toEqual([
      { currencyCode: 'USD', count: 1, totalAmount: '40.00' },
    ]);
    expect(dashAll.weeklySeries.hasIncompleteConversions).toBe(false);
    expect(dashAll.weeklySeries.points.length).toBe(4);
    expect(dashAll.recentPurchases.length).toBe(2);
    expect(dashAll.upcomingPayables.length).toBe(2);

    // Filtrado por sucursal Taller Chacao: solo el gasto general, 0 compras
    const dashChacao = bodyOf<PurchasingDashboardResponseDto>(
      await ctx.client
        .get(`${purchasesBase}/dashboard`)
        .auth(ctx.owner.token, { type: 'bearer' })
        .query({ branchId: branchBId })
        .expect(200),
    );
    expect(dashChacao.purchasesByCurrency.length).toBe(0);
    expect(dashChacao.expensesByCurrency.length).toBe(1);
    expect(dashChacao.expensesByCurrency[0].totalAmount).toBe('35.00');
  });

  it('respeta permisos (VIEWER solo lectura) y aislamiento multiempresa en dashboard y compras', async () => {
    await ctx.client
      .get(`${purchasesBase}/dashboard`)
      .auth(ctx.viewer.token, { type: 'bearer' })
      .expect(200);

    await ctx.client
      .post(expensesBase)
      .auth(ctx.viewer.token, { type: 'bearer' })
      .send({
        expenseDate: '2026-12-19',
        concept: 'Intento sin permiso',
        category: ExpenseCategory.OTHER,
        scope: ExpenseScope.GENERAL,
        currencyId: usdId,
        amount: '10.00',
      })
      .expect(403);

    // Otro tenant no ve las compras ni gastos de Cielo Print en su dashboard
    const otherDash = bodyOf<PurchasingDashboardResponseDto>(
      await ctx.client
        .get(`${purchasesBase}/dashboard`)
        .auth(ctx.foreign.token, { type: 'bearer' })
        .expect(200),
    );
    expect(otherDash.purchasesByCurrency.length).toBe(0);
    expect(otherDash.expensesByCurrency.length).toBe(0);
    expect(otherDash.recentPurchases.length).toBe(0);
  });
});
