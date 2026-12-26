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
  ExpenseFormOptionsResponseDto,
  ExpensePageDto,
  ExpenseResponseDto,
  PayablesPageDto,
  ResolvedPaymentRateDto,
  SupplierPaymentsPageDto,
} from '../src/modules/purchasing/expense-payment.dto';
import {
  ExpenseCategory,
  ExpenseScope,
  ExpenseStatus,
  PaymentRateDirection,
  PurchasePaymentRecordStatus,
  PurchasingPaymentMethod,
} from '../src/modules/purchasing/expense-payment.entity';
import { PurchaseDetailDto } from '../src/modules/purchasing/purchase.dto';
import {
  PurchaseDestination,
  PurchaseEventType,
  PurchaseLineItemType,
  PurchaseLineKind,
  PurchasePaymentStatus,
} from '../src/modules/purchasing/purchase.entity';
import { SupplierResponseDto } from '../src/modules/purchasing/supplier.dto';
import { SupplierPersonType } from '../src/modules/purchasing/supplier.entity';
import { AuditLog } from '../src/modules/tenants/audit-log.entity';
import { Branch } from '../src/modules/tenants/branch.entity';
import { Tenant } from '../src/modules/tenants/tenant.entity';
import { bodyOf, openCatalogTestContext } from './support/catalog-test-context';

