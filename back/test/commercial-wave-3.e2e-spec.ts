import request from 'supertest';
import { Currency } from '../src/modules/catalogs/currency.entity';
import { CustomizationLocation } from '../src/modules/catalogs/customization-location.entity';
import { DeliveryMethod } from '../src/modules/catalogs/delivery-method.entity';
import { PersonalizationTechnique } from '../src/modules/catalogs/personalization-technique.entity';
import { SalesChannel } from '../src/modules/catalogs/sales-channel.entity';
import { TenantCurrency } from '../src/modules/catalogs/tenant-currency.entity';
import {
  UnitDimension,
  UnitOfMeasure,
} from '../src/modules/catalogs/unit-of-measure.entity';
import { Client } from '../src/modules/commercial/client.entity';
import {
  OrderCustomizationAttachmentDto,
  OrderLineCustomizationDto,
} from '../src/modules/commercial/order-customization.dto';
import {
  CustomizationApprovalStatus,
  CustomizationAttachmentKind,
} from '../src/modules/commercial/order-customization.entity';
import { OrderDetailDto } from '../src/modules/commercial/order.dto';
import { ProductCustomization } from '../src/modules/products/product-configuration.entity';
import {
  InventoryControl,
  Product,
  ProductType,
  ProductVariant,
  SupplyPreference,
} from '../src/modules/products/product.entity';
import { Branch } from '../src/modules/tenants/branch.entity';
import { Tenant } from '../src/modules/tenants/tenant.entity';
import { bodyOf, openCatalogTestContext } from './support/catalog-test-context';

