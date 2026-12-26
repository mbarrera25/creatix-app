import request from 'supertest';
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
import { InventoryBalance } from '../src/modules/inventory/inventory-balance.entity';
import {
  InventoryMovement,
  InventoryMovementDirection,
  InventoryMovementSource,
  InventoryMovementType,
} from '../src/modules/inventory/inventory-movement.entity';
import { InventoryMovementsService } from '../src/modules/inventory/inventory-movements.service';
import { WarehouseLocation } from '../src/modules/inventory/warehouse-location.entity';
import {
  Warehouse,
  WarehouseType,
} from '../src/modules/inventory/warehouse.entity';
import {
  InventoryControl,
  Product,
  ProductType,
  ProductVariant,
  SupplyPreference,
} from '../src/modules/products/product.entity';
import {
  PurchaseOrderOptionDto,
  PurchaseReceptionWarehouseOptionDto,
} from '../src/modules/purchasing/purchase-operations.dto';
import { PurchaseReceptionRecordStatus } from '../src/modules/purchasing/purchase-operations.entity';
import {
  PurchaseDetailDto,
  PurchasePageDto,
} from '../src/modules/purchasing/purchase.dto';
import {
  PurchaseDestination,
  PurchaseEventType,
  PurchaseLineItemType,
  PurchaseLineKind,
  PurchaseReceptionStatus,
} from '../src/modules/purchasing/purchase.entity';
import { SupplierResponseDto } from '../src/modules/purchasing/supplier.dto';
import { SupplierPersonType } from '../src/modules/purchasing/supplier.entity';
import { AuditLog } from '../src/modules/tenants/audit-log.entity';
import { Branch } from '../src/modules/tenants/branch.entity';
import { Tenant } from '../src/modules/tenants/tenant.entity';
import { bodyOf, openCatalogTestContext } from './support/catalog-test-context';

