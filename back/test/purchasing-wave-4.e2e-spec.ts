import { Currency } from '../src/modules/catalogs/currency.entity';
import { TenantCurrency } from '../src/modules/catalogs/tenant-currency.entity';
import { Client } from '../src/modules/commercial/client.entity';
import {
  Order,
  OrderPaymentStatus,
  OrderProductionStatus,
  OrderStatus,
} from '../src/modules/commercial/order.entity';
import { ExpenseResponseDto } from '../src/modules/purchasing/expense-payment.dto';
import {
  ExpenseCategory,
  ExpenseScope,
  PurchasingPaymentMethod,
} from '../src/modules/purchasing/expense-payment.entity';
import {
  OrderCostItemDto,
  OrderCostsWorkspaceDto,
  ResolvedOrderCostRateDto,
} from '../src/modules/purchasing/order-cost.dto';
import {
  OrderCostClass,
  OrderCostPrecision,
  OrderCostReplacementKind,
  OrderCostStatus,
  OrderCostType,
} from '../src/modules/purchasing/order-cost.entity';
import { PurchaseDetailDto } from '../src/modules/purchasing/purchase.dto';
import {
  PurchaseDestination,
  PurchaseLineItemType,
  PurchaseLineKind,
} from '../src/modules/purchasing/purchase.entity';
import { SupplierResponseDto } from '../src/modules/purchasing/supplier.dto';
import { SupplierPersonType } from '../src/modules/purchasing/supplier.entity';
import { AuditLog } from '../src/modules/tenants/audit-log.entity';
import { Branch } from '../src/modules/tenants/branch.entity';
import { Tenant } from '../src/modules/tenants/tenant.entity';
import { bodyOf, openCatalogTestContext } from './support/catalog-test-context';

