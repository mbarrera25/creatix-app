import request from 'supertest';
import { Currency } from '../src/modules/catalogs/currency.entity';
import { TenantCurrency } from '../src/modules/catalogs/tenant-currency.entity';
import {
  UnitDimension,
  UnitOfMeasure,
  UnitOrigin,
} from '../src/modules/catalogs/unit-of-measure.entity';
import { InventoryMovement } from '../src/modules/inventory/inventory-movement.entity';
import {
  InventoryControl,
  Product,
  ProductType,
  ProductVariant,
  SupplyPreference,
} from '../src/modules/products/product.entity';
import {
  PurchaseCatalogVariantOptionDto,
  PurchaseDetailDto,
  PurchaseFormOptionsResponseDto,
  PurchasePageDto,
} from '../src/modules/purchasing/purchase.dto';
import {
  PurchaseDestination,
  PurchaseEventType,
  PurchaseLineItemType,
  PurchaseLineKind,
  PurchasePaymentStatus,
  PurchaseReceptionStatus,
  PurchaseStatus,
} from '../src/modules/purchasing/purchase.entity';
import {
  SupplierDetailResponseDto,
  SupplierResponseDto,
} from '../src/modules/purchasing/supplier.dto';
import {
  SupplierDocumentType,
  SupplierPersonType,
} from '../src/modules/purchasing/supplier.entity';
import { AuditLog } from '../src/modules/tenants/audit-log.entity';
import { Branch } from '../src/modules/tenants/branch.entity';
import { Tenant } from '../src/modules/tenants/tenant.entity';
import { bodyOf, openCatalogTestContext } from './support/catalog-test-context';