describe('Sprint 6 Ola 3A — Compras por pedido y recepción a inventario (CREAT-59, CREAT-60)', () => {
  let ctx: Awaited<ReturnType<typeof openCatalogTestContext>>;
  const purchasesBase = '/api/tenants/active/purchases';
  const suppliersBase = '/api/tenants/active/suppliers';

  let branchId: string;
  let warehouseId: string;
  let locationId: string;
  let usdId: string;
  let vesId: string;
  let unitId: string;
  let productId: string;
  let variantId: string;
  let orderIds: string[] = [];

  beforeAll(async () => {
    ctx = await openCatalogTestContext('purchasing-w3a');

    const branch = await ctx.db.getRepository(Branch).save(
      ctx.db.getRepository(Branch).create({
        tenantId: ctx.tenantId,
        name: 'Sucursal Centro',
        isActive: true,
      }),
    );
    branchId = branch.id;

    const warehouse = await ctx.db.getRepository(Warehouse).save(
      ctx.db.getRepository(Warehouse).create({
        tenantId: ctx.tenantId,
        branchId: branch.id,
        code: 'ALM-CTR',
        name: 'Almacén Principal',
        type: WarehouseType.PHYSICAL,
        isTransit: false,
        isActive: true,
      }),
    );
    warehouseId = warehouse.id;

    const loc = await ctx.db.getRepository(WarehouseLocation).save(
      ctx.db.getRepository(WarehouseLocation).create({
        tenantId: ctx.tenantId,
        warehouseId: warehouse.id,
        code: 'GEN',
        name: 'General',
        isDefault: true,
        isActive: true,
      }),
    );
    locationId = loc.id;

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

    const product = await ctx.db.getRepository(Product).save(
      ctx.db.getRepository(Product).create({
        tenantId: ctx.tenantId,
        code: 'FRAN-BL',
        name: 'Franela Algodón Peinado Blanca',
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
        combinationKey: 'blanca-m',
        isActive: true,
      }),
    );
    variantId = variant.id;

    // 3 pedidos de clientes sin stock previo (ejemplo Stitch: 9 + 5 + 4 = 18 de 20)
    const client = await ctx.db.getRepository(Client).save(
      ctx.db.getRepository(Client).create({
        tenantId: ctx.tenantId,
        fullName: 'Valeria Mendoza',
        normalizedName: 'valeria mendoza',
        isActive: true,
        createdByUserId: ctx.owner.id,
        updatedByUserId: ctx.owner.id,
      }),
    );

    const orderRepo = ctx.db.getRepository(Order);
    orderIds = [];
    for (const num of ['PED-0012', 'PED-0015', 'PED-0018']) {
      const ord = await orderRepo.save(
        orderRepo.create({
          tenantId: ctx.tenantId,
          orderNumber: num,
          clientId: client.id,
          branchId,
          orderDate: '2026-12-17',
          currencyId: usdId,
          currencyCode: 'USD',
          status: OrderStatus.CONFIRMED,
          paymentStatus: OrderPaymentStatus.UNPAID,
          productionStatus: OrderProductionStatus.PENDING,
          subtotalAmount: '100.00',
          lineDiscountsTotal: '0.00',
          orderDiscountAmount: '0.00',
          discountAmount: '0.00',
          totalAmount: '100.00',
          paidAmount: '0.00',
          balanceAmount: '100.00',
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
      orderIds.push(ord.id);
    }
  });

  afterAll(async () => {
    if (ctx) await ctx.close();
  });

  it('CREAT-59 & CREAT-60: distribución exacta multi-pedido sin excedentes ni mutar pedido, recepción parcial/total idempotente por motor CREAT-29, reversión auditada y protección contra stock negativo', async () => {
    const server = ctx.app.getHttpServer();

    const supplier = bodyOf<SupplierResponseDto>(
      await request(server)
        .post(suppliersBase)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          personType: SupplierPersonType.LEGAL,
          name: 'Textiles Caracas C.A.',
        })
        .expect(201),
    );

    // 1. Opciones de pedidos y almacenes físicos
    const orderOpts = bodyOf<PurchaseOrderOptionDto[]>(
      await request(server)
        .get(`${purchasesBase}/order-options`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .expect(200),
    );
    expect(orderOpts.length).toBeGreaterThanOrEqual(3);

    const whOpts = bodyOf<PurchaseReceptionWarehouseOptionDto[]>(
      await request(server)
        .get(`${purchasesBase}/reception-options`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .expect(200),
    );
    expect(whOpts.some((w) => w.id === warehouseId)).toBe(true);

    // 2. Crear y confirmar compra: 20 franelas ($4.00 = $80.00 USD) + 1 servicio libre ($30.00)
    const purchase = bodyOf<PurchaseDetailDto>(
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
              itemType: PurchaseLineItemType.CATALOG,
              lineKind: PurchaseLineKind.GOOD,
              productId,
              variantId,
              unitOfMeasureId: unitId,
              quantity: '20',
              unitPrice: '4.00',
              destination: PurchaseDestination.ORDER,
            },
            {
              itemType: PurchaseLineItemType.FREE,
              lineKind: PurchaseLineKind.SERVICE,
              description: 'Estampado DTF tercerizado',
              quantity: '1',
              unitPrice: '30.00',
              destination: PurchaseDestination.ORDER,
            },
          ],
        })
        .expect(201),
    );
    expect(purchase.receptionStatus).toBe(PurchaseReceptionStatus.PENDING);
    const franelaLine = purchase.lines[0];
    const serviceLine = purchase.lines[1];

    // 3. CREAT-59: Rechazar excedente (> 20)
    await request(server)
      .put(
        `${purchasesBase}/${purchase.id}/lines/${franelaLine.id}/allocations`,
      )
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({
        allocations: [
          { orderId: orderIds[0], quantity: '12' },
          { orderId: orderIds[1], quantity: '10' },
        ],
      })
      .expect(400);

    // 4. CREAT-59: Distribuir 9 + 5 + 4 = 18 de 20 (quedan 2 sin asignar)
    const afterAlloc = bodyOf<PurchaseDetailDto>(
      await request(server)
        .put(
          `${purchasesBase}/${purchase.id}/lines/${franelaLine.id}/allocations`,
        )
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          allocations: [
            { orderId: orderIds[0], quantity: '9' },
            { orderId: orderIds[1], quantity: '5' },
            { orderId: orderIds[2], quantity: '4' },
          ],
        })
        .expect(200),
    );
    expect(afterAlloc.lines[0].assignedQuantity).toBe('18');
    expect(afterAlloc.allocations).toHaveLength(3);
    expect(afterAlloc.allocations.map((a) => a.allocatedAmount)).toEqual([
      '36.00',
      '20.00',
      '16.00',
    ]);
    expect(afterAlloc.associatedOrderNumbers).toEqual([
      'PED-0012',
      'PED-0015',
      'PED-0018',
    ]);

    // Verificar que el estado del pedido NO cambió automáticamente
    const order0 = await ctx.db
      .getRepository(Order)
      .findOneOrFail({ where: { id: orderIds[0] } });
    expect(order0.status).toBe(OrderStatus.CONFIRMED);
    expect(order0.productionStatus).toBe(OrderProductionStatus.PENDING);

    // Filtro por orderId en listado de compras
    const byOrder = bodyOf<PurchasePageDto>(
      await request(server)
        .get(purchasesBase)
        .query({ orderId: orderIds[1] })
        .set('Authorization', `Bearer ${ctx.viewer.token}`)
        .expect(200),
    );
    expect(byOrder.total).toBe(1);
    expect(byOrder.items[0].id).toBe(purchase.id);

    // 5. CREAT-60: Rechazar recepción de artículo libre / servicio
    await request(server)
      .post(`${purchasesBase}/${purchase.id}/receptions`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({
        warehouseId,
        locationId,
        receptionDate: '2026-12-17',
        lines: [{ purchaseLineId: serviceLine.id, quantity: '1' }],
      })
      .expect(400);

    // 6. CREAT-60: Recepción parcial idempotente (12 de 20)
    const idemKey = `rec-partial-${Date.now()}`;
    const afterPartial = bodyOf<PurchaseDetailDto>(
      await request(server)
        .post(`${purchasesBase}/${purchase.id}/receptions`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .set('Idempotency-Key', idemKey)
        .send({
          warehouseId,
          locationId,
          receptionDate: '2026-12-17',
          reference: 'GUIA-458',
          lines: [{ purchaseLineId: franelaLine.id, quantity: '12' }],
        })
        .expect(201),
    );
    expect(afterPartial.receptionStatus).toBe(PurchaseReceptionStatus.PARTIAL);
    expect(afterPartial.lines[0].receivedQuantity).toBe('12');
    expect(afterPartial.receptions).toHaveLength(1);
    const firstReception = afterPartial.receptions[0];
    expect(firstReception.inventoryMovementId).toBeTruthy();

    // Replay con la misma Idempotency-Key NO duplica stock ni recepción
    const replay = bodyOf<PurchaseDetailDto>(
      await request(server)
        .post(`${purchasesBase}/${purchase.id}/receptions`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .set('Idempotency-Key', idemKey)
        .send({
          warehouseId,
          locationId,
          receptionDate: '2026-12-17',
          reference: 'GUIA-458',
          lines: [{ purchaseLineId: franelaLine.id, quantity: '12' }],
        })
        .expect(201),
    );
    expect(replay.receptions).toHaveLength(1);
    expect(replay.lines[0].receivedQuantity).toBe('12');

    // Verificar movimiento ENTRY en CREAT-29 y saldo físico = 12
    const entryMov = await ctx.db
      .getRepository(InventoryMovement)
      .findOneOrFail({ where: { id: firstReception.inventoryMovementId! } });
    expect(entryMov.type).toBe(InventoryMovementType.ENTRY);
    expect(entryMov.sourceType).toBe(
      InventoryMovementSource.PURCHASE_RECEPTION,
    );

    const bal1 = await ctx.db.getRepository(InventoryBalance).findOneOrFail({
      where: {
        tenantId: ctx.tenantId,
        warehouseId,
        locationId,
        variantId,
      },
    });
    expect(Number(bal1.physicalQuantity)).toBe(12);

    // 7. Rechazar excedente al recibir (9 > 8 pendientes)
    await request(server)
      .post(`${purchasesBase}/${purchase.id}/receptions`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({
        warehouseId,
        locationId,
        receptionDate: '2026-12-17',
        lines: [{ purchaseLineId: franelaLine.id, quantity: '9' }],
      })
      .expect(400);

    // 8. Recepción restante (8 de 8) -> RECEIVED, stock físico = 20
    const afterFull = bodyOf<PurchaseDetailDto>(
      await request(server)
        .post(`${purchasesBase}/${purchase.id}/receptions`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          warehouseId,
          locationId,
          receptionDate: '2026-12-17',
          reference: 'GUIA-459',
          lines: [{ purchaseLineId: franelaLine.id, quantity: '8' }],
        })
        .expect(201),
    );
    expect(afterFull.receptionStatus).toBe(PurchaseReceptionStatus.RECEIVED);
    expect(afterFull.lines[0].receivedQuantity).toBe('20');
    const secondReception = afterFull.receptions.find(
      (r) => r.id !== firstReception.id,
    )!;

    const bal2 = await ctx.db.getRepository(InventoryBalance).findOneOrFail({
      where: { tenantId: ctx.tenantId, warehouseId, locationId, variantId },
    });
    expect(Number(bal2.physicalQuantity)).toBe(20);

    // 9. Reversión auditada de la segunda recepción (8 uds.) -> stock vuelve a 12, estado PARTIAL
    const afterRev = bodyOf<PurchaseDetailDto>(
      await request(server)
        .post(
          `${purchasesBase}/${purchase.id}/receptions/${secondReception.id}/reverse`,
        )
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({ reason: 'Conteo físico erróneo en segunda guía' })
        .expect(200),
    );
    expect(afterRev.receptionStatus).toBe(PurchaseReceptionStatus.PARTIAL);
    expect(afterRev.lines[0].receivedQuantity).toBe('12');
    const reversedRec = afterRev.receptions.find(
      (r) => r.id === secondReception.id,
    )!;
    expect(reversedRec.status).toBe(PurchaseReceptionRecordStatus.REVERSED);
    expect(reversedRec.reversalMovementNumber).toBeTruthy();

    const bal3 = await ctx.db.getRepository(InventoryBalance).findOneOrFail({
      where: { tenantId: ctx.tenantId, warehouseId, locationId, variantId },
    });
    expect(Number(bal3.physicalQuantity)).toBe(12);

    // 10. Protección contra stock negativo al intentar revertir recepción ya consumida
    const tenant = await ctx.db
      .getRepository(Tenant)
      .findOneOrFail({ where: { id: ctx.tenantId } });
    const invService = ctx.app.get(InventoryMovementsService);
    await ctx.db.transaction(async (manager) => {
      await invService.postSystemMovement(manager, {
        tenant,
        userId: ctx.owner.id,
        type: InventoryMovementType.CONSUMPTION,
        sourceType: InventoryMovementSource.CONSUMPTION,
        warehouseId,
        locationId,
        reason: 'Consumo taller prueba',
        lines: [
          {
            variantId,
            direction: InventoryMovementDirection.OUT,
            quantity: '10',
            unitId,
          },
        ],
      });
    });

    // Solo quedan 2 uds en stock -> revertir la recepción de 12 uds debe fallar y NO dejar stock negativo
    const revBlocked = await request(server)
      .post(
        `${purchasesBase}/${purchase.id}/receptions/${firstReception.id}/reverse`,
      )
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({ reason: 'Intento revertir stock ya consumido' });
    expect([400, 409]).toContain(revBlocked.status);

    const balAfterBlocked = await ctx.db
      .getRepository(InventoryBalance)
      .findOneOrFail({
        where: { tenantId: ctx.tenantId, warehouseId, locationId, variantId },
      });
    expect(Number(balAfterBlocked.physicalQuantity)).toBe(2);

    // 11. Permisos VIEWER (403) y aislamiento multiempresa (404)
    await request(server)
      .put(
        `${purchasesBase}/${purchase.id}/lines/${franelaLine.id}/allocations`,
      )
      .set('Authorization', `Bearer ${ctx.viewer.token}`)
      .send({ allocations: [] })
      .expect(403);

    await request(server)
      .post(`${purchasesBase}/${purchase.id}/receptions`)
      .set('Authorization', `Bearer ${ctx.viewer.token}`)
      .send({
        warehouseId,
        receptionDate: '2026-12-17',
        lines: [{ purchaseLineId: franelaLine.id, quantity: '1' }],
      })
      .expect(403);

    await request(server)
      .post(`${purchasesBase}/${purchase.id}/receptions`)
      .set('Authorization', `Bearer ${ctx.foreign.token}`)
      .send({
        warehouseId,
        receptionDate: '2026-12-17',
        lines: [{ purchaseLineId: franelaLine.id, quantity: '1' }],
      })
      .expect(404);

    // 12. Eventos y auditoría CRX-010
    expect(afterRev.events.map((e) => e.eventType)).toEqual(
      expect.arrayContaining([
        PurchaseEventType.PURCHASE_ALLOCATIONS_UPDATED,
        PurchaseEventType.PURCHASE_RECEPTION_CREATED,
        PurchaseEventType.PURCHASE_RECEPTION_REVERSED,
      ]),
    );
    const logs = await ctx.db.getRepository(AuditLog).find({
      where: { tenantId: ctx.tenantId, entityId: purchase.id },
    });
    expect(logs.map((l) => l.action)).toEqual(
      expect.arrayContaining([
        'PURCHASING_PURCHASE_ALLOCATIONS_UPDATED',
        'PURCHASING_PURCHASE_RECEPTION_CREATED',
        'PURCHASING_PURCHASE_RECEPTION_REVERSED',
      ]),
    );
  });
});