describe('Sprint 6 Ola 3B — Gastos empresariales y Cuentas por pagar a proveedores (CREAT-61, CREAT-65)', () => {
  let ctx: Awaited<ReturnType<typeof openCatalogTestContext>>;
  const purchasesBase = '/api/tenants/active/purchases';
  const suppliersBase = '/api/tenants/active/suppliers';
  const expensesBase = '/api/tenants/active/expenses';
  const payablesBase = '/api/tenants/active/payables';

  let branchId: string;
  let usdId: string;
  let vesId: string;
  let orderId: string;
  let supplierId: string;
  let confirmedUsdPurchaseId: string;
  let confirmedUsdPurchaseNumber: string;
  let confirmedVesPurchaseId: string;

  beforeAll(async () => {
    ctx = await openCatalogTestContext('purchasing-w3b');

    const branch = await ctx.db.getRepository(Branch).save(
      ctx.db.getRepository(Branch).create({
        tenantId: ctx.tenantId,
        name: 'Sucursal Norte',
        isActive: true,
      }),
    );
    branchId = branch.id;

    const currencyRepo = ctx.db.getRepository(Currency);
    let usd = await currencyRepo.findOne({ where: { code: 'USD' } });
    if (!usd) {
      usd = await currencyRepo.save(
        currencyRepo.create({
          code: 'USD',
          kind: 'FIAT',
          name: 'Dólar estadounidense',
          symbol: '$',
          precision: 2,
        }),
      );
    }
    let ves = await currencyRepo.findOne({ where: { code: 'VES' } });
    if (!ves) {
      ves = await currencyRepo.save(
        currencyRepo.create({
          code: 'VES',
          kind: 'FIAT',
          name: 'Bolívar venezolano',
          symbol: 'Bs.',
          precision: 2,
        }),
      );
    }
    usdId = usd.id;
    vesId = ves.id;

    const tcRepo = ctx.db.getRepository(TenantCurrency);
    for (const c of [usd, ves]) {
      const existing = await tcRepo.findOne({
        where: { tenantId: ctx.tenantId, currencyId: c.id },
      });
      if (!existing) {
        await tcRepo.save(
          tcRepo.create({
            tenantId: ctx.tenantId,
            currencyId: c.id,
            enabled: true,
          }),
        );
      }
    }

    await ctx.db
      .getRepository(Tenant)
      .update(
        { id: ctx.tenantId },
        { baseCurrencyId: ves.id, defaultCurrencyId: usd.id },
      );

    // Registrar tasa oficial USD -> VES = 52.40 para pruebas históricas
    await ctx.client
      .post('/api/tenants/active/catalogs/exchange-rates')
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({
        sourceCurrencyId: usd.id,
        targetCurrencyId: ves.id,
        provider: 'BCV',
        rate: '52.40',
        effectiveAt: '2026-12-01T12:00:00.000Z',
      })
      .expect(201);

    const client = await ctx.db.getRepository(Client).save(
      ctx.db.getRepository(Client).create({
        tenantId: ctx.tenantId,
        fullName: 'Cliente Corporativo Alfa',
        normalizedName: 'cliente corporativo alfa',
        isActive: true,
        createdByUserId: ctx.owner.id,
        updatedByUserId: ctx.owner.id,
      }),
    );

    const order = await ctx.db.getRepository(Order).save(
      ctx.db.getRepository(Order).create({
        tenantId: ctx.tenantId,
        orderNumber: 'PED-3B01',
        clientId: client.id,
        branchId,
        orderDate: '2026-12-10',
        currencyId: usdId,
        currencyCode: 'USD',
        status: OrderStatus.CONFIRMED,
        paymentStatus: OrderPaymentStatus.UNPAID,
        productionStatus: OrderProductionStatus.PENDING,
        subtotalAmount: '500.00',
        lineDiscountsTotal: '0.00',
        orderDiscountAmount: '0.00',
        discountAmount: '0.00',
        totalAmount: '500.00',
        paidAmount: '0.00',
        balanceAmount: '500.00',
        deliverySnapshot: {
          clientName: client.fullName,
          clientPhone: null,
          clientWhatsapp: null,
          addressLabel: null,
          addressLine: null,
          city: null,
          state: null,
          reference: null,
          contactName: null,
          contactPhone: null,
        },
        ownerUserId: ctx.owner.id,
        createdByUserId: ctx.owner.id,
        updatedByUserId: ctx.owner.id,
      }),
    );
    orderId = order.id;

    const supRes = await ctx.client
      .post(suppliersBase)
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({
        personType: SupplierPersonType.LEGAL,
        name: 'Insumos y Tintas del Sur C.A.',
        documentType: 'J',
        documentNumber: '40998877-1',
      })
      .expect(201);
    supplierId = bodyOf<SupplierResponseDto>(supRes).id;

    // Compra 1 en USD ($300.00) a crédito (UNPAID)
    const p1Res = await ctx.client
      .post(purchasesBase)
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({
        supplierId,
        branchId,
        purchaseDate: '2026-12-12',
        supplierReference: 'FAC-USD-001',
        currencyId: usdId,
        exchangeRateValue: '52.40',
        defaultDestination: PurchaseDestination.INVENTORY,
        confirm: true,
        lines: [
          {
            itemType: PurchaseLineItemType.FREE,
            lineKind: PurchaseLineKind.GOOD,
            description: 'Tinta sublimación CMYK 1L',
            unitSymbol: 'lt',
            quantity: '6',
            unitPrice: '50.00',
            destination: PurchaseDestination.INVENTORY,
          },
        ],
      })
      .expect(201);
    const p1 = bodyOf<PurchaseDetailDto>(p1Res);
    confirmedUsdPurchaseId = p1.id;
    confirmedUsdPurchaseNumber = p1.purchaseNumber;

    // Compra 2 en VES (Bs. 2.620,00) a crédito (UNPAID) para validar separación de saldos por moneda
    const p2Res = await ctx.client
      .post(purchasesBase)
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({
        supplierId,
        branchId,
        purchaseDate: '2026-12-13',
        supplierReference: 'FAC-VES-002',
        currencyId: vesId,
        defaultDestination: PurchaseDestination.INVENTORY,
        confirm: true,
        lines: [
          {
            itemType: PurchaseLineItemType.FREE,
            lineKind: PurchaseLineKind.SERVICE,
            description: 'Servicio de corte local',
            unitSymbol: 'ud',
            quantity: '1',
            unitPrice: '2620.00',
            destination: PurchaseDestination.ORDER,
          },
        ],
      })
      .expect(201);
    confirmedVesPurchaseId = bodyOf<PurchaseDetailDto>(p2Res).id;
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('CREAT-61: gestiona gastos generales y por pedido, convierte a VES, impide duplicar compras y audita anulaciones', async () => {
    // 1. Opciones de formulario
    const optsRes = await ctx.client
      .get(`${expensesBase}/form-options`)
      .auth(ctx.owner.token, { type: 'bearer' })
      .expect(200);
    const opts = bodyOf<ExpenseFormOptionsResponseDto>(optsRes);
    expect(opts.canManage).toBe(true);
    expect(opts.baseCurrencyCode).toBe('VES');
    expect(opts.orders.some((o) => o.id === orderId)).toBe(true);

    // 2. Bloquear gasto ORDER sin orderId
    await ctx.client
      .post(expensesBase)
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({
        expenseDate: '2026-12-14',
        concept: 'Motorizado entrega urgente',
        category: ExpenseCategory.TRANSPORT,
        scope: ExpenseScope.ORDER,
        currencyId: usdId,
        amount: '15.00',
      })
      .expect(400);

    // 3. Impedir duplicar una compra registrada como gasto
    await ctx.client
      .post(expensesBase)
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({
        expenseDate: '2026-12-14',
        concept: 'Intento duplicar compra',
        category: ExpenseCategory.CONSUMABLES,
        scope: ExpenseScope.GENERAL,
        currencyId: usdId,
        amount: '300.00',
        receiptReference: confirmedUsdPurchaseNumber,
      })
      .expect(400);

    // 4. Crear gasto general en USD (resuelve tasa BCV 52.40 -> 5240.00 VES)
    const expGeneralRes = await ctx.client
      .post(expensesBase)
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({
        expenseDate: '2026-12-14',
        concept: 'Servicio eléctrico taller diciembre',
        category: ExpenseCategory.ELECTRICITY,
        scope: ExpenseScope.GENERAL,
        branchId,
        currencyId: usdId,
        amount: '100.00',
        paymentMethod: PurchasingPaymentMethod.PAGO_MOVIL,
        receiptReference: 'REC-ELEC-01',
      })
      .expect(201);
    const expGeneral = bodyOf<ExpenseResponseDto>(expGeneralRes);
    expect(expGeneral.expenseNumber).toBe('GST-0001');
    expect(expGeneral.currencyCode).toBe('USD');
    expect(expGeneral.amount).toBe('100.00');
    expect(expGeneral.baseCurrencyCode).toBe('VES');
    expect(expGeneral.baseAmount).toBe('5240.00');
    expect(expGeneral.status).toBe(ExpenseStatus.POSTED);

    // 5. Crear gasto asociado a pedido en VES
    const expOrderRes = await ctx.client
      .post(expensesBase)
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({
        expenseDate: '2026-12-14',
        concept: 'Envío expreso del pedido PED-3B01',
        category: ExpenseCategory.TRANSPORT,
        scope: ExpenseScope.ORDER,
        orderId,
        supplierId,
        currencyId: vesId,
        amount: '780.00',
        paymentMethod: PurchasingPaymentMethod.TRANSFER,
      })
      .expect(201);
    const expOrder = bodyOf<ExpenseResponseDto>(expOrderRes);
    expect(expOrder.expenseNumber).toBe('GST-0002');
    expect(expOrder.orderNumber).toBe('PED-3B01');
    expect(expOrder.baseAmount).toBe('780.00');

    // 6. Editar gasto general
    const updatedRes = await ctx.client
      .patch(`${expensesBase}/${expGeneral.id}`)
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({
        amount: '120.00',
        notes: 'Ajustado con factura definitiva',
      })
      .expect(200);
    const updated = bodyOf<ExpenseResponseDto>(updatedRes);
    expect(updated.amount).toBe('120.00');
    expect(updated.baseAmount).toBe('6288.00');

    // 7. Listar paginado con totales separados por moneda (sin mezclar USD y VES)
    const listRes = await ctx.client
      .get(expensesBase)
      .query({ page: 1, pageSize: 5 })
      .auth(ctx.owner.token, { type: 'bearer' })
      .expect(200);
    const page = bodyOf<ExpensePageDto>(listRes);
    expect(page.total).toBe(2);
    expect(page.stats.totalPosted).toBe(2);
    expect(page.stats.generalCount).toBe(1);
    expect(page.stats.orderCount).toBe(1);
    expect(page.stats.totalsByCurrency).toEqual([
      { currencyCode: 'USD', totalAmount: '120.00', count: 1 },
      { currencyCode: 'VES', totalAmount: '780.00', count: 1 },
    ]);

    // 8. Permisos VIEWER (403) y aislamiento multi-tenant (404)
    await ctx.client
      .post(expensesBase)
      .auth(ctx.viewer.token, { type: 'bearer' })
      .send({
        expenseDate: '2026-12-14',
        concept: 'No permitido',
        category: ExpenseCategory.OTHER,
        scope: ExpenseScope.GENERAL,
        currencyId: usdId,
        amount: '5.00',
      })
      .expect(403);

    await ctx.client
      .get(`${expensesBase}/${expGeneral.id}`)
      .auth(ctx.foreign.token, { type: 'bearer' })
      .expect(404);

    // 9. Anular gasto exige motivo y registra auditoría CRX-010
    await ctx.client
      .post(`${expensesBase}/${expGeneral.id}/cancel`)
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({ reason: '   ' })
      .expect(400);

    const cancelledRes = await ctx.client
      .post(`${expensesBase}/${expGeneral.id}/cancel`)
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({ reason: 'Comprobante duplicado por caja chica' })
      .expect(200);
    const cancelled = bodyOf<ExpenseResponseDto>(cancelledRes);
    expect(cancelled.status).toBe(ExpenseStatus.CANCELLED);
    expect(cancelled.cancellationReason).toBe(
      'Comprobante duplicado por caja chica',
    );

    const auditCount = await ctx.db.getRepository(AuditLog).count({
      where: {
        tenantId: ctx.tenantId,
        entityType: 'Expense',
        entityId: expGeneral.id,
      },
    });
    expect(auditCount).toBe(3);
  });

  it('CREAT-65: registra pagos multimoneda, idempotencia, control de sobrepago, reversión auditada y cuentas por pagar sin mezclar monedas', async () => {
    // 1. Verificar saldo inicial en Cuentas por pagar (2 compras: 300.00 USD y 2620.00 VES)
    const initialPayablesRes = await ctx.client
      .get(payablesBase)
      .auth(ctx.owner.token, { type: 'bearer' })
      .expect(200);
    const initialPayables = bodyOf<PayablesPageDto>(initialPayablesRes);
    expect(initialPayables.summary.pendingPurchasesCount).toBe(2);
    expect(initialPayables.summary.unpaidCount).toBe(2);
    expect(initialPayables.summary.partialCount).toBe(0);
    expect(initialPayables.summary.balancesByCurrency).toEqual([
      {
        currencyCode: 'USD',
        totalAmount: '300.00',
        paidAmount: '0.00',
        balanceAmount: '300.00',
        count: 1,
      },
      {
        currencyCode: 'VES',
        totalAmount: '2620.00',
        paidAmount: '0.00',
        balanceAmount: '2620.00',
        count: 1,
      },
    ]);

    // 2. Resolver tasa sugerida para pagar compra USD en VES (debe sugerir 52.40 y DIVIDE)
    const rateRes = await ctx.client
      .get(`${payablesBase}/resolve-rate`)
      .query({
        purchaseId: confirmedUsdPurchaseId,
        currencyId: vesId,
        paymentDate: '2026-12-15',
      })
      .auth(ctx.owner.token, { type: 'bearer' })
      .expect(200);
    const rate = bodyOf<ResolvedPaymentRateDto>(rateRes);
    expect(rate.sameCurrency).toBe(false);
    expect(rate.exchangeRateValue).toBe('52.40000000');
    expect(rate.rateDirection).toBe(PaymentRateDirection.DIVIDE);

    // 3. Pago parcial en VES para compra USD: 6288.00 VES / 52.40 = 120.00 USD
    const idemKey = 'pay-w3b-001';
    const p1Res = await ctx.client
      .post(`${purchasesBase}/${confirmedUsdPurchaseId}/payments`)
      .auth(ctx.owner.token, { type: 'bearer' })
      .set('Idempotency-Key', idemKey)
      .send({
        paymentMethod: PurchasingPaymentMethod.PAGO_MOVIL,
        currencyId: vesId,
        amount: '6288.00',
        exchangeRateValue: '52.40',
        rateDirection: PaymentRateDirection.DIVIDE,
        reference: 'PM-884411',
        paymentDate: '2026-12-15',
        notes: 'Primer abono en bolívares',
      })
      .expect(201);
    const afterP1 = bodyOf<PurchaseDetailDto>(p1Res);
    expect(afterP1.paymentStatus).toBe(PurchasePaymentStatus.PARTIAL);
    expect(afterP1.paidAmount).toBe('120.00');
    expect(afterP1.balanceAmount).toBe('180.00');
    expect(afterP1.payments).toHaveLength(1);
    expect(afterP1.payments[0].purchaseCurrencyAmount).toBe('120.00');
    expect(afterP1.payments[0].currencyCode).toBe('VES');
    const firstPaymentId = afterP1.payments[0].id;

    // 4. Replay idempotente no duplica el pago ni cambia el saldo
    const replayRes = await ctx.client
      .post(`${purchasesBase}/${confirmedUsdPurchaseId}/payments`)
      .auth(ctx.owner.token, { type: 'bearer' })
      .set('Idempotency-Key', idemKey)
      .send({
        paymentMethod: PurchasingPaymentMethod.PAGO_MOVIL,
        currencyId: vesId,
        amount: '6288.00',
        exchangeRateValue: '52.40',
        rateDirection: PaymentRateDirection.DIVIDE,
        reference: 'PM-884411',
        paymentDate: '2026-12-15',
      })
      .expect(201);
    const afterReplay = bodyOf<PurchaseDetailDto>(replayRes);
    expect(afterReplay.payments).toHaveLength(1);
    expect(afterReplay.balanceAmount).toBe('180.00');

    // 5. Referencia duplicada en otro pago activo es rechazada (409)
    await ctx.client
      .post(`${purchasesBase}/${confirmedUsdPurchaseId}/payments`)
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({
        paymentMethod: PurchasingPaymentMethod.PAGO_MOVIL,
        currencyId: usdId,
        amount: '10.00',
        reference: 'pm-884411',
        paymentDate: '2026-12-15',
      })
      .expect(409);

    // 6. Sobrepago rechazado (saldo restante es 180.00 USD)
    await ctx.client
      .post(`${purchasesBase}/${confirmedUsdPurchaseId}/payments`)
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({
        paymentMethod: PurchasingPaymentMethod.ZELLE,
        currencyId: usdId,
        amount: '185.00',
        reference: 'ZELLE-OVER',
        paymentDate: '2026-12-15',
      })
      .expect(400);

    // 7. Segundo pago completando el saldo (180.00 USD -> PAID)
    const p2Res = await ctx.client
      .post(`${purchasesBase}/${confirmedUsdPurchaseId}/payments`)
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({
        paymentMethod: PurchasingPaymentMethod.ZELLE,
        currencyId: usdId,
        amount: '180.00',
        reference: 'ZELLE-9901',
        paymentDate: '2026-12-16',
      })
      .expect(201);
    const afterP2 = bodyOf<PurchaseDetailDto>(p2Res);
    expect(afterP2.paymentStatus).toBe(PurchasePaymentStatus.PAID);
    expect(afterP2.paidAmount).toBe('300.00');
    expect(afterP2.balanceAmount).toBe('0.00');
    expect(afterP2.payments).toHaveLength(2);

    // 8. Reversión auditada del primer pago (120.00 USD -> regresa a PARTIAL con saldo 120.00)
    await ctx.client
      .post(
        `${purchasesBase}/${confirmedUsdPurchaseId}/payments/${firstPaymentId}/reverse`,
      )
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({ reason: 'Pago móvil devuelto por banco emisor' })
      .expect(200);

    const afterRevRes = await ctx.client
      .get(`${purchasesBase}/${confirmedUsdPurchaseId}`)
      .auth(ctx.owner.token, { type: 'bearer' })
      .expect(200);
    const afterRev = bodyOf<PurchaseDetailDto>(afterRevRes);
    expect(afterRev.paymentStatus).toBe(PurchasePaymentStatus.PARTIAL);
    expect(afterRev.paidAmount).toBe('180.00');
    expect(afterRev.balanceAmount).toBe('120.00');
    const reversedRec = afterRev.payments.find((p) => p.id === firstPaymentId);
    expect(reversedRec?.status).toBe(PurchasePaymentRecordStatus.REVERSED);
    expect(
      afterRev.events.some(
        (e) => e.eventType === PurchaseEventType.PURCHASE_PAYMENT_REVERSED,
      ),
    ).toBe(true);

    // 9. Historial paginado de pagos del proveedor
    const supPayRes = await ctx.client
      .get(`${payablesBase}/suppliers/${supplierId}/payments`)
      .query({ page: 1, pageSize: 10 })
      .auth(ctx.owner.token, { type: 'bearer' })
      .expect(200);
    const supPay = bodyOf<SupplierPaymentsPageDto>(supPayRes);
    expect(supPay.total).toBe(2);

    // 10. Permisos VIEWER (403) y aislamiento multi-tenant (404)
    await ctx.client
      .post(`${purchasesBase}/${confirmedVesPurchaseId}/payments`)
      .auth(ctx.viewer.token, { type: 'bearer' })
      .send({
        paymentMethod: PurchasingPaymentMethod.CASH,
        currencyId: vesId,
        amount: '100.00',
        paymentDate: '2026-12-16',
      })
      .expect(403);

    await ctx.client
      .get(`${payablesBase}/suppliers/${supplierId}/payments`)
      .auth(ctx.foreign.token, { type: 'bearer' })
      .expect(404);

    // 11. Auditoría CRX-010 registrada para pagos y reversiones
    const paymentAudits = await ctx.db.getRepository(AuditLog).count({
      where: {
        tenantId: ctx.tenantId,
        entityType: 'PurchasePayment',
      },
    });
    expect(paymentAudits).toBeGreaterThanOrEqual(3);
  });
});