describe('Sprint 6 Ola 2 — Registro y detalle de compras (CREAT-57, CREAT-58)', () => {
  let ctx: Awaited<ReturnType<typeof openCatalogTestContext>>;
  const purchasesBase = '/api/tenants/active/purchases';
  const suppliersBase = '/api/tenants/active/suppliers';

  let branchId: string;
  let usdId: string;
  let vesId: string;
  let unitId: string;
  let productId: string;
  let variantId: string;

  beforeAll(async () => {
    ctx = await openCatalogTestContext('purchasing-w2');

    // Prepare branch, USD + VES currencies, unit, and a raw material (non-sellable) catalog product + variant
    const branchRepo = ctx.db.getRepository(Branch);
    const branch = await branchRepo.save(
      branchRepo.create({
        tenantId: ctx.tenantId,
        name: 'Sucursal Centro',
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
          isActive: true,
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
          isActive: true,
        }),
      );
    }
    usdId = usd.id;
    vesId = ves.id;

    const tcRepo = ctx.db.getRepository(TenantCurrency);
    for (const cId of [usdId, vesId]) {
      const exists = await tcRepo.findOne({
        where: { tenantId: ctx.tenantId, currencyId: cId },
      });
      if (!exists) {
        await tcRepo.save(
          tcRepo.create({
            tenantId: ctx.tenantId,
            currencyId: cId,
            enabled: true,
          }),
        );
      }
    }
    await ctx.db.getRepository(Tenant).update(ctx.tenantId, {
      defaultCurrencyId: usdId,
      baseCurrencyId: vesId,
    });

    const unitRepo = ctx.db.getRepository(UnitOfMeasure);
    let unit = await unitRepo.findOne({
      where: { origin: UnitOrigin.STANDARD, isActive: true },
    });
    if (!unit) {
      unit = await unitRepo.save(
        unitRepo.create({
          tenantId: ctx.tenantId,
          name: 'Unidad prueba',
          code: `U${Date.now().toString().slice(-6)}`,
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

    const productRepo = ctx.db.getRepository(Product);
    const product = await productRepo.save(
      productRepo.create({
        tenantId: ctx.tenantId,
        code: 'INS-FRAN',
        name: 'Franela Algodón Peinado Base',
        baseUnitId: unitId,
        type: ProductType.RAW_MATERIAL,
        inventoryControl: InventoryControl.EXACT,
        supplyPreference: SupplyPreference.STOCK,
        sellable: false,
        purchasable: true,
        customizable: false,
        manufacturable: false,
        isActive: true,
      }),
    );
    productId = product.id;

    const variantRepo = ctx.db.getRepository(ProductVariant);
    const variant = await variantRepo.save(
      variantRepo.create({
        tenantId: ctx.tenantId,
        productId: product.id,
        combinationKey: 'default',
        isActive: true,
      }),
    );
    variantId = variant.id;
  });

  afterAll(async () => {
    if (ctx) await ctx.close();
  });

  it('CREAT-57 & CREAT-58: borrador, líneas catálogo/libres (bien y servicio), totales exactos, confirmación sin stock ni pago, anulación trazable, permisos y aislamiento', async () => {
    const server = ctx.app.getHttpServer();

    // 1. Crear proveedor de prueba (Ola 1)
    const supplier = bodyOf<SupplierResponseDto>(
      await request(server)
        .post(suppliersBase)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          personType: SupplierPersonType.LEGAL,
          name: 'Textiles Caracas C.A.',
          documentType: SupplierDocumentType.J,
          documentNumber: '40291834-2',
        })
        .expect(201),
    );

    // 2. Consultar form-options y variantes de catálogo (incluye materias primas no vendibles)
    const options = bodyOf<PurchaseFormOptionsResponseDto>(
      await request(server)
        .get(`${purchasesBase}/form-options`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .expect(200),
    );
    expect(options.canManage).toBe(true);
    expect(options.branches.some((b) => b.id === branchId)).toBe(true);
    expect(options.suppliers.some((s) => s.id === supplier.id)).toBe(true);
    expect(options.baseCurrencyCode).toBe('VES');

    const catalog = bodyOf<PurchaseCatalogVariantOptionDto[]>(
      await request(server)
        .get(`${purchasesBase}/catalog-variants`)
        .query({ search: 'Franela' })
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .expect(200),
    );
    expect(catalog.some((c) => c.variantId === variantId)).toBe(true);

    // 3. Validaciones negativas: confirmar sin líneas o artículo libre sin descripción
    await request(server)
      .post(purchasesBase)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({
        supplierId: supplier.id,
        branchId,
        purchaseDate: '2026-12-17',
        currencyId: usdId,
        exchangeRateValue: '52.40',
        confirm: true,
        lines: [],
      })
      .expect(400);

    await request(server)
      .post(purchasesBase)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({
        supplierId: supplier.id,
        branchId,
        purchaseDate: '2026-12-17',
        currencyId: usdId,
        exchangeRateValue: '52.40',
        lines: [
          {
            itemType: PurchaseLineItemType.FREE,
            quantity: '2',
            unitPrice: '10.00',
          },
        ],
      })
      .expect(400);

    // 4. Crear borrador con 1 línea de catálogo (bien -> INVENTORY) + 2 líneas libres (bien -> INTERNAL_CONSUMPTION y servicio -> ORDER)
    const draft = bodyOf<PurchaseDetailDto>(
      await request(server)
        .post(purchasesBase)
        .set('Authorization', `Bearer ${ctx.member.token}`)
        .send({
          supplierId: supplier.id,
          branchId,
          purchaseDate: '2026-12-17',
          supplierReference: 'FAC-00918',
          currencyId: usdId,
          exchangeRateValue: '52.40',
          purchaseDiscountAmount: '2.50',
          notes: 'Compra mixta catálogo y libre',
          confirm: false,
          lines: [
            {
              itemType: PurchaseLineItemType.CATALOG,
              lineKind: PurchaseLineKind.GOOD,
              productId,
              variantId,
              unitOfMeasureId: unitId,
              quantity: '20',
              unitPrice: '4.00',
              lineDiscountAmount: '0.00',
              destination: PurchaseDestination.INVENTORY,
            },
            {
              itemType: PurchaseLineItemType.FREE,
              lineKind: PurchaseLineKind.GOOD,
              description: 'Cinta térmica resistente 10mm',
              variantLabel: 'Rollo 33m',
              unitSymbol: 'rollo',
              quantity: '5',
              unitPrice: '3.50',
              lineDiscountAmount: '0.50',
              destination: PurchaseDestination.INTERNAL_CONSUMPTION,
            },
            {
              itemType: PurchaseLineItemType.FREE,
              lineKind: PurchaseLineKind.SERVICE,
              description: 'Servicio de estampado DTF externo',
              unitSymbol: 'serv',
              quantity: '2',
              unitPrice: '15.00',
              lineDiscountAmount: '2.00',
              destination: PurchaseDestination.ORDER,
            },
          ],
        })
        .expect(201),
    );

    // Expected math:
    // Line 1: 20 * 4.00 = 80.00 - 0.00 = 80.00
    // Line 2: 5 * 3.50 = 17.50 - 0.50 = 17.00
    // Line 3: 2 * 15.00 = 30.00 - 2.00 = 28.00
    // Subtotal gross = 127.50 | Line discounts = 2.50 | General discount = 2.50 | Total discount = 5.00
    // Total = 122.50 USD | VES @ 52.40 = 6419.00 VES
    expect(draft.purchaseNumber).toBe('CMP-0001');
    expect(draft.status).toBe(PurchaseStatus.DRAFT);
    expect(draft.receptionStatus).toBe(PurchaseReceptionStatus.NOT_APPLICABLE);
    expect(draft.paymentStatus).toBe(PurchasePaymentStatus.UNPAID);
    expect(draft.subtotalAmount).toBe('127.50');
    expect(draft.lineDiscountsTotal).toBe('2.50');
    expect(draft.purchaseDiscountAmount).toBe('2.50');
    expect(draft.discountAmount).toBe('5.00');
    expect(draft.totalAmount).toBe('122.50');
    expect(draft.baseTotalAmount).toBe('6419.00');
    expect(draft.paidAmount).toBe('0.00');
    expect(draft.balanceAmount).toBe('122.50');
    expect(draft.lines).toHaveLength(3);
    expect(draft.lines[0].itemType).toBe(PurchaseLineItemType.CATALOG);
    expect(draft.lines[1].itemType).toBe(PurchaseLineItemType.FREE);
    expect(draft.lines[2].lineKind).toBe(PurchaseLineKind.SERVICE);

    // 5. Confirmar compra: NO debe generar movimientos de inventario ni pagos
    const movementsBefore = await ctx.db
      .getRepository(InventoryMovement)
      .count({ where: { tenantId: ctx.tenantId } });

    const confirmed = bodyOf<PurchaseDetailDto>(
      await request(server)
        .post(`${purchasesBase}/${draft.id}/confirm`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .expect(200),
    );
    expect(confirmed.status).toBe(PurchaseStatus.CONFIRMED);
    expect(confirmed.receptionStatus).toBe(PurchaseReceptionStatus.PENDING);
    expect(confirmed.paymentStatus).toBe(PurchasePaymentStatus.UNPAID);
    expect(confirmed.paidAmount).toBe('0.00');
    expect(confirmed.balanceAmount).toBe('122.50');
    expect(confirmed.confirmedAt).toBeTruthy();

    const movementsAfter = await ctx.db
      .getRepository(InventoryMovement)
      .count({ where: { tenantId: ctx.tenantId } });
    expect(movementsAfter).toBe(movementsBefore);

    // 6. No se permite editar compra confirmada
    await request(server)
      .patch(`${purchasesBase}/${confirmed.id}`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({ notes: 'Intento editar confirmada' })
      .expect(400);

    // 7. Verificar conteo real y saldo en Proveedor (integración Ola 1 + Ola 2)
    const supplierDetail = bodyOf<SupplierDetailResponseDto>(
      await request(server)
        .get(`${suppliersBase}/${supplier.id}`)
        .set('Authorization', `Bearer ${ctx.viewer.token}`)
        .expect(200),
    );
    expect(supplierDetail.purchasesCount).toBe(1);
    expect(supplierDetail.pendingBalancesByCurrency).toEqual([
      { currencyCode: 'USD', amount: '122.50' },
    ]);

    // 8. Segunda compra solo de servicios -> al confirmar receptionStatus = NOT_APPLICABLE
    const servicePurchase = bodyOf<PurchaseDetailDto>(
      await request(server)
        .post(purchasesBase)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          supplierId: supplier.id,
          branchId,
          purchaseDate: '2026-12-17',
          currencyId: usdId,
          exchangeRateValue: '52.40',
          confirm: true,
          lines: [
            {
              itemType: PurchaseLineItemType.FREE,
              lineKind: PurchaseLineKind.SERVICE,
              description: 'Corte láser tercerizado',
              quantity: '1',
              unitPrice: '50.00',
              destination: PurchaseDestination.ORDER,
            },
          ],
        })
        .expect(201),
    );
    expect(servicePurchase.purchaseNumber).toBe('CMP-0002');
    expect(servicePurchase.status).toBe(PurchaseStatus.CONFIRMED);
    expect(servicePurchase.receptionStatus).toBe(
      PurchaseReceptionStatus.NOT_APPLICABLE,
    );

    // 9. Listado paginado 5/10/20/50 y filtros
    const page = bodyOf<PurchasePageDto>(
      await request(server)
        .get(purchasesBase)
        .query({
          page: 1,
          pageSize: 5,
          supplierId: supplier.id,
          status: PurchaseStatus.CONFIRMED,
          destination: PurchaseDestination.ORDER,
        })
        .set('Authorization', `Bearer ${ctx.viewer.token}`)
        .expect(200),
    );
    expect(page.total).toBe(2);
    expect(page.pageSize).toBe(5);
    expect(page.stats.confirmed).toBe(2);
    expect(page.stats.pendingReception).toBe(1);
    expect(page.stats.pendingPayment).toBe(2);

    // 10. Anulación trazable (motivo obligatorio)
    await request(server)
      .post(`${purchasesBase}/${servicePurchase.id}/cancel`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({ reason: '   ' })
      .expect(400);

    const cancelled = bodyOf<PurchaseDetailDto>(
      await request(server)
        .post(`${purchasesBase}/${servicePurchase.id}/cancel`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({ reason: 'Error en factura del proveedor' })
        .expect(200),
    );
    expect(cancelled.status).toBe(PurchaseStatus.CANCELLED);
    expect(cancelled.balanceAmount).toBe('0.00');
    expect(cancelled.cancellationReason).toBe('Error en factura del proveedor');
    expect(
      cancelled.events.some(
        (e) => e.eventType === PurchaseEventType.PURCHASE_CANCELLED,
      ),
    ).toBe(true);

    // 11. Permisos VIEWER (403 en mutaciones) y aislamiento multiempresa (404)
    await request(server)
      .post(purchasesBase)
      .set('Authorization', `Bearer ${ctx.viewer.token}`)
      .send({
        supplierId: supplier.id,
        branchId,
        purchaseDate: '2026-12-17',
        currencyId: usdId,
        lines: [],
      })
      .expect(403);

    await request(server)
      .post(`${purchasesBase}/${confirmed.id}/cancel`)
      .set('Authorization', `Bearer ${ctx.viewer.token}`)
      .send({ reason: 'No autorizado' })
      .expect(403);

    await request(server)
      .get(`${purchasesBase}/${confirmed.id}`)
      .set('Authorization', `Bearer ${ctx.foreign.token}`)
      .expect(404);

    // 12. Auditoría CRX-010 registrada en DB
    const auditLogs = await ctx.db.getRepository(AuditLog).find({
      where: { tenantId: ctx.tenantId, entityId: servicePurchase.id },
    });
    expect(auditLogs.map((l) => l.action)).toEqual(
      expect.arrayContaining([
        'PURCHASING_PURCHASE_CREATED',
        'PURCHASING_PURCHASE_CONFIRMED',
        'PURCHASING_PURCHASE_CANCELLED',
      ]),
    );
  });
});
