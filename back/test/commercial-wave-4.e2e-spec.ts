import { randomUUID } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import {
  CancellationReturnReason,
  CancellationReturnReasonType,
} from '../src/modules/catalogs/cancellation-return-reason.entity';
import { Currency } from '../src/modules/catalogs/currency.entity';
import { DeliveryMethod } from '../src/modules/catalogs/delivery-method.entity';
import { SalesChannel } from '../src/modules/catalogs/sales-channel.entity';
import { TenantCurrency } from '../src/modules/catalogs/tenant-currency.entity';
import { UnitOfMeasure } from '../src/modules/catalogs/unit-of-measure.entity';
import { Client } from '../src/modules/commercial/client.entity';
import {
  OrderDeliveryResponseDto,
  OrderPaymentResponseDto,
} from '../src/modules/commercial/order-operations.dto';
import {
  OrderDeliveryStatus,
  OrderPaymentMethod,
  OrderPaymentRecordStatus,
} from '../src/modules/commercial/order-operations.entity';
import { OrderDetailDto } from '../src/modules/commercial/order.dto';
import {
  OrderEventType,
  OrderPaymentStatus,
  OrderProductionStatus,
  OrderStatus,
} from '../src/modules/commercial/order.entity';
import {
  InventoryControl,
  Product,
  ProductType,
  ProductVariant,
  SupplyPreference,
} from '../src/modules/products/product.entity';
import { Branch } from '../src/modules/tenants/branch.entity';
import {
  TenantMembership,
  TenantRole,
} from '../src/modules/tenants/tenant-membership.entity';
import { Tenant } from '../src/modules/tenants/tenant.entity';
import { User } from '../src/modules/tenants/user.entity';
import { bodyOf, openCatalogTestContext } from './support/catalog-test-context';

