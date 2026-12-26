import request from 'supertest';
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
import { ClientDetailResponseDto } from '../src/modules/commercial/client.dto';
import { CampaignResponseDto } from '../src/modules/commercial/campaign.dto';
import { OrderPaymentMethod } from '../src/modules/commercial/order-operations.entity';
import {
  OrderDetailDto,
  OrderPageDto,
  OrderReceiptDto,
} from '../src/modules/commercial/order.dto';
import {
  OrderPaymentStatus,
  OrderProductionStatus,
} from '../src/modules/commercial/order.entity';
import {
  InventoryControl,
  Product,
  ProductType,
  ProductVariant,
  SupplyPreference,
} from '../src/modules/products/product.entity';
import { Branch } from '../src/modules/tenants/branch.entity';
import { bodyOf, openCatalogTestContext } from './support/catalog-test-context';

describe('Gestión comercial Ola 5 — Filtros avanzados, ficha/agregaciones reales y comprobante PDF/WhatsApp', () => {
  let ctx: Awaited<ReturnType<typeof openCatalogTestContext>>;
  const ordersBase = '/api/tenants/active/orders';

  let branch: Branch;
  let channel: SalesChannel;
  let delivery: DeliveryMethod;
  let currency: Currency;
  let client: Client;
  let campaign: Campaign;
  let product: Product;
  let variant: ProductVariant;

  beforeAll(async () => {
    ctx = await openCatalogTestContext('commercial-w5');

    branch = await ctx.db.getRepository(Branch).save({
      tenantId: ctx.tenantId,
      name: 'Sucursal Central',
      isActive: true,
    });
    channel = await ctx.db.getRepository(SalesChannel).save({
      tenantId: ctx.tenantId,
      name: 'Instagram',
      code: 'IG',
      isActive: true,
    });
    delivery = await ctx.db.getRepository(DeliveryMethod).save({
      tenantId: ctx.tenantId,
      name: 'Retiro',
      code: 'RET',
      requiresAddress: false,
      requiresDate: false,
      isActive: true,
    });
    currency = (await ctx.db.getRepository(Currency).findOne({
      where: { isActive: true },
    }))!;
    await ctx.db.getRepository(TenantCurrency).save({
      tenantId: ctx.tenantId,
      currencyId: currency.id,
      enabled: true,
    });

    client = await ctx.db.getRepository(Client).save({
      tenantId: ctx.tenantId,
      fullName: 'Camila Herrera',
      normalizedName: 'camila herrera',
      whatsapp: '+58 412 888 9900',
      normalizedWhatsapp: '584128889900',
      isActive: true,
      createdByUserId: ctx.owner.id,
      updatedByUserId: ctx.owner.id,
    });

    campaign = await ctx.db.getRepository(Campaign).save({
      tenantId: ctx.tenantId,
      name: 'Navidad 2026',
      normalizedName: 'navidad 2026',
      status: CampaignStatus.ACTIVE,
      isPermanent: false,
      createdByUserId: ctx.owner.id,
      updatedByUserId: ctx.owner.id,
    });

    const unit = (await ctx.db.getRepository(UnitOfMeasure).findOne({
      where: {},
    }))!;
    product = await ctx.db.getRepository(Product).save({
      tenantId: ctx.tenantId,
      code: 'GORRA-W5-01',
      name: 'Gorra Personalizada',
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
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('CREAT-50/51/52: filtra y ordena pedidos, refleja conteos/saldos en clientes y campañas, y genera comprobante PDF + WhatsApp', async () => {
    const server = ctx.app.getHttpServer();

    const order = bodyOf<OrderDetailDto>(
      await request(server)
        .post(ordersBase)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          clientId: client.id,
          branchId: branch.id,
          campaignId: campaign.id,
          salesChannelId: channel.id,
          deliveryMethodId: delivery.id,
          currencyId: currency.id,
          orderDate: '2026-12-16',
          confirm: true,
          lines: [
            {
              productId: product.id,
              variantId: variant.id,
              quantity: '2',
              unitPrice: '30.00',
              requiresCustomization: true,
            },
          ],
        })
        .expect(201),
    );

    await request(server)
      .post(`${ordersBase}/${order.id}/payments`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({
        paymentMethod: OrderPaymentMethod.CASH,
        currencyId: currency.id,
        amount: '25.00',
      })
      .expect(201);

    await request(server)
      .patch(`${ordersBase}/${order.id}/production-status`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({ productionStatus: OrderProductionStatus.READY })
      .expect(200);

    // 1. Filtros avanzados combinados (paymentStatus + productionStatus + salesChannelId + dateFrom/dateTo + sort)
    const filtered = bodyOf<OrderPageDto>(
      await request(server)
        .get(
          `${ordersBase}?paymentStatus=${OrderPaymentStatus.PARTIAL}&productionStatus=${OrderProductionStatus.READY}&salesChannelId=${channel.id}&dateFrom=2026-12-01&dateTo=2026-12-31&sort=total_desc`,
        )
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .expect(200),
    );
    expect(filtered.items.some((i) => i.id === order.id)).toBe(true);
    expect(filtered.stats.pendingBalance).toBeGreaterThanOrEqual(1);

    // 2. Agregaciones reales en ficha de cliente y campaña
    const clientDetail = bodyOf<ClientDetailResponseDto>(
      await request(server)
        .get(`/api/tenants/active/clients/${client.id}`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .expect(200),
    );
    expect(clientDetail.ordersCount).toBe(1);
    expect(clientDetail.pendingBalancesByCurrency[0]?.amount).toBe('35.00');
    expect(clientDetail.totalPurchasedByCurrency[0]?.amount).toBe('60.00');

    const campDetail = bodyOf<CampaignResponseDto>(
      await request(server)
        .get(`/api/tenants/active/campaigns/${campaign.id}`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .expect(200),
    );
    expect(campDetail.ordersCount).toBe(1);

    // 3. Comprobante no fiscal JSON + resumen WhatsApp + PDF binario + aislamiento multi-tenant
    const receipt = bodyOf<OrderReceiptDto>(
      await request(server)
        .get(`${ordersBase}/${order.id}/receipt`)
        .set('Authorization', `Bearer ${ctx.viewer.token}`)
        .expect(200),
    );
    expect(receipt.orderNumber).toBe(order.orderNumber);
    expect(receipt.whatsappText).toContain('Comprobante comercial no fiscal');
    expect(receipt.whatsappText).toContain('60,00');
    expect(receipt.whatsappText).toContain('25,00');
    expect(receipt.whatsappText).toContain('35,00');

    const pdfRes = await request(server)
      .get(`${ordersBase}/${order.id}/receipt/pdf`)
      .set('Authorization', `Bearer ${ctx.viewer.token}`)
      .expect(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect(pdfRes.headers['cache-control']).toContain('private');
    expect(Buffer.from(pdfRes.body as Buffer).toString('latin1')).toContain(
      '%PDF-1.4',
    );

    // Otro tenant -> 404
    await request(server)
      .get(`${ordersBase}/${order.id}/receipt/pdf`)
      .set('Authorization', `Bearer ${ctx.foreign.token}`)
      .expect(404);
  });
});