describe('Sprint 6 Ola 4 — Costos directos, indirectos y estimados por pedido (CREAT-62, CREAT-63)', () => {
  let ctx: Awaited<ReturnType<typeof openCatalogTestContext>>;
  const purchasesBase = '/api/tenants/active/purchases';
  const suppliersBase = '/api/tenants/active/suppliers';
  const expensesBase = '/api/tenants/active/expenses';

  let branchId: string;
  let eurId: string;
  let usdId: string;
  let vesId: string;
  let orderId: string;
  let supplierId: string;
  let purchaseId: string;
  let purchaseNumber: string;
  let purchaseAllocationId: string;
  let directExpenseNumber: string;

  const costsBase = () => `/api/tenants/active/orders/${orderId}/costs`;

  beforeAll(async () => {
    ctx = await openCatalogTestContext('purchasing-w4');

    const branch = await ctx.db.getRepository(Branch).save(
      ctx.db.getRepository(Branch).create({
        tenantId: ctx.tenantId,
        name: 'Sucursal Costos',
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
      defaultCurrencyId: eurId,
      baseCurrencyId: vesId,
    });

    // Registrar tasas manuales: 1 EUR = 100 VES, 1 USD = 80 VES (1 USD = 0.80 EUR exacto)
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

    const order = await ctx.db.getRepository(Order).save(
      ctx.db.getRepository(Order).create({
        tenantId: ctx.tenantId,
        orderNumber: 'PED-W4-001',
        clientId: client.id,
        branchId,
        currencyId: eurId,
        currencyCode: 'EUR',
        orderDate: '2026-12-18',
        status: OrderStatus.CONFIRMED,
        paymentStatus: OrderPaymentStatus.PARTIAL,
        productionStatus: OrderProductionStatus.IN_PRODUCTION,
        subtotalAmount: '135.00',
        lineDiscountsTotal: '0.00',
        orderDiscountAmount: '0.00',
        discountAmount: '0.00',
        totalAmount: '135.00',
        paidAmount: '90.00',
        balanceAmount: '45.00',
        baseCurrencyId: vesId,
        baseCurrencyCode: 'VES',
        exchangeRateValue: '100.00000000',
        exchangeRateSource: 'CUSTOM_MANUAL',
        baseTotalAmount: '13500.00',
        deliverySnapshot: {
          clientId: client.id,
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
    orderId = order.id;

    // Proveedor + Compra confirmada en USD asignada parcialmente al pedido (10 USD = 800 VES = 8.00 EUR)
    const supRes = await ctx.client
      .post(suppliersBase)
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({
        personType: SupplierPersonType.LEGAL,
        name: 'Textiles Costos C.A.',
      })
      .expect(201);
    supplierId = bodyOf<SupplierResponseDto>(supRes).id;

    const purRes = await ctx.client
      .post(purchasesBase)
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({
        supplierId,
        branchId,
        currencyId: usdId,
        purchaseDate: '2026-12-18',
        exchangeRateValue: '80.00',
        defaultDestination: PurchaseDestination.ORDER,
        confirm: true,
        lines: [
          {
            itemType: PurchaseLineItemType.FREE,
            lineKind: PurchaseLineKind.GOOD,
            description: 'Franelas blancas algodón peinado',
            unitSymbol: 'ud',
            quantity: '20',
            unitPrice: '5.00',
            destination: PurchaseDestination.ORDER,
          },
        ],
      })
      .expect(201);
    const pur = bodyOf<PurchaseDetailDto>(purRes);
    purchaseId = pur.id;
    purchaseNumber = pur.purchaseNumber;
    const purchaseLineId = pur.lines[0].id;

    await ctx.client
      .put(`${purchasesBase}/${purchaseId}/lines/${purchaseLineId}/allocations`)
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({
        allocations: [
          {
            orderId,
            quantity: '2',
            notes: 'Franelas asignadas al pedido W4',
          },
        ],
      })
      .expect(200);

    // Gasto directo en EUR asociado al pedido (4.50 EUR)
    const expRes = await ctx.client
      .post(expensesBase)
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({
        expenseDate: '2026-12-18',
        concept: 'Bolsas kraft y etiquetas',
        category: ExpenseCategory.PACKAGING,
        scope: ExpenseScope.ORDER,
        orderId,
        currencyId: eurId,
        amount: '4.50',
        paymentMethod: PurchasingPaymentMethod.CASH,
      })
      .expect(201);
    const exp = bodyOf<ExpenseResponseDto>(expRes);
    directExpenseNumber = exp.expenseNumber;
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('unifica compra asignada (USD->EUR) y gasto directo (EUR), registra costos manuales, stock manual e indirectos estimados, bloquea duplicados y reemplaza estimados sin doble cómputo', async () => {
    // 1. Consulta inicial: compra asignada (10 USD = 8.00 EUR) + gasto directo (4.50 EUR)
    const initialRes = await ctx.client
      .get(costsBase())
      .auth(ctx.owner.token, { type: 'bearer' })
      .expect(200);
    const initial = bodyOf<OrderCostsWorkspaceDto>(initialRes);

    expect(initial.canManage).toBe(true);
    expect(initial.summary.activeCount).toBe(2);
    expect(initial.summary.realCount).toBe(2);
    expect(initial.summary.estimatedCount).toBe(0);
    expect(initial.summary.orderCurrencyTotals.currencyCode).toBe('EUR');
    expect(initial.summary.orderCurrencyTotals.totalAmount).toBe('12.50');
    expect(initial.summary.totalsByCurrency).toEqual([
      expect.objectContaining({ currencyCode: 'EUR', totalAmount: '4.50' }),
      expect.objectContaining({ currencyCode: 'USD', totalAmount: '10.00' }),
    ]);

    const allocItem = initial.items.find(
      (i) => i.origin === 'PURCHASE_ALLOCATION',
    );
    const expItem = initial.items.find((i) => i.origin === 'EXPENSE');
    expect(allocItem?.referenceRoute).toBe(`/compras/${purchaseId}`);
    expect(allocItem?.orderCurrencyAmount).toBe('8.00');
    expect(expItem?.referenceNumber).toBe(directExpenseNumber);
    purchaseAllocationId = allocItem!.id;

    // 2. Resolver tasa de cambio para USD en este pedido en EUR
    const rateRes = await ctx.client
      .get(`${costsBase()}/resolve-rate`)
      .query({ currencyId: usdId, costDate: '2026-12-18' })
      .auth(ctx.owner.token, { type: 'bearer' })
      .expect(200);
    const resolved = bodyOf<ResolvedOrderCostRateDto>(rateRes);
    expect(resolved.orderCurrencyCode).toBe('EUR');
    expect(resolved.orderExchangeRateValue).toBe('0.80000000');

    // 3. Anti-duplicación: rechazar costo manual que referencia la compra o gasto ya vinculado
    await ctx.client
      .post(costsBase())
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({
        concept: `Duplicado de ${purchaseNumber}`,
        costClass: OrderCostClass.DIRECT,
        costType: OrderCostType.MATERIALS,
        precision: OrderCostPrecision.REAL,
        currencyId: usdId,
        amount: '10.00',
      })
      .expect(400);

    await ctx.client
      .post(costsBase())
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({
        concept: `Bolsas ${directExpenseNumber}`,
        costClass: OrderCostClass.DIRECT,
        costType: OrderCostType.PACKAGING,
        precision: OrderCostPrecision.REAL,
        currencyId: eurId,
        amount: '4.50',
      })
      .expect(400);

    // 4. Costo directo manual (mano de obra externa = 5.00 EUR REAL)
    const laborRes = await ctx.client
      .post(costsBase())
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({
        concept: 'Mano de obra planchado y estampado',
        costClass: OrderCostClass.DIRECT,
        costType: OrderCostType.LABOR,
        precision: OrderCostPrecision.REAL,
        costDate: '2026-12-18',
        currencyId: eurId,
        amount: '5.00',
      })
      .expect(201);
    const laborCost = bodyOf<OrderCostItemDto>(laborRes);
    expect(laborCost.origin).toBe('MANUAL');
    expect(laborCost.orderCurrencyAmount).toBe('5.00');

    // 5. Consumo de stock como costo manual documentado (STOCK_USAGE -> STOCK_MANUAL)
    const stockRes = await ctx.client
      .post(costsBase())
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({
        concept: '2 corbatas de inventario propio (sin costo automático)',
        costClass: OrderCostClass.DIRECT,
        costType: OrderCostType.STOCK_USAGE,
        precision: OrderCostPrecision.REAL,
        costDate: '2026-12-18',
        currencyId: eurId,
        amount: '4.00',
        notes: 'Valoración manual documentada a 2 EUR c/u',
      })
      .expect(201);
    const stockCost = bodyOf<OrderCostItemDto>(stockRes);
    expect(stockCost.origin).toBe('STOCK_MANUAL');
    expect(stockCost.originLabel).toContain('stock');

    // 6. Dos costos indirectos ESTIMADOS (CRX-074)
    const estConsumablesRes = await ctx.client
      .post(costsBase())
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({
        concept: 'Tinta sublimación y cinta térmica (estimado)',
        costClass: OrderCostClass.INDIRECT,
        costType: OrderCostType.CONSUMABLES,
        precision: OrderCostPrecision.ESTIMATED,
        costDate: '2026-12-18',
        currencyId: eurId,
        amount: '3.00',
      })
      .expect(201);
    const estConsumables = bodyOf<OrderCostItemDto>(estConsumablesRes);

    const estElectricRes = await ctx.client
      .post(costsBase())
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({
        concept: 'Electricidad prensa térmica (estimado)',
        costClass: OrderCostClass.INDIRECT,
        costType: OrderCostType.INDIRECT_OVERHEAD,
        precision: OrderCostPrecision.ESTIMATED,
        costDate: '2026-12-18',
        currencyId: eurId,
        amount: '2.00',
      })
      .expect(201);
    const estElectric = bodyOf<OrderCostItemDto>(estElectricRes);

    // Reales: 8.00 + 4.50 + 5.00 + 4.00 = 21.50 EUR | Estimados: 5.00 EUR | Total: 26.50 EUR
    const midRes = await ctx.client
      .get(costsBase())
      .auth(ctx.owner.token, { type: 'bearer' })
      .expect(200);
    const mid = bodyOf<OrderCostsWorkspaceDto>(midRes);
    expect(mid.summary.hasEstimatedCosts).toBe(true);
    expect(mid.summary.orderCurrencyTotals.realAmount).toBe('21.50');
    expect(mid.summary.orderCurrencyTotals.estimatedAmount).toBe('5.00');
    expect(mid.summary.orderCurrencyTotals.totalAmount).toBe('26.50');
    expect(mid.replaceableEstimates.length).toBe(2);

    // 7. Sustituir estConsumables (3.00 est) al crear real manual (2.50 real)
    await ctx.client
      .post(costsBase())
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({
        concept: 'Papel siliconado y cinta térmica (real)',
        costClass: OrderCostClass.INDIRECT,
        costType: OrderCostType.CONSUMABLES,
        precision: OrderCostPrecision.REAL,
        costDate: '2026-12-19',
        currencyId: eurId,
        amount: '2.50',
        replaceEstimatedCostId: estConsumables.id,
      })
      .expect(201);

    // 8. Sustituir estElectric (2.00 est) vinculándolo a la compra asignada existente sin sumar doble
    const repRes = await ctx.client
      .post(`${costsBase()}/${estElectric.id}/replace`)
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({
        replacementKind: OrderCostReplacementKind.PURCHASE_ALLOCATION,
        replacementId: purchaseAllocationId,
        notes: 'Cubierto dentro del costo real de compra asignada',
      })
      .expect(201);
    const replacedItem = bodyOf<OrderCostItemDto>(repRes);
    expect(replacedItem.status).toBe(OrderCostStatus.REPLACED);
    expect(replacedItem.replacedByKind).toBe(
      OrderCostReplacementKind.PURCHASE_ALLOCATION,
    );

    // Reales activos: 8 + 4.5 + 5 + 4 + 2.5 = 24.00 EUR | Estimados activos: 0.00 EUR
    const afterRepRes = await ctx.client
      .get(costsBase())
      .query({ includeInactive: 'true' })
      .auth(ctx.owner.token, { type: 'bearer' })
      .expect(200);
    const afterRep = bodyOf<OrderCostsWorkspaceDto>(afterRepRes);
    expect(afterRep.summary.hasEstimatedCosts).toBe(false);
    expect(afterRep.summary.replacedCount).toBe(2);
    expect(afterRep.summary.orderCurrencyTotals.realAmount).toBe('24.00');
    expect(afterRep.summary.orderCurrencyTotals.estimatedAmount).toBe('0.00');
    expect(afterRep.summary.orderCurrencyTotals.totalAmount).toBe('24.00');

    // 9. Editar y anular costo manual activo
    const updRes = await ctx.client
      .patch(`${costsBase()}/${laborCost.id}`)
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({ amount: '6.00' })
      .expect(200);
    expect(bodyOf<OrderCostItemDto>(updRes).amount).toBe('6.00');

    await ctx.client
      .post(`${costsBase()}/${stockCost.id}/void`)
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({ reason: 'Cargado por error en pedido equivocado' })
      .expect(201);

    // Total final: 24.00 + 1.00 - 4.00 = 21.00 EUR
    const finalRes = await ctx.client
      .get(costsBase())
      .auth(ctx.owner.token, { type: 'bearer' })
      .expect(200);
    const finalWs = bodyOf<OrderCostsWorkspaceDto>(finalRes);
    expect(finalWs.summary.voidedCount).toBe(1);
    expect(finalWs.summary.orderCurrencyTotals.totalAmount).toBe('21.00');

    // Auditoría CRX-010
    const audits = await ctx.db.getRepository(AuditLog).find({
      where: { tenantId: ctx.tenantId, entityType: 'OrderCost' },
    });
    const actions = new Set(audits.map((a) => a.action));
    expect(actions.has('order_cost.created')).toBe(true);
    expect(actions.has('order_cost.updated')).toBe(true);
    expect(actions.has('order_cost.replaced')).toBe(true);
    expect(actions.has('order_cost.voided')).toBe(true);
  });

  it('aplica permisos (VIEWER solo lectura) y aislamiento estricto multiempresa', async () => {
    const viewerGet = await ctx.client
      .get(costsBase())
      .auth(ctx.viewer.token, { type: 'bearer' })
      .expect(200);
    expect(bodyOf<OrderCostsWorkspaceDto>(viewerGet).canManage).toBe(false);

    await ctx.client
      .post(costsBase())
      .auth(ctx.viewer.token, { type: 'bearer' })
      .send({
        concept: 'Intento sin permiso',
        costClass: OrderCostClass.INDIRECT,
        costType: OrderCostType.OTHER,
        precision: OrderCostPrecision.ESTIMATED,
        currencyId: eurId,
        amount: '1.00',
      })
      .expect(403);

    await ctx.client
      .get(costsBase())
      .auth(ctx.foreign.token, { type: 'bearer' })
      .expect(404);

    await ctx.client
      .post(costsBase())
      .auth(ctx.foreign.token, { type: 'bearer' })
      .send({
        concept: 'Acceso cruzado',
        costClass: OrderCostClass.DIRECT,
        costType: OrderCostType.OTHER,
        precision: OrderCostPrecision.REAL,
        currencyId: eurId,
        amount: '1.00',
      })
      .expect(404);
  });
});