describe('Gestión comercial Ola 4 — Pagos, estados/cancelación ADR-0005 y entregas (PostgreSQL y API)', () => {
  let ctx: Awaited<ReturnType<typeof openCatalogTestContext>>;
  const ordersBase = '/api/tenants/active/orders';

  let branch: Branch;
  let channel: SalesChannel;
  let delivery: DeliveryMethod;
  let currencyOrder: Currency;
  let currencyPay: Currency;
  let client: Client;
  let product: Product;
  let variant: ProductVariant;
  let cancelReasonStrict: CancellationReturnReason;
  let returnReason: CancellationReturnReason;
  let memberB: { id: string; token: string };

  beforeAll(async () => {
    ctx = await openCatalogTestContext('commercial-w4');

    const userB = await ctx.db.getRepository(User).save({
      email: `${randomUUID()}@commercial-w4.test`,
      passwordHash: 'fixture',
      firstName: 'Andrea',
      lastName: 'Logistica',
    });
    await ctx.db.getRepository(TenantMembership).save({
      tenantId: ctx.tenantId,
      userId: userB.id,
      role: TenantRole.MEMBER,
      isActive: true,
    });
    memberB = {
      id: userB.id,
      token: ctx.app.get(JwtService).sign({
        sub: userB.id,
        email: userB.email,
        tenantId: ctx.tenantId,
      }),
    };

    branch = await ctx.db.getRepository(Branch).save({
      tenantId: ctx.tenantId,
      name: 'Sucursal Norte',
      isActive: true,
    });
    channel = await ctx.db.getRepository(SalesChannel).save({
      tenantId: ctx.tenantId,
      name: 'WhatsApp',
      code: 'WA',
      isActive: true,
    });
    delivery = await ctx.db.getRepository(DeliveryMethod).save({
      tenantId: ctx.tenantId,
      name: 'Envío MRW',
      code: 'MRW',
      requiresAddress: false,
      requiresDate: false,
      isActive: true,
    });

    const currencies = await ctx.db.getRepository(Currency).find({
      where: { isActive: true },
      order: { code: 'ASC' },
      take: 2,
    });
    currencyOrder = currencies[0];
    currencyPay = currencies[1];
    await ctx.db.getRepository(TenantCurrency).save([
      { tenantId: ctx.tenantId, currencyId: currencyOrder.id, enabled: true },
      { tenantId: ctx.tenantId, currencyId: currencyPay.id, enabled: true },
    ]);
    await ctx.db.getRepository(Tenant).update(
      { id: ctx.tenantId },
      {
        baseCurrencyId: currencyOrder.id,
        defaultCurrencyId: currencyOrder.id,
      },
    );

    client = await ctx.db.getRepository(Client).save({
      tenantId: ctx.tenantId,
      fullName: 'Diego Morales',
      normalizedName: 'diego morales',
      whatsapp: '+58 424 111 2233',
      normalizedWhatsapp: '584241112233',
      isActive: true,
      createdByUserId: ctx.owner.id,
      updatedByUserId: ctx.owner.id,
    });

    const unit = (await ctx.db.getRepository(UnitOfMeasure).findOne({
      where: {},
    }))!;
    product = await ctx.db.getRepository(Product).save({
      tenantId: ctx.tenantId,
      code: 'TAZA-W4-01',
      name: 'Taza Sublimada 11oz',
      type: ProductType.FINISHED,
      baseUnitId: unit.id,
      inventoryControl: InventoryControl.NONE,
      supplyPreference: SupplyPreference.ON_DEMAND,
      sellable: true,
      purchasable: false,
      customizable: true,
      consumable: false,
      isActive: true,
    });
    variant = await ctx.db.getRepository(ProductVariant).save({
      tenantId: ctx.tenantId,
      productId: product.id,
      combinationKey: '',
      isDefault: true,
      isActive: true,
    });

    cancelReasonStrict = await ctx.db
      .getRepository(CancellationReturnReason)
      .save({
        tenantId: ctx.tenantId,
        name: 'Cliente desistió',
        code: 'DESISTIO',
        type: CancellationReturnReasonType.CANCELLATION,
        requiresObservations: true,
        isActive: true,
      });

    returnReason = await ctx.db.getRepository(CancellationReturnReason).save({
      tenantId: ctx.tenantId,
      name: 'Defecto de fábrica',
      code: 'DEFECTO',
      type: CancellationReturnReasonType.RETURN,
      requiresObservations: false,
      isActive: true,
    });
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('CREAT-47/48/49: pagos múltiples con tasa histórica, reversión, producción manual, entregas parciales/evidencia y cancelación ADR-0005', async () => {
    const server = ctx.app.getHttpServer();

    // 1. Crear y confirmar pedido de 4 unidades x 25.00 = 100.00 (creado por ctx.owner)
    const order = bodyOf<OrderDetailDto>(
      await request(server)
        .post(ordersBase)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          clientId: client.id,
          branchId: branch.id,
          salesChannelId: channel.id,
          deliveryMethodId: delivery.id,
          currencyId: currencyOrder.id,
          confirm: true,
          lines: [
            {
              productId: product.id,
              variantId: variant.id,
              quantity: '4',
              unitPrice: '25.00',
              requiresCustomization: true,
            },
          ],
        })
        .expect(201),
    );
    expect(order.totalAmount).toBe('100.00');
    expect(order.paymentStatus).toBe(OrderPaymentStatus.UNPAID);
    const lineId = order.lines[0].id;

    // 2. Colaboración multiusuario: memberB registra abono de 30.00 sin cambiar ownerUserId
    const p1 = bodyOf<OrderPaymentResponseDto>(
      await request(server)
        .post(`${ordersBase}/${order.id}/payments`)
        .set('Authorization', `Bearer ${memberB.token}`)
        .send({
          paymentMethod: OrderPaymentMethod.PAGO_MOVIL,
          currencyId: currencyOrder.id,
          amount: '30.00',
          reference: 'PM-9988',
          paymentDate: '2026-12-16',
        })
        .expect(201),
    );
    expect(p1.recordedByUserId).toBe(memberB.id);
    expect(p1.orderCurrencyAmount).toBe('30.00');

    // Referencia duplicada con mismo método -> 409
    await request(server)
      .post(`${ordersBase}/${order.id}/payments`)
      .set('Authorization', `Bearer ${memberB.token}`)
      .send({
        paymentMethod: OrderPaymentMethod.PAGO_MOVIL,
        currencyId: currencyOrder.id,
        amount: '10.00',
        reference: 'PM-9988',
      })
      .expect(409);

    // Segundo abono en otra moneda con tasa histórica explícita (20.00 * 2.00 = 40.00) -> saldo queda 30.00
    const p2 = bodyOf<OrderPaymentResponseDto>(
      await request(server)
        .post(`${ordersBase}/${order.id}/payments`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          paymentMethod: OrderPaymentMethod.ZELLE,
          currencyId: currencyPay.id,
          amount: '20.00',
          exchangeRateToOrder: '2.00',
          reference: 'ZELLE-1',
        })
        .expect(201),
    );
    expect(p2.orderCurrencyAmount).toBe('40.00');

    // Sobrepago (> 30.00 saldo) -> 400
    await request(server)
      .post(`${ordersBase}/${order.id}/payments`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({
        paymentMethod: OrderPaymentMethod.CASH,
        currencyId: currencyOrder.id,
        amount: '35.00',
      })
      .expect(400);

    // Verificar estado PARTIAL y que owner sigue siendo ctx.owner (no memberB!)
    const afterPayments = bodyOf<OrderDetailDto>(
      await request(server)
        .get(`${ordersBase}/${order.id}`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .expect(200),
    );
    expect(afterPayments.owner.id).toBe(ctx.owner.id);
    expect(afterPayments.paidAmount).toBe('70.00');
    expect(afterPayments.balanceAmount).toBe('30.00');
    expect(afterPayments.paymentStatus).toBe(OrderPaymentStatus.PARTIAL);

    // 3. Reversión: memberB (MEMBER) recibe 403; owner revierte p2 -> saldo vuelve a 70.00
    await request(server)
      .post(`${ordersBase}/${order.id}/payments/${p2.id}/reverse`)
      .set('Authorization', `Bearer ${memberB.token}`)
      .send({ reason: 'Sin permiso' })
      .expect(403);

    const reversed = bodyOf<OrderPaymentResponseDto>(
      await request(server)
        .post(`${ordersBase}/${order.id}/payments/${p2.id}/reverse`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({ reason: 'Zelle devuelto por banco' })
        .expect(201),
    );
    expect(reversed.status).toBe(OrderPaymentRecordStatus.REVERSED);
    expect(reversed.reversedByUserId).toBe(ctx.owner.id);

    // 4. Producción manual (CREAT-48) sin cambiar owner
    const prodUpdated = bodyOf<OrderDetailDto>(
      await request(server)
        .patch(`${ordersBase}/${order.id}/production-status`)
        .set('Authorization', `Bearer ${memberB.token}`)
        .send({ productionStatus: OrderProductionStatus.IN_PRODUCTION })
        .expect(200),
    );
    expect(prodUpdated.productionStatus).toBe(
      OrderProductionStatus.IN_PRODUCTION,
    );
    expect(prodUpdated.owner.id).toBe(ctx.owner.id);

    // 5. Entregas parciales + sobre-entrega rechazada + idempotencia + evidencia privada (CREAT-49)
    const del1 = bodyOf<OrderDeliveryResponseDto>(
      await request(server)
        .post(`${ordersBase}/${order.id}/deliveries`)
        .set('Authorization', `Bearer ${memberB.token}`)
        .send({
          status: OrderDeliveryStatus.DELIVERED,
          trackingNumber: 'MRW-1001',
          courierAgency: 'MRW',
          logisticsResponsibleUserId: ctx.owner.id,
          idempotencyKey: 'idem-del-1',
          lines: [{ orderLineId: lineId, quantity: '2' }],
        })
        .expect(201),
    );
    expect(del1.recordedByUserId).toBe(memberB.id);
    expect(del1.logisticsResponsibleUserId).toBe(ctx.owner.id);

    // Reenvío con misma idempotencyKey retorna la misma entrega sin duplicar
    const del1Dup = bodyOf<OrderDeliveryResponseDto>(
      await request(server)
        .post(`${ordersBase}/${order.id}/deliveries`)
        .set('Authorization', `Bearer ${memberB.token}`)
        .send({
          status: OrderDeliveryStatus.DELIVERED,
          idempotencyKey: 'idem-del-1',
          lines: [{ orderLineId: lineId, quantity: '2' }],
        })
        .expect(201),
    );
    expect(del1Dup.id).toBe(del1.id);

    // Sobre-entrega (quedan 2, intentar 3) -> 400
    await request(server)
      .post(`${ordersBase}/${order.id}/deliveries`)
      .set('Authorization', `Bearer ${memberB.token}`)
      .send({
        status: OrderDeliveryStatus.DELIVERED,
        lines: [{ orderLineId: lineId, quantity: '3' }],
      })
      .expect(400);

    // Subir y descargar evidencia privada (multi-tenant 404 para foreign)
    const fakeImg = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    const withEv = bodyOf<OrderDeliveryResponseDto>(
      await request(server)
        .post(`${ordersBase}/${order.id}/deliveries/${del1.id}/evidence`)
        .set('Authorization', `Bearer ${memberB.token}`)
        .attach('file', fakeImg, {
          filename: 'guia_mrw.png',
          contentType: 'image/png',
        })
        .expect(201),
    );
    expect(withEv.hasEvidence).toBe(true);

    await request(server)
      .get(`${ordersBase}/${order.id}/deliveries/${del1.id}/evidence/download`)
      .set('Authorization', `Bearer ${ctx.viewer.token}`)
      .expect(200);
    await request(server)
      .get(`${ordersBase}/${order.id}/deliveries/${del1.id}/evidence/download`)
      .set('Authorization', `Bearer ${ctx.foreign.token}`)
      .expect(404);

    // Completar entrega de las 2 unidades restantes -> pedido pasa a DELIVERED
    await request(server)
      .post(`${ordersBase}/${order.id}/deliveries`)
      .set('Authorization', `Bearer ${memberB.token}`)
      .send({
        status: OrderDeliveryStatus.DELIVERED,
        lines: [{ orderLineId: lineId, quantity: '2' }],
      })
      .expect(201);

    const deliveredOrder = bodyOf<OrderDetailDto>(
      await request(server)
        .get(`${ordersBase}/${order.id}`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .expect(200),
    );
    expect(deliveredOrder.status).toBe(OrderStatus.DELIVERED);
    expect(deliveredOrder.deliveries).toHaveLength(2);

    // 6. Cancelación ADR-0005 en un segundo pedido: bloqueada si hay abono activo, rechaza tipo RETURN y exige observaciones
    const order2 = bodyOf<OrderDetailDto>(
      await request(server)
        .post(ordersBase)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          clientId: client.id,
          branchId: branch.id,
          salesChannelId: channel.id,
          deliveryMethodId: delivery.id,
          currencyId: currencyOrder.id,
          confirm: true,
          lines: [
            {
              productId: product.id,
              variantId: variant.id,
              quantity: '1',
              unitPrice: '50.00',
            },
          ],
        })
        .expect(201),
    );
    const activePay = bodyOf<OrderPaymentResponseDto>(
      await request(server)
        .post(`${ordersBase}/${order2.id}/payments`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          paymentMethod: OrderPaymentMethod.CASH,
          currencyId: currencyOrder.id,
          amount: '15.00',
        })
        .expect(201),
    );

    // Con abono activo -> cancelación bloqueada (400)
    await request(server)
      .post(`${ordersBase}/${order2.id}/cancel`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({
        reasonId: cancelReasonStrict.id,
        observations: 'Cliente cancela',
      })
      .expect(400);

    // Revertir abono primero
    await request(server)
      .post(`${ordersBase}/${order2.id}/payments/${activePay.id}/reverse`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({ reason: 'Devolución de efectivo' })
      .expect(201);

    // Motivo de tipo RETURN -> rechazado (400)
    await request(server)
      .post(`${ordersBase}/${order2.id}/cancel`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({ reasonId: returnReason.id, observations: 'No corresponde' })
      .expect(400);

    // Motivo con requiresObservations sin observaciones -> rechazado (400)
    await request(server)
      .post(`${ordersBase}/${order2.id}/cancel`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({ reasonId: cancelReasonStrict.id, observations: '   ' })
      .expect(400);

    // Cancelación válida -> CANCELLED + paymentStatus REFUNDED + registro en cancellation_return_reason_uses
    const cancelled = bodyOf<OrderDetailDto>(
      await request(server)
        .post(`${ordersBase}/${order2.id}/cancel`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          reasonId: cancelReasonStrict.id,
          observations: 'Cliente pospuso el evento',
        })
        .expect(201),
    );
    expect(cancelled.status).toBe(OrderStatus.CANCELLED);
    expect(cancelled.paymentStatus).toBe(OrderPaymentStatus.REFUNDED);
    expect(cancelled.cancellationReasonNameSnapshot).toBe('Cliente desistió');
    expect(
      cancelled.events.some(
        (e) => e.eventType === OrderEventType.ORDER_CANCELLED,
      ),
    ).toBe(true);

    const usedRows = await ctx.db.query<Array<{ reasonId: string }>>(
      `SELECT "reasonId" FROM "cancellation_return_reason_uses" WHERE "tenantId" = $1 AND "reasonId" = $2`,
      [ctx.tenantId, cancelReasonStrict.id],
    );
    expect(usedRows).toHaveLength(1);
  });
});
