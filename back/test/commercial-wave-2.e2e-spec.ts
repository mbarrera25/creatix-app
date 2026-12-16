import { randomUUID } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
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
import { Client, ClientAddress } from '../src/modules/commercial/client.entity';
import {
  OrderCatalogVariantOptionDto,
  OrderDetailDto,
  OrderFormOptionsResponseDto,
  OrderPageDto,
} from '../src/modules/commercial/order.dto';
import {
  OrderEventType,
  OrderProductionStatus,
  OrderStatus,
} from '../src/modules/commercial/order.entity';
import { InventoryBalance } from '../src/modules/inventory/inventory-balance.entity';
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
import { AuditLog } from '../src/modules/tenants/audit-log.entity';
import { Branch } from '../src/modules/tenants/branch.entity';
import {
  TenantMembership,
  TenantRole,
} from '../src/modules/tenants/tenant-membership.entity';
import { User } from '../src/modules/tenants/user.entity';
import { bodyOf, openCatalogTestContext } from './support/catalog-test-context';

describe('Gestión comercial Ola 2 — Pedidos, colaboración multiusuario y líneas (PostgreSQL y API)', () => {
  let ctx: Awaited<ReturnType<typeof openCatalogTestContext>>;
  const ordersBase = '/api/tenants/active/orders';

  let branch: Branch;
  let channel: SalesChannel;
  let deliverySimple: DeliveryMethod;
  let deliveryStrict: DeliveryMethod;
  let currency: Currency;
  let client: Client;
  let clientAddress: ClientAddress;
  let campaign: Campaign;
  let customProduct: Product;
  let customVariant: ProductVariant;
  let readyProduct: Product;
  let readyVariant: ProductVariant;
  let nonSellableProduct: Product;
  let nonSellableVariant: ProductVariant;
  let memberB: { id: string; token: string };

  beforeAll(async () => {
    ctx = await openCatalogTestContext('commercial-w2');

    // Crear segundo miembro activo (memberB) en la misma empresa para colaboración multiusuario
    const userB = await ctx.db.getRepository(User).save({
      email: `${randomUUID()}@commercial-w2.test`,
      passwordHash: 'fixture',
      firstName: 'Carlos',
      lastName: 'Colaborador',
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
      name: 'Sucursal Centro',
      isActive: true,
    });

    channel = await ctx.db.getRepository(SalesChannel).save({
      tenantId: ctx.tenantId,
      name: 'WhatsApp',
      code: 'WHATSAPP',
      isActive: true,
    });

    deliverySimple = await ctx.db.getRepository(DeliveryMethod).save({
      tenantId: ctx.tenantId,
      name: 'Retiro en tienda',
      code: 'RETIRO',
      requiresAddress: false,
      requiresDate: false,
      isActive: true,
    });

    deliveryStrict = await ctx.db.getRepository(DeliveryMethod).save({
      tenantId: ctx.tenantId,
      name: 'Delivery motorizado',
      code: 'DELIVERY',
      requiresAddress: true,
      requiresDate: true,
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
      fullName: 'Valeria Mendoza',
      normalizedName: 'valeria mendoza',
      whatsapp: '+58 412 555 0192',
      normalizedWhatsapp: '584125550192',
      isActive: true,
      createdByUserId: ctx.owner.id,
      updatedByUserId: ctx.owner.id,
    });

    clientAddress = await ctx.db.getRepository(ClientAddress).save({
      tenantId: ctx.tenantId,
      clientId: client.id,
      label: 'Oficina',
      addressLine: 'Av. Francisco de Miranda, Piso 4',
      city: 'Caracas',
      isPrimary: true,
      isActive: true,
      createdByUserId: ctx.owner.id,
      updatedByUserId: ctx.owner.id,
    });

    campaign = await ctx.db.getRepository(Campaign).save({
      tenantId: ctx.tenantId,
      name: 'Shakira 2027',
      normalizedName: 'shakira 2027',
      status: CampaignStatus.ACTIVE,
      isPermanent: false,
      createdByUserId: ctx.owner.id,
      updatedByUserId: ctx.owner.id,
    });

    const unit = (await ctx.db.getRepository(UnitOfMeasure).findOne({
      where: {},
    }))!;

    customProduct = await ctx.db.getRepository(Product).save({
      tenantId: ctx.tenantId,
      code: 'FRAN-01',
      name: 'Franela Algodón',
      baseUnitId: unit.id,
      type: ProductType.BASE,
      inventoryControl: InventoryControl.EXACT,
      supplyPreference: SupplyPreference.STOCK,
      sellable: true,
      customizable: true,
      isActive: true,
    });
    customVariant = await ctx.db.getRepository(ProductVariant).save({
      tenantId: ctx.tenantId,
      productId: customProduct.id,
      combinationKey: '',
      isActive: true,
    });

    readyProduct = await ctx.db.getRepository(Product).save({
      tenantId: ctx.tenantId,
      code: 'BOLS-01',
      name: 'Bolsa Regalo',
      baseUnitId: unit.id,
      type: ProductType.FINISHED,
      inventoryControl: InventoryControl.NONE,
      supplyPreference: SupplyPreference.ON_DEMAND,
      sellable: true,
      customizable: false,
      isActive: true,
    });
    readyVariant = await ctx.db.getRepository(ProductVariant).save({
      tenantId: ctx.tenantId,
      productId: readyProduct.id,
      combinationKey: '',
      isActive: true,
    });

    nonSellableProduct = await ctx.db.getRepository(Product).save({
      tenantId: ctx.tenantId,
      code: 'TINT-01',
      name: 'Tinta DTF Blanca',
      baseUnitId: unit.id,
      type: ProductType.SUPPLY,
      inventoryControl: InventoryControl.ESTIMATED,
      supplyPreference: SupplyPreference.STOCK,
      sellable: false,
      customizable: false,
      isActive: true,
    });
    nonSellableVariant = await ctx.db.getRepository(ProductVariant).save({
      tenantId: ctx.tenantId,
      productId: nonSellableProduct.id,
      combinationKey: '',
      isActive: true,
    });

    // Existencias reales para customVariant (15 unidades físicas)
    const warehouse = await ctx.db.getRepository(Warehouse).save({
      tenantId: ctx.tenantId,
      branchId: branch.id,
      code: 'ALM-01',
      name: 'Almacén Central',
      type: WarehouseType.PHYSICAL,
      isTransit: false,
      isDefault: true,
      isActive: true,
    });
    const location = await ctx.db.getRepository(WarehouseLocation).save({
      tenantId: ctx.tenantId,
      warehouseId: warehouse.id,
      code: 'GENERAL',
      name: 'Ubicación general',
      isDefault: true,
      isActive: true,
    });
    await ctx.db.getRepository(InventoryBalance).save({
      tenantId: ctx.tenantId,
      warehouseId: warehouse.id,
      locationId: location.id,
      variantId: customVariant.id,
      physicalQuantity: '15.000000000000',
      reservedQuantity: '0.000000000000',
      transitQuantity: '0.000000000000',
    });
  });

  afterAll(async () => {
    await ctx?.close();
    if (memberB?.id) {
      try {
        await ctx?.db?.getRepository(User)?.delete({ id: memberB.id });
      } catch {
        // Ignored after close
      }
    }
  });

  it('CREAT-43/44: consulta opciones/existencias, crea borrador, valida confirmación, snapshots y colaboración multiusuario', async () => {
    const server = ctx.app.getHttpServer();

    // Opciones de formulario y consulta de variantes con stock en vivo
    const formOpts = bodyOf<OrderFormOptionsResponseDto>(
      await request(server)
        .get(`${ordersBase}/form-options`)
        .set('Authorization', `Bearer ${ctx.member.token}`)
        .expect(200),
    );
    expect(formOpts.branches.map((b) => b.id)).toContain(branch.id);
    expect(formOpts.owners.map((o) => o.id)).toEqual(
      expect.arrayContaining([ctx.owner.id, ctx.member.id, memberB.id]),
    );
    expect(formOpts.permissions).toContain('ORDERS_MANAGE');
    expect(formOpts.permissions).not.toContain('ORDERS_REASSIGN');

    const variants = bodyOf<OrderCatalogVariantOptionDto[]>(
      await request(server)
        .get(`${ordersBase}/catalog-variants`)
        .set('Authorization', `Bearer ${ctx.member.token}`)
        .expect(200),
    );
    const customOpt = variants.find((v) => v.variantId === customVariant.id);
    const readyOpt = variants.find((v) => v.variantId === readyVariant.id);
    expect(customOpt).toMatchObject({
      customizable: true,
      availableQuantity: '15',
      stockStatus: 'IN_STOCK',
    });
    expect(readyOpt).toMatchObject({
      customizable: false,
      availableQuantity: null,
      stockStatus: 'NOT_APPLICABLE',
    });
    expect(variants.some((v) => v.variantId === nonSellableVariant.id)).toBe(
      false,
    );

    // MEMBER no puede asignar pedido a otro responsable al crear (403)
    await request(server)
      .post(ordersBase)
      .set('Authorization', `Bearer ${ctx.member.token}`)
      .send({
        clientId: client.id,
        branchId: branch.id,
        salesChannelId: channel.id,
        deliveryMethodId: deliverySimple.id,
        currencyId: currency.id,
        ownerUserId: memberB.id,
      })
      .expect(403);

    // Usuario A (ctx.member) crea borrador sin líneas -> responsable por defecto = creador (A)
    const draft = bodyOf<OrderDetailDto>(
      await request(server)
        .post(ordersBase)
        .set('Authorization', `Bearer ${ctx.member.token}`)
        .send({
          clientId: client.id,
          branchId: branch.id,
          campaignId: campaign.id,
          salesChannelId: channel.id,
          deliveryMethodId: deliveryStrict.id,
          currencyId: currency.id,
          orderDate: '2026-12-16',
          estimatedDeliveryDate: '2026-12-20',
          deliveryAddressId: clientAddress.id,
          notes: 'Pedido inicial del concierto',
        })
        .expect(201),
    );

    expect(draft.orderNumber).toBe('PED-0001');
    expect(draft.status).toBe(OrderStatus.DRAFT);
    expect(draft.createdBy.id).toBe(ctx.member.id);
    expect(draft.owner.id).toBe(ctx.member.id);
    expect(draft.deliverySnapshot.addressLine).toBe(
      'Av. Francisco de Miranda, Piso 4',
    );
    expect(draft.deliveryMethodSnapshot.requiresAddress).toBe(true);

    // No se puede confirmar un borrador sin líneas (400)
    await request(server)
      .post(`${ordersBase}/${draft.id}/confirm`)
      .set('Authorization', `Bearer ${ctx.member.token}`)
      .expect(400);

    // Rechazar producto no vendible y personalización sobre producto listo para venta
    await request(server)
      .patch(`${ordersBase}/${draft.id}`)
      .set('Authorization', `Bearer ${memberB.token}`)
      .send({
        lines: [
          {
            productId: nonSellableProduct.id,
            variantId: nonSellableVariant.id,
            quantity: '1',
            unitPrice: '10.00',
          },
        ],
      })
      .expect(400);

    await request(server)
      .patch(`${ordersBase}/${draft.id}`)
      .set('Authorization', `Bearer ${memberB.token}`)
      .send({
        lines: [
          {
            productId: readyProduct.id,
            variantId: readyVariant.id,
            quantity: '1',
            unitPrice: '3.00',
            requiresCustomization: true,
          },
        ],
      })
      .expect(400);

    // Usuario B (memberB) ve el pedido en Todos, pero NO en Mis pedidos
    const allForB = bodyOf<OrderPageDto>(
      await request(server)
        .get(`${ordersBase}?scope=all`)
        .set('Authorization', `Bearer ${memberB.token}`)
        .expect(200),
    );
    expect(allForB.items.some((i) => i.id === draft.id)).toBe(true);

    const mineForB = bodyOf<OrderPageDto>(
      await request(server)
        .get(`${ordersBase}?scope=mine`)
        .set('Authorization', `Bearer ${memberB.token}`)
        .expect(200),
    );
    expect(mineForB.items.some((i) => i.id === draft.id)).toBe(false);

    // Usuario B agrega líneas válidas y confirma el pedido -> NO cambia owner ni createdBy
    const updatedByB = bodyOf<OrderDetailDto>(
      await request(server)
        .patch(`${ordersBase}/${draft.id}`)
        .set('Authorization', `Bearer ${memberB.token}`)
        .send({
          lines: [
            {
              productId: customProduct.id,
              variantId: customVariant.id,
              quantity: '2',
              unitPrice: '18.50',
              requiresCustomization: true,
              notes: 'Estampado espalda',
            },
            {
              productId: readyProduct.id,
              variantId: readyVariant.id,
              quantity: '3',
              unitPrice: '2.00',
              requiresCustomization: false,
            },
          ],
        })
        .expect(200),
    );
    expect(updatedByB.totalAmount).toBe('43.00');
    expect(updatedByB.productionStatus).toBe(OrderProductionStatus.PENDING);
    expect(updatedByB.createdBy.id).toBe(ctx.member.id);
    expect(updatedByB.owner.id).toBe(ctx.member.id);
    expect(updatedByB.updatedBy.id).toBe(memberB.id);
    expect(updatedByB.lines).toHaveLength(2);
    expect(updatedByB.lines[0].productNameSnapshot).toBe('Franela Algodón');
    expect(updatedByB.lines[0].availableQuantity).toBe('15');

    const confirmed = bodyOf<OrderDetailDto>(
      await request(server)
        .post(`${ordersBase}/${draft.id}/confirm`)
        .set('Authorization', `Bearer ${memberB.token}`)
        .expect(201),
    );
    expect(confirmed.status).toBe(OrderStatus.CONFIRMED);
    expect(confirmed.owner.id).toBe(ctx.member.id);
    expect(confirmed.createdBy.id).toBe(ctx.member.id);

    // MEMBER no puede reasignar responsable (403)
    await request(server)
      .patch(`${ordersBase}/${draft.id}/owner`)
      .set('Authorization', `Bearer ${memberB.token}`)
      .send({ ownerUserId: memberB.id })
      .expect(403);

    // ADMIN/OWNER reasigna de A -> B con auditoría; creador sigue inmutable A
    const reassigned = bodyOf<OrderDetailDto>(
      await request(server)
        .patch(`${ordersBase}/${draft.id}/owner`)
        .set('Authorization', `Bearer ${ctx.admin.token}`)
        .send({
          ownerUserId: memberB.id,
          reason: 'Cobertura de turno',
        })
        .expect(200),
    );
    expect(reassigned.owner.id).toBe(memberB.id);
    expect(reassigned.createdBy.id).toBe(ctx.member.id);
    expect(
      reassigned.events.some(
        (e) =>
          e.eventType === OrderEventType.ORDER_OWNER_REASSIGNED &&
          e.previousOwner?.id === ctx.member.id &&
          e.newOwner?.id === memberB.id &&
          e.actor.id === ctx.admin.id,
      ),
    ).toBe(true);

    // Ahora sí aparece en Mis pedidos de B y deja de aparecer en Mis pedidos de A
    const mineAfterForB = bodyOf<OrderPageDto>(
      await request(server)
        .get(`${ordersBase}?scope=mine`)
        .set('Authorization', `Bearer ${memberB.token}`)
        .expect(200),
    );
    expect(mineAfterForB.items.some((i) => i.id === draft.id)).toBe(true);

    const mineAfterForA = bodyOf<OrderPageDto>(
      await request(server)
        .get(`${ordersBase}?scope=mine`)
        .set('Authorization', `Bearer ${ctx.member.token}`)
        .expect(200),
    );
    expect(mineAfterForA.items.some((i) => i.id === draft.id)).toBe(false);

    // Rechazar reasignación a usuario de otra empresa (400)
    await request(server)
      .patch(`${ordersBase}/${draft.id}/owner`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({ ownerUserId: ctx.foreign.id })
      .expect(400);

    // Desactivar membresía del creador A conserva referencia histórica en el pedido
    await ctx.db
      .getRepository(TenantMembership)
      .update(
        { tenantId: ctx.tenantId, userId: ctx.member.id },
        { isActive: false },
      );

    const afterDeactivation = bodyOf<OrderDetailDto>(
      await request(server)
        .get(`${ordersBase}/${draft.id}`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .expect(200),
    );
    expect(afterDeactivation.createdBy.id).toBe(ctx.member.id);
    expect(afterDeactivation.createdBy.isActiveMember).toBe(false);

    // Rechazar reasignar a miembro desactivado (400)
    await request(server)
      .patch(`${ordersBase}/${draft.id}/owner`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({ ownerUserId: ctx.member.id })
      .expect(400);

    // VIEWER consulta pero recibe 403 en mutaciones
    await request(server)
      .get(`${ordersBase}/${draft.id}`)
      .set('Authorization', `Bearer ${ctx.viewer.token}`)
      .expect(200);
    await request(server)
      .post(ordersBase)
      .set('Authorization', `Bearer ${ctx.viewer.token}`)
      .send({
        clientId: client.id,
        branchId: branch.id,
        salesChannelId: channel.id,
        deliveryMethodId: deliverySimple.id,
        currencyId: currency.id,
      })
      .expect(403);

    // Aislamiento multi-tenant estricto
    await request(server)
      .get(`${ordersBase}/${draft.id}`)
      .set('Authorization', `Bearer ${ctx.foreign.token}`)
      .expect(404);
    await request(server)
      .patch(`${ordersBase}/${draft.id}/owner`)
      .set('Authorization', `Bearer ${ctx.foreign.token}`)
      .send({ ownerUserId: ctx.foreign.id })
      .expect(404);

    // Auditoría CRX-010 registrada
    const audits = await ctx.db.getRepository(AuditLog).find({
      where: { tenantId: ctx.tenantId, entityId: draft.id },
    });
    expect(audits.map((a) => a.action)).toEqual(
      expect.arrayContaining([
        'COMMERCIAL_ORDER_CREATED',
        'COMMERCIAL_ORDER_UPDATED',
        'COMMERCIAL_ORDER_CONFIRMED',
        'COMMERCIAL_ORDER_OWNER_REASSIGNED',
      ]),
    );
  });

  it('permite guardar borrador sin canal de venta ni modalidad de entrega y exige ambos al confirmar', async () => {
    const server = ctx.app.getHttpServer();

    // 1. Crear borrador sin canal de venta ni modalidad de entrega -> permitido
    const partialDraft = bodyOf<OrderDetailDto>(
      await request(server)
        .post(ordersBase)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          clientId: client.id,
          branchId: branch.id,
          currencyId: currency.id,
          lines: [
            {
              productId: readyProduct.id,
              variantId: readyVariant.id,
              quantity: '1',
              unitPrice: '10.00',
            },
          ],
        })
        .expect(201),
    );
    expect(partialDraft.status).toBe(OrderStatus.DRAFT);
    expect(partialDraft.salesChannelId).toBeNull();
    expect(partialDraft.salesChannelName).toBeNull();
    expect(partialDraft.deliveryMethodId).toBeNull();
    expect(partialDraft.deliveryMethodName).toBeNull();
    expect(partialDraft.deliveryMethodSnapshot).toBeNull();

    // 2. Confirmar sin canal ni modalidad -> rechazado (400)
    await request(server)
      .post(`${ordersBase}/${partialDraft.id}/confirm`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .expect(400);

    // 3. Asignar solo canal de venta -> confirmar sigue rechazando por modalidad faltante (400)
    await request(server)
      .patch(`${ordersBase}/${partialDraft.id}`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({ salesChannelId: channel.id })
      .expect(200);

    await request(server)
      .post(`${ordersBase}/${partialDraft.id}/confirm`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .expect(400);

    // 4. Asignar modalidad de entrega y confirmar -> permitido (200)
    await request(server)
      .patch(`${ordersBase}/${partialDraft.id}`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({ deliveryMethodId: deliverySimple.id })
      .expect(200);

    const confirmed = bodyOf<OrderDetailDto>(
      await request(server)
        .post(`${ordersBase}/${partialDraft.id}/confirm`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .expect(201),
    );
    expect(confirmed.status).toBe(OrderStatus.CONFIRMED);
    expect(confirmed.salesChannelId).toBe(channel.id);
    expect(confirmed.deliveryMethodId).toBe(deliverySimple.id);

    // 5. En pedido ya confirmado no se puede vaciar canal ni modalidad (400)
    await request(server)
      .patch(`${ordersBase}/${partialDraft.id}`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({ salesChannelId: null })
      .expect(400);

    await request(server)
      .patch(`${ordersBase}/${partialDraft.id}`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({ deliveryMethodId: null })
      .expect(400);
  });
});