describe('Gestión comercial Ola 3 — Personalizaciones, archivos privados, descuentos y monedas (PostgreSQL y API)', () => {
  let ctx: Awaited<ReturnType<typeof openCatalogTestContext>>;
  const ordersBase = '/api/tenants/active/orders';

  let branch: Branch;
  let channel: SalesChannel;
  let delivery: DeliveryMethod;
  let baseCurrency: Currency;
  let altCurrency: Currency;
  let exchangeRateId: string;
  let client: Client;
  let techDtf: PersonalizationTechnique;
  let locFront: CustomizationLocation;
  let locBack: CustomizationLocation;
  let customProduct: Product;
  let customVariant: ProductVariant;
  let readyProduct: Product;
  let readyVariant: ProductVariant;

  beforeAll(async () => {
    ctx = await openCatalogTestContext('commercial-w3');

    branch = await ctx.db.getRepository(Branch).save({
      tenantId: ctx.tenantId,
      name: 'Sucursal Principal',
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

    const currencies = await ctx.db.getRepository(Currency).find({
      where: { isActive: true },
      order: { code: 'ASC' },
      take: 2,
    });
    baseCurrency = currencies[0];
    altCurrency = currencies[1];

    await ctx.db.getRepository(TenantCurrency).save([
      { tenantId: ctx.tenantId, currencyId: baseCurrency.id, enabled: true },
      { tenantId: ctx.tenantId, currencyId: altCurrency.id, enabled: true },
    ]);
    await ctx.db
      .getRepository(Tenant)
      .update(
        { id: ctx.tenantId },
        { baseCurrencyId: baseCurrency.id, defaultCurrencyId: altCurrency.id },
      );

    const rateRows = await ctx.db.query<Array<{ id: string }>>(
      `INSERT INTO tenant_exchange_rates
        ("tenantId", "sourceCurrencyId", "targetCurrencyId", provider, "captureMethod", rate, "effectiveAt", "capturedAt", "createdBy")
       VALUES ($1, $2, $3, 'MANUAL', 'MANUAL', 2.50000000, now() - interval '1 hour', now(), $4)
       RETURNING id`,
      [ctx.tenantId, altCurrency.id, baseCurrency.id, ctx.owner.id],
    );
    exchangeRateId = rateRows[0].id;

    client = await ctx.db.getRepository(Client).save({
      tenantId: ctx.tenantId,
      fullName: 'Sofía Rojas',
      normalizedName: 'sofia rojas',
      whatsapp: '+58 414 000 1122',
      normalizedWhatsapp: '584140001122',
      isActive: true,
      createdByUserId: ctx.owner.id,
      updatedByUserId: ctx.owner.id,
    });

    techDtf = await ctx.db.getRepository(PersonalizationTechnique).save({
      tenantId: ctx.tenantId,
      name: 'Estampado DTF',
      code: 'DTF',
      isActive: true,
    });
    locFront = await ctx.db.getRepository(CustomizationLocation).save({
      tenantId: ctx.tenantId,
      name: 'Pecho izquierdo',
      code: 'PECHO',
      isActive: true,
    });
    locBack = await ctx.db.getRepository(CustomizationLocation).save({
      tenantId: ctx.tenantId,
      name: 'Espalda completa',
      code: 'ESPALDA',
      isActive: true,
    });

    const unit = (await ctx.db.getRepository(UnitOfMeasure).findOne({
      where: {},
    }))!;
    const cmUnit = (await ctx.db.getRepository(UnitOfMeasure).findOne({
      where: { dimension: UnitDimension.LENGTH },
    }))!;

    customProduct = await ctx.db.getRepository(Product).save({
      tenantId: ctx.tenantId,
      code: 'FRAN-DTF-01',
      name: 'Franela DTF Algodón',
      type: ProductType.FINISHED,
      baseUnitId: unit.id,
      inventoryControl: InventoryControl.EXACT,
      supplyPreference: SupplyPreference.STOCK,
      sellable: true,
      purchasable: true,
      customizable: true,
      consumable: false,
      isActive: true,
    });
    customVariant = await ctx.db.getRepository(ProductVariant).save({
      tenantId: ctx.tenantId,
      productId: customProduct.id,
      combinationKey: '',
      isDefault: true,
      isActive: true,
    });
    // Regla dimensional del producto en Pecho izquierdo: max 15x15 cm
    await ctx.db.getRepository(ProductCustomization).save({
      tenantId: ctx.tenantId,
      productId: customProduct.id,
      techniqueId: techDtf.id,
      locationId: locFront.id,
      minWidth: '2',
      maxWidth: '15',
      minHeight: '2',
      maxHeight: '15',
      dimensionUnitId: cmUnit.id,
      isActive: true,
    });

    readyProduct = await ctx.db.getRepository(Product).save({
      tenantId: ctx.tenantId,
      code: 'BOLSA-READY-01',
      name: 'Bolsa Kraft Lista',
      type: ProductType.FINISHED,
      baseUnitId: unit.id,
      inventoryControl: InventoryControl.NONE,
      supplyPreference: SupplyPreference.STOCK,
      sellable: true,
      purchasable: true,
      customizable: false,
      consumable: false,
      isActive: true,
    });
    readyVariant = await ctx.db.getRepository(ProductVariant).save({
      tenantId: ctx.tenantId,
      productId: readyProduct.id,
      combinationKey: '',
      isDefault: true,
      isActive: true,
    });
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('CREAT-45/46: calcula descuentos, snapshot de tasa de cambio, múltiples personalizaciones, restricciones cm y archivos privados', async () => {
    const server = ctx.app.getHttpServer();

    // 1. Crear pedido en moneda alterna con descuento de línea y descuento general -> resuelve tasa desde ExchangeRatesService
    const order = bodyOf<OrderDetailDto>(
      await request(server)
        .post(ordersBase)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          clientId: client.id,
          branchId: branch.id,
          salesChannelId: channel.id,
          deliveryMethodId: delivery.id,
          currencyId: altCurrency.id,
          orderDiscountAmount: '5.00',
          lines: [
            {
              productId: customProduct.id,
              variantId: customVariant.id,
              quantity: '2',
              unitPrice: '20.00',
              lineDiscountAmount: '5.00',
              requiresCustomization: true,
            },
            {
              productId: readyProduct.id,
              variantId: readyVariant.id,
              quantity: '1',
              unitPrice: '10.00',
              lineDiscountAmount: '0.00',
              requiresCustomization: false,
            },
          ],
        })
        .expect(201),
    );

    // Gross: (2*20) + (1*10) = 50.00; lineDiscounts: 5.00; orderDiscount: 5.00; totalDiscount: 10.00; total: 40.00
    expect(order.subtotalAmount).toBe('50.00');
    expect(order.lineDiscountsTotal).toBe('5.00');
    expect(order.orderDiscountAmount).toBe('5.00');
    expect(order.discountAmount).toBe('10.00');
    expect(order.totalAmount).toBe('40.00');
    expect(order.balanceAmount).toBe('40.00');
    expect(order.baseCurrencyId).toBe(baseCurrency.id);
    expect(order.exchangeRateId).toBe(exchangeRateId);
    expect(order.exchangeRateValue).toBe('2.50000000');
    expect(order.baseTotalAmount).toBe('100.00'); // 40.00 * 2.5

    const customLine = order.lines.find(
      (l) => l.productId === customProduct.id,
    )!;
    const readyLine = order.lines.find((l) => l.productId === readyProduct.id)!;

    // 2. Rechazar descuento general mayor al neto de líneas (400)
    await request(server)
      .patch(`${ordersBase}/${order.id}`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({ orderDiscountAmount: '99.00' })
      .expect(400);

    // 3. Rechazar personalizaciones en línea no personalizable (400)
    await request(server)
      .put(`${ordersBase}/${order.id}/lines/${readyLine.id}/customizations`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({
        customizations: [
          {
            techniqueId: techDtf.id,
            locationId: locFront.id,
            widthCm: '8',
            heightCm: '8',
            printCount: 1,
          },
        ],
      })
      .expect(400);

    // 4. Rechazar medidas fuera de los límites del producto (max 15 cm en Pecho izquierdo -> 25 cm falla con 400)
    await request(server)
      .put(`${ordersBase}/${order.id}/lines/${customLine.id}/customizations`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({
        customizations: [
          {
            techniqueId: techDtf.id,
            locationId: locFront.id,
            widthCm: '25',
            heightCm: '10',
            printCount: 1,
          },
        ],
      })
      .expect(400);

    // 5. Rechazar unitIndex mayor a la cantidad de la línea (cantidad 2 -> unidad 3 falla con 400)
    await request(server)
      .put(`${ordersBase}/${order.id}/lines/${customLine.id}/customizations`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({
        customizations: [
          {
            techniqueId: techDtf.id,
            locationId: locFront.id,
            widthCm: '8',
            heightCm: '8',
            printCount: 1,
            unitIndex: 3,
          },
        ],
      })
      .expect(400);

    // 6. Guardar múltiples personalizaciones válidas por línea (pecho unidad 1 + espalda unidad 2)
    const savedCusts = bodyOf<OrderLineCustomizationDto[]>(
      await request(server)
        .put(`${ordersBase}/${order.id}/lines/${customLine.id}/customizations`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          customizations: [
            {
              techniqueId: techDtf.id,
              locationId: locFront.id,
              widthCm: '8.5',
              heightCm: '8.5',
              printCount: 1,
              unitIndex: 1,
              notes: 'Alinear a 4 cm del cuello',
            },
            {
              techniqueId: techDtf.id,
              locationId: locBack.id,
              widthCm: '28',
              heightCm: '32',
              printCount: 2,
              unitIndex: 2,
              notes: 'Centrar en espalda alta',
            },
          ],
        })
        .expect(200),
    );
    expect(savedCusts).toHaveLength(2);
    expect(savedCusts[0].unitIndex).toBe(1);
    expect(savedCusts[1].unitIndex).toBe(2);
    expect(savedCusts[0].dtfReady).toBe(false);

    // 7. Subir archivo ORIGINAL e IMPRIMIBLE privados y validar descarga autorizada + aislamiento multi-tenant
    const fakePng = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    const origAtt = bodyOf<OrderCustomizationAttachmentDto>(
      await request(server)
        .post(
          `${ordersBase}/${order.id}/lines/${customLine.id}/customizations/${savedCusts[0].id}/attachments`,
        )
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .field('kind', CustomizationAttachmentKind.ORIGINAL)
        .attach('file', fakePng, {
          filename: 'logo_cliente.png',
          contentType: 'image/png',
        })
        .expect(201),
    );
    expect(origAtt.kind).toBe(CustomizationAttachmentKind.ORIGINAL);

    const printAtt = bodyOf<OrderCustomizationAttachmentDto>(
      await request(server)
        .post(
          `${ordersBase}/${order.id}/lines/${customLine.id}/customizations/${savedCusts[0].id}/attachments`,
        )
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .field('kind', CustomizationAttachmentKind.PRINTABLE)
        .attach('file', fakePng, {
          filename: 'logo_300dpi.png',
          contentType: 'image/png',
        })
        .expect(201),
    );
    expect(printAtt.kind).toBe(CustomizationAttachmentKind.PRINTABLE);

    // Formato no permitido -> 400
    await request(server)
      .post(
        `${ordersBase}/${order.id}/lines/${customLine.id}/customizations/${savedCusts[0].id}/attachments`,
      )
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .field('kind', CustomizationAttachmentKind.ORIGINAL)
      .attach('file', Buffer.from('echo pwn'), {
        filename: 'script.sh',
        contentType: 'application/x-sh',
      })
      .expect(400);

    // Descarga autorizada funciona y otro tenant recibe 404
    const dlRes = await request(server)
      .get(
        `${ordersBase}/${order.id}/lines/${customLine.id}/customizations/${savedCusts[0].id}/attachments/${printAtt.id}/download`,
      )
      .set('Authorization', `Bearer ${ctx.viewer.token}`)
      .expect(200);
    expect(dlRes.headers['cache-control']).toContain('private');

    await request(server)
      .get(
        `${ordersBase}/${order.id}/lines/${customLine.id}/customizations/${savedCusts[0].id}/attachments/${printAtt.id}/download`,
      )
      .set('Authorization', `Bearer ${ctx.foreign.token}`)
      .expect(404);

    // 8. Aprobar personalización y verificar que editar el pedido pasando line.id preserva personalizaciones y archivos + dtfReady = true
    const approved = bodyOf<OrderLineCustomizationDto>(
      await request(server)
        .patch(
          `${ordersBase}/${order.id}/lines/${customLine.id}/customizations/${savedCusts[0].id}/approval`,
        )
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({ approvalStatus: CustomizationApprovalStatus.APPROVED })
        .expect(200),
    );
    expect(approved.approvalStatus).toBe(CustomizationApprovalStatus.APPROVED);
    expect(approved.dtfReady).toBe(true);
    expect(approved.attachments).toHaveLength(2);

    const updatedOrder = bodyOf<OrderDetailDto>(
      await request(server)
        .patch(`${ordersBase}/${order.id}`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          orderDiscountAmount: '2.00',
          lines: [
            {
              id: customLine.id,
              productId: customProduct.id,
              variantId: customVariant.id,
              quantity: '2',
              unitPrice: '20.00',
              lineDiscountAmount: '5.00',
              requiresCustomization: true,
            },
          ],
        })
        .expect(200),
    );
    expect(updatedOrder.totalAmount).toBe('33.00'); // 40 - 5 - 2
    expect(updatedOrder.lines[0].id).toBe(customLine.id);
    expect(updatedOrder.lines[0].customizations).toHaveLength(2);
    expect(updatedOrder.lines[0].customizations[0].attachments).toHaveLength(2);
  });
});
