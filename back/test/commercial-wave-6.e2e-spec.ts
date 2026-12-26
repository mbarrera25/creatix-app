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
import {
  Campaign,
  CampaignStatus,
} from '../src/modules/commercial/campaign.entity';
import { Client } from '../src/modules/commercial/client.entity';
import { OrderPaymentMethod } from '../src/modules/commercial/order-operations.entity';
import {
  CommercialDashboardResponseDto,
  OrderDetailDto,
  OrderOwnerOptionDto,
  OrderPageDto,
} from '../src/modules/commercial/order.dto';
import {
  InventoryControl,
  Product,
  ProductType,
  ProductVariant,
  SupplyPreference,
} from '../src/modules/products/product.entity';
import { Branch } from '../src/modules/tenants/branch.entity';
import { bodyOf, openCatalogTestContext } from './support/catalog-test-context';

describe('Gestión comercial Ola 6 — Dashboard comercial (CREAT-53) y validación integral multiusuario (CREAT-54)', () => {
  let ctx: Awaited<ReturnType<typeof openCatalogTestContext>>;
  const ordersBase = '/api/tenants/active/orders';

  let branch: Branch;
  let channel: SalesChannel;
  let delivery: DeliveryMethod;
  let currencyA: Currency;
  let currencyB: Currency;
  let cancelReason: CancellationReturnReason;
  let client: Client;
  let campaign: Campaign;
  let product: Product;
  let variant: ProductVariant;

  beforeAll(async () => {
    ctx = await openCatalogTestContext('commercial-w6');

    branch = await ctx.db.getRepository(Branch).save({
      tenantId: ctx.tenantId,
      name: 'Sucursal Principal W6',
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
      name: 'Delivery',
      code: 'DEL',
      requiresAddress: false,
      requiresDate: false,
      isActive: true,
    });

    const activeCurrencies = await ctx.db.getRepository(Currency).find({
      where: { isActive: true },
      order: { code: 'ASC' },
      take: 2,
    });
    currencyA = activeCurrencies[0];
    currencyB = activeCurrencies[1] ?? activeCurrencies[0];

    await ctx.db.getRepository(TenantCurrency).save({
      tenantId: ctx.tenantId,
      currencyId: currencyA.id,
      enabled: true,
    });
    if (currencyB.id !== currencyA.id) {
      await ctx.db.getRepository(TenantCurrency).save({
        tenantId: ctx.tenantId,
        currencyId: currencyB.id,
        enabled: true,
      });
    }

    cancelReason = await ctx.db.getRepository(CancellationReturnReason).save({
      tenantId: ctx.tenantId,
      name: 'Desistimiento de prueba',
      code: 'DESIST_W6',
      type: CancellationReturnReasonType.CANCELLATION,
      requiresObservations: true,
      isActive: true,
    });

    client = await ctx.db.getRepository(Client).save({
      tenantId: ctx.tenantId,
      fullName: 'Sofía Delgado',
      normalizedName: 'sofia delgado',
      whatsapp: '+58 414 222 3344',
      normalizedWhatsapp: '584142223344',
      isActive: true,
      createdByUserId: ctx.owner.id,
      updatedByUserId: ctx.owner.id,
    });

    campaign = await ctx.db.getRepository(Campaign).save({
      tenantId: ctx.tenantId,
      name: 'Campaña W6 Integral',
      normalizedName: 'campana w6 integral',
      status: CampaignStatus.ACTIVE,
      isPermanent: false,
      createdByUserId: ctx.owner.id,
      updatedByUserId: ctx.owner.id,
    });

    const unit = (await ctx.db.getRepository(UnitOfMeasure).findOne({
      where: { isActive: true },
    }))!;
    product = await ctx.db.getRepository(Product).save({
      tenantId: ctx.tenantId,
      code: 'PROD-W6-1',
      name: 'Hoodie Personalizado',
      type: ProductType.FINISHED,
      inventoryControl: InventoryControl.NONE,
      supplyPreference: SupplyPreference.STOCK,
      baseUnitId: unit.id,
      sellable: true,
      customizable: true,
      isActive: true,
    });
    variant = await ctx.db.getRepository(ProductVariant).save({
      tenantId: ctx.tenantId,
      productId: product.id,
      combinationKey: 'default',
      isDefault: true,
      isActive: true,
    });
  });

  afterAll(async () => {
    if (ctx) await ctx.close();
  });

  it('valida colaboración multiusuario A/B, reasignación, dashboard separado por moneda/ventas/cobros y aislamiento cross-tenant', async () => {
    // 1. Usuario A (owner) crea y confirma pedido #1 en currencyA ($100)
    const create1 = await request(ctx.app.getHttpServer())
      .post(ordersBase)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({
        clientId: client.id,
        branchId: branch.id,
        campaignId: campaign.id,
        salesChannelId: channel.id,
        deliveryMethodId: delivery.id,
        currencyId: currencyA.id,
        orderDate: '2026-12-16',
        confirm: true,
        lines: [
          {
            productId: product.id,
            variantId: variant.id,
            quantity: '2',
            unitPrice: '50.00',
          },
        ],
      })
      .expect(201);
    const order1 = bodyOf<OrderDetailDto>(create1);
    expect(order1.owner.id).toBe(ctx.owner.id);
    expect(order1.createdBy.id).toBe(ctx.owner.id);

    // 2. Usuario B (member) lo ve en Todos, pero NO en Mis pedidos
    const memberAll = await request(ctx.app.getHttpServer())
      .get(ordersBase)
      .query({ scope: 'all' })
      .set('Authorization', `Bearer ${ctx.member.token}`)
      .expect(200);
    expect(
      bodyOf<OrderPageDto>(memberAll).items.some((i) => i.id === order1.id),
    ).toBe(true);

    const memberMineBefore = await request(ctx.app.getHttpServer())
      .get(ordersBase)
      .query({ scope: 'mine' })
      .set('Authorization', `Bearer ${ctx.member.token}`)
      .expect(200);
    expect(
      bodyOf<OrderPageDto>(memberMineBefore).items.some(
        (i) => i.id === order1.id,
      ),
    ).toBe(false);

    // 3. Usuario B abona (en currencyB si distinta) y entrega parcialmente SIN cambiar owner
    await request(ctx.app.getHttpServer())
      .post(`${ordersBase}/${order1.id}/payments`)
      .set('Authorization', `Bearer ${ctx.member.token}`)
      .send({
        paymentMethod: OrderPaymentMethod.TRANSFER,
        currencyId: currencyB.id,
        amount: currencyB.id !== currencyA.id ? '80.00' : '40.00',
        exchangeRateToOrder: currencyB.id !== currencyA.id ? '0.50' : undefined,
        paymentDate: '2026-12-16',
        reference: 'TRF-W6-001',
      })
      .expect(201);

    await request(ctx.app.getHttpServer())
      .post(`${ordersBase}/${order1.id}/deliveries`)
      .set('Authorization', `Bearer ${ctx.member.token}`)
      .send({
        lines: [{ orderLineId: order1.lines[0].id, quantity: '1' }],
      })
      .expect(201);

    const afterMemberActions = await request(ctx.app.getHttpServer())
      .get(`${ordersBase}/${order1.id}`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .expect(200);
    const detailAfterMember = bodyOf<OrderDetailDto>(afterMemberActions);
    expect(detailAfterMember.owner.id).toBe(ctx.owner.id);
    expect(detailAfterMember.paidAmount).toBe('40.00');
    expect(detailAfterMember.balanceAmount).toBe('60.00');

    // 4. Member no tiene permiso para reasignar (403); owner no puede reasignar a foreign (400)
    await request(ctx.app.getHttpServer())
      .patch(`${ordersBase}/${order1.id}/owner`)
      .set('Authorization', `Bearer ${ctx.member.token}`)
      .send({ ownerUserId: ctx.member.id })
      .expect(403);

    await request(ctx.app.getHttpServer())
      .patch(`${ordersBase}/${order1.id}/owner`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({ ownerUserId: ctx.foreign.id })
      .expect(400);

    // 5. Reasignación autorizada A -> B: cambia owner, conserva createdBy inmutable y entra en Mis pedidos de B
    const reassigned = await request(ctx.app.getHttpServer())
      .patch(`${ordersBase}/${order1.id}/owner`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({ ownerUserId: ctx.member.id, reason: 'Turno tarde' })
      .expect(200);
    const reassignedBody = bodyOf<OrderDetailDto>(reassigned);
    expect(reassignedBody.owner.id).toBe(ctx.member.id);
    expect(reassignedBody.createdBy.id).toBe(ctx.owner.id);

    const memberMineAfter = await request(ctx.app.getHttpServer())
      .get(ordersBase)
      .query({ scope: 'mine' })
      .set('Authorization', `Bearer ${ctx.member.token}`)
      .expect(200);
    expect(
      bodyOf<OrderPageDto>(memberMineAfter).items.some(
        (i) => i.id === order1.id,
      ),
    ).toBe(true);

    // 6. Segundo pedido en currencyB (owner A) + tercer pedido borrador cancelado (excluido de ventas)
    const create2 = await request(ctx.app.getHttpServer())
      .post(ordersBase)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({
        clientId: client.id,
        branchId: branch.id,
        salesChannelId: channel.id,
        deliveryMethodId: delivery.id,
        currencyId: currencyB.id,
        orderDate: '2026-12-16',
        confirm: true,
        lines: [
          {
            productId: product.id,
            variantId: variant.id,
            quantity: '1',
            unitPrice: '200.00',
          },
        ],
      })
      .expect(201);
    const order2 = bodyOf<OrderDetailDto>(create2);

    const create3 = await request(ctx.app.getHttpServer())
      .post(ordersBase)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({
        clientId: client.id,
        branchId: branch.id,
        currencyId: currencyA.id,
        orderDate: '2026-12-16',
        confirm: false,
        lines: [
          {
            productId: product.id,
            variantId: variant.id,
            quantity: '1',
            unitPrice: '999.00',
          },
        ],
      })
      .expect(201);
    const order3 = bodyOf<OrderDetailDto>(create3);

    await request(ctx.app.getHttpServer())
      .post(`${ordersBase}/${order3.id}/cancel`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({
        reasonId: cancelReason.id,
        observations: 'Cancelado para prueba de dashboard',
      })
      .expect(201);

    // 7. Dashboard general de la empresa: separa ventas vs cobros y monedas sin mezclar, excluye cancelados
    const dashRes = await request(ctx.app.getHttpServer())
      .get(`${ordersBase}/dashboard`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .expect(200);
    const dash = bodyOf<CommercialDashboardResponseDto>(dashRes);
    expect(dash.kpis.totalOrders).toBe(3);
    expect(dash.kpis.confirmedOrders).toBe(2);
    expect(dash.kpis.cancelledOrders).toBe(1);
    expect(dash.kpis.pendingDeliveryOrders).toBe(2);
    expect(dash.kpis.pendingPaymentOrders).toBe(2);

    if (currencyB.id !== currencyA.id) {
      expect(dash.salesByCurrency.length).toBe(2);
      const salesA = dash.salesByCurrency.find(
        (s) => s.currencyCode === currencyA.code,
      );
      const salesB = dash.salesByCurrency.find(
        (s) => s.currencyCode === currencyB.code,
      );
      expect(salesA?.salesTotal).toBe('100.00');
      expect(salesA?.pendingBalanceTotal).toBe('60.00');
      expect(salesB?.salesTotal).toBe('200.00');
      expect(salesB?.pendingBalanceTotal).toBe('200.00');

      const colB = dash.collectionsByCurrency.find(
        (c) => c.currencyCode === currencyB.code,
      );
      expect(colB?.collectedTotal).toBe('80.00');
      expect(colB?.paymentsCount).toBe(1);
    }

    expect(dash.byOwner.length).toBe(2);
    expect(dash.recentPayments.length).toBe(1);
    expect(dash.recentPayments[0].orderNumber).toBe(order1.orderNumber);

    // 8. Filtro del dashboard por responsable (member solo ve order1) y por campaña
    const dashMember = await request(ctx.app.getHttpServer())
      .get(`${ordersBase}/dashboard`)
      .query({ scope: 'mine' })
      .set('Authorization', `Bearer ${ctx.member.token}`)
      .expect(200);
    const dashMemberBody = bodyOf<CommercialDashboardResponseDto>(dashMember);
    expect(dashMemberBody.kpis.totalOrders).toBe(1);
    expect(dashMemberBody.recentOrders.map((o) => o.id)).toEqual([order1.id]);

    const dashCamp = await request(ctx.app.getHttpServer())
      .get(`${ordersBase}/dashboard`)
      .query({ campaignId: campaign.id })
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .expect(200);
    expect(
      bodyOf<CommercialDashboardResponseDto>(dashCamp).kpis.totalOrders,
    ).toBe(1);

    // 9. Aislamiento total de empresa distinta (foreign): owners, listado, detalle, mutaciones y dashboard
    const foreignOwners = await request(ctx.app.getHttpServer())
      .get(`${ordersBase}/owners`)
      .set('Authorization', `Bearer ${ctx.foreign.token}`)
      .expect(200);
    const foreignOwnerIds = bodyOf<OrderOwnerOptionDto[]>(foreignOwners).map(
      (o) => o.id,
    );
    expect(foreignOwnerIds).not.toContain(ctx.owner.id);
    expect(foreignOwnerIds).not.toContain(ctx.member.id);

    const foreignDash = await request(ctx.app.getHttpServer())
      .get(`${ordersBase}/dashboard`)
      .set('Authorization', `Bearer ${ctx.foreign.token}`)
      .expect(200);
    expect(
      bodyOf<CommercialDashboardResponseDto>(foreignDash).kpis.totalOrders,
    ).toBe(0);

    await request(ctx.app.getHttpServer())
      .get(`${ordersBase}/${order2.id}`)
      .set('Authorization', `Bearer ${ctx.foreign.token}`)
      .expect(404);

    await request(ctx.app.getHttpServer())
      .post(`${ordersBase}/${order2.id}/payments`)
      .set('Authorization', `Bearer ${ctx.foreign.token}`)
      .send({
        paymentMethod: OrderPaymentMethod.CASH,
        currencyId: currencyB.id,
        amount: '10.00',
      })
      .expect(404);
  });
});
