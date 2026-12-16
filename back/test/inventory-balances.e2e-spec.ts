import request from 'supertest';
import { UnitOfMeasure } from '../src/modules/catalogs/unit-of-measure.entity';
import {
  InventoryBalancePageDto,
  InventoryBalanceResponseDto,
} from '../src/modules/inventory/inventory-balance.dto';
import { InventoryBalancesService } from '../src/modules/inventory/inventory-balances.service';
import { WarehouseLocationResponseDto } from '../src/modules/inventory/warehouse-location.dto';
import { WarehouseResponseDto } from '../src/modules/inventory/warehouse.dto';
import { WarehouseType } from '../src/modules/inventory/warehouse.entity';
import {
  InventoryControl,
  Product,
  ProductType,
  ProductVariant,
  SupplyPreference,
} from '../src/modules/products/product.entity';
import { Branch } from '../src/modules/tenants/branch.entity';
import { bodyOf, openCatalogTestContext } from './support/catalog-test-context';

describe('Modelo de existencias por variante (CREAT-28 · PostgreSQL y API)', () => {
  let ctx: Awaited<ReturnType<typeof openCatalogTestContext>>;
  let balancesService: InventoryBalancesService;
  let branch: Branch;
  let physicalWh: WarehouseResponseDto;
  let transitWh: WarehouseResponseDto;
  let shelfLocation: WarehouseLocationResponseDto;
  let simpleVariant: ProductVariant;
  let serviceVariant: ProductVariant;
  let uncontrolledVariant: ProductVariant;

  const warehousesBase = '/api/tenants/active/warehouses';
  const locationsBase = '/api/tenants/active/warehouse-locations';
  const balancesBase = '/api/tenants/active/inventory/balances';

  beforeAll(async () => {
    ctx = await openCatalogTestContext('inventory-balances');
    balancesService = ctx.app.get(InventoryBalancesService);

    branch = await ctx.db.getRepository(Branch).save({
      tenantId: ctx.tenantId,
      name: 'Sede Central',
      isActive: true,
    });

    const server = ctx.app.getHttpServer();
    physicalWh = bodyOf<WarehouseResponseDto>(
      await request(server)
        .post(warehousesBase)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          branchId: branch.id,
          code: 'ALM-FIS',
          name: 'Almacén Físico',
          type: WarehouseType.PHYSICAL,
          isDefault: true,
        })
        .expect(201),
    );

    transitWh = bodyOf<WarehouseResponseDto>(
      await request(server)
        .post(warehousesBase)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          branchId: branch.id,
          code: 'ALM-TR',
          name: 'Almacén Tránsito',
          type: WarehouseType.VIRTUAL,
          isTransit: true,
        })
        .expect(201),
    );

    shelfLocation = bodyOf<WarehouseLocationResponseDto>(
      await request(server)
        .post(locationsBase)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          warehouseId: physicalWh.id,
          code: 'EST-A',
          name: 'Estante A',
        })
        .expect(201),
    );

    const baseUnit = await ctx.db.getRepository(UnitOfMeasure).findOneByOrFail({
      isBaseUnit: true,
      isActive: true,
    });

    const productsRepo = ctx.db.getRepository(Product);
    const variantsRepo = ctx.db.getRepository(ProductVariant);

    const simpleProduct = await productsRepo.save({
      tenantId: ctx.tenantId,
      code: 'TAZ-01',
      name: 'Taza blanca 11oz',
      baseUnitId: baseUnit.id,
      type: ProductType.BASE,
      inventoryControl: InventoryControl.EXACT,
      supplyPreference: SupplyPreference.STOCK,
    });
    simpleVariant = await variantsRepo.save({
      tenantId: ctx.tenantId,
      productId: simpleProduct.id,
      combinationKey: '',
      isActive: true,
    });

    const serviceProduct = await productsRepo.save({
      tenantId: ctx.tenantId,
      code: 'SRV-01',
      name: 'Servicio de diseño',
      baseUnitId: baseUnit.id,
      type: ProductType.SERVICE,
      inventoryControl: InventoryControl.NONE,
      supplyPreference: SupplyPreference.ON_DEMAND,
    });
    serviceVariant = await variantsRepo.save({
      tenantId: ctx.tenantId,
      productId: serviceProduct.id,
      combinationKey: '',
      isActive: true,
    });

    const uncontrolledProduct = await productsRepo.save({
      tenantId: ctx.tenantId,
      code: 'AUX-01',
      name: 'Cinta térmica',
      baseUnitId: baseUnit.id,
      type: ProductType.SUPPLY,
      inventoryControl: InventoryControl.NONE,
      supplyPreference: SupplyPreference.STOCK,
    });
    uncontrolledVariant = await variantsRepo.save({
      tenantId: ctx.tenantId,
      productId: uncontrolledProduct.id,
      combinationKey: '',
      isActive: true,
    });
  });

  afterAll(async () => {
    await ctx?.close();
  });

  it('retorna cero sin fila para variante simple controlada y rechaza servicios o artículos sin control', async () => {
    const server = ctx.app.getHttpServer();

    // Consulta sin saldo para variante controlada (resolviendo ubicación GENERAL automáticamente)
    const zeroBalance = bodyOf<InventoryBalanceResponseDto>(
      await request(server)
        .get(`${balancesBase}/identity`)
        .query({
          warehouseId: physicalWh.id,
          variantId: simpleVariant.id,
        })
        .set('Authorization', `Bearer ${ctx.viewer.token}`)
        .expect(200),
    );
    expect(zeroBalance).toMatchObject({
      exists: false,
      warehouseId: physicalWh.id,
      locationId: physicalWh.defaultLocationId,
      locationCode: 'GENERAL',
      variantId: simpleVariant.id,
      isDefaultVariant: true,
      physicalQuantity: '0',
      reservedQuantity: '0',
      availableQuantity: '0',
      transitQuantity: '0',
    });

    // Servicio rechazado (400)
    await request(server)
      .get(`${balancesBase}/identity`)
      .query({
        warehouseId: physicalWh.id,
        variantId: serviceVariant.id,
      })
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .expect(400);

    // Artículo sin control rechazado (400)
    await request(server)
      .get(`${balancesBase}/identity`)
      .query({
        warehouseId: physicalWh.id,
        variantId: uncontrolledVariant.id,
      })
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .expect(400);

    // No existen mutaciones HTTP directas sobre saldos
    await request(server)
      .post(balancesBase)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({})
      .expect(404);
  });

  it('actualiza saldos con aritmética decimal exacta, controla concurrencia, tránsito y bloquea desactivación', async () => {
    const server = ctx.app.getHttpServer();

    // Rechazo al intentar generar saldo en servicio desde el contrato interno
    await expect(
      ctx.db.transaction((manager) =>
        balancesService.applyDelta(manager, {
          tenantId: ctx.tenantId,
          warehouseId: physicalWh.id,
          locationId: shelfLocation.id,
          variantId: serviceVariant.id,
          physicalDelta: '1',
        }),
      ),
    ).rejects.toThrow(/no genera existencias/);

    // 5 actualizaciones concurrentes de 1.500000000001 -> exactamente 7.500000000005
    await Promise.all(
      Array.from({ length: 5 }, () =>
        ctx.db.transaction((manager) =>
          balancesService.applyDelta(manager, {
            tenantId: ctx.tenantId,
            warehouseId: physicalWh.id,
            locationId: shelfLocation.id,
            variantId: simpleVariant.id,
            physicalDelta: '1.500000000001',
          }),
        ),
      ),
    );

    // Reservar 2.5 y registrar 3 en tránsito (tránsito separado)
    const afterReserve = await ctx.db.transaction((manager) =>
      balancesService.applyDelta(manager, {
        tenantId: ctx.tenantId,
        warehouseId: physicalWh.id,
        locationId: shelfLocation.id,
        variantId: simpleVariant.id,
        reservedDelta: '2.5',
        transitDelta: '3',
      }),
    );
    expect(afterReserve).toMatchObject({
      physicalQuantity: '7.500000000005',
      reservedQuantity: '2.5',
      availableQuantity: '5.000000000005',
      transitQuantity: '3',
    });

    // No permite saldo físico negativo ni reserva mayor que físico
    await expect(
      ctx.db.transaction((manager) =>
        balancesService.applyDelta(manager, {
          tenantId: ctx.tenantId,
          warehouseId: physicalWh.id,
          locationId: shelfLocation.id,
          variantId: simpleVariant.id,
          physicalDelta: '-10',
        }),
      ),
    ).rejects.toThrow(/negativo/);

    await expect(
      ctx.db.transaction((manager) =>
        balancesService.applyDelta(manager, {
          tenantId: ctx.tenantId,
          warehouseId: physicalWh.id,
          locationId: shelfLocation.id,
          variantId: simpleVariant.id,
          reservedDelta: '6',
        }),
      ),
    ).rejects.toThrow(/superar la existencia física/);

    // Almacén virtual de tránsito nunca suma a disponible ni permite reservas
    const transitResult = await ctx.db.transaction((manager) =>
      balancesService.applyDelta(manager, {
        tenantId: ctx.tenantId,
        warehouseId: transitWh.id,
        locationId: transitWh.defaultLocationId!,
        variantId: simpleVariant.id,
        physicalDelta: '4',
      }),
    );
    expect(transitResult.availableQuantity).toBe('0');

    await expect(
      ctx.db.transaction((manager) =>
        balancesService.applyDelta(manager, {
          tenantId: ctx.tenantId,
          warehouseId: transitWh.id,
          locationId: transitWh.defaultLocationId!,
          variantId: simpleVariant.id,
          reservedDelta: '1',
        }),
      ),
    ).rejects.toThrow(/virtual o de tránsito/);

    // Consulta paginada de solo lectura
    const page = bodyOf<InventoryBalancePageDto>(
      await request(server)
        .get(balancesBase)
        .query({ warehouseId: physicalWh.id, locationId: shelfLocation.id })
        .set('Authorization', `Bearer ${ctx.member.token}`)
        .expect(200),
    );
    expect(page.total).toBe(1);
    expect(page.items[0]).toMatchObject({
      physicalQuantity: '7.500000000005',
      reservedQuantity: '2.5',
      availableQuantity: '5.000000000005',
      transitQuantity: '3',
    });

    // Aislamiento entre tenants
    await request(server)
      .get(`${balancesBase}/identity`)
      .query({
        warehouseId: physicalWh.id,
        locationId: shelfLocation.id,
        variantId: simpleVariant.id,
      })
      .set('Authorization', `Bearer ${ctx.foreign.token}`)
      .expect(404);

    // Bloqueo real de desactivación de ubicación y almacén con existencias
    await request(server)
      .patch(`${locationsBase}/${shelfLocation.id}/status`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({ isActive: false })
      .expect(409);

    await request(server)
      .patch(`${warehousesBase}/${physicalWh.id}/status`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({ isActive: false })
      .expect(409);

    // Llevar saldo de la ubicación a cero -> permite desactivar la ubicación
    await ctx.db.transaction((manager) =>
      balancesService.applyDelta(manager, {
        tenantId: ctx.tenantId,
        warehouseId: physicalWh.id,
        locationId: shelfLocation.id,
        variantId: simpleVariant.id,
        physicalDelta: '-7.500000000005',
        reservedDelta: '-2.5',
        transitDelta: '-3',
      }),
    );

    await request(server)
      .patch(`${locationsBase}/${shelfLocation.id}/status`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({ isActive: false })
      .expect(200);
  });
});
