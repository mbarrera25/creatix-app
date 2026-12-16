import request from 'supertest';
import {
  UnitDimension,
  UnitOfMeasure,
  UnitOrigin,
} from '../src/modules/catalogs/unit-of-measure.entity';
import { InventoryAdjustmentPageDto } from '../src/modules/inventory/inventory-adjustment.dto';
import { InventoryBalanceResponseDto } from '../src/modules/inventory/inventory-balance.dto';
import { InventoryBalancesService } from '../src/modules/inventory/inventory-balances.service';
import {
  InventoryConsumptionHistoryPageDto,
  InventoryConsumptionPageDto,
} from '../src/modules/inventory/inventory-consumption.dto';
import { InventoryKardexPageDto } from '../src/modules/inventory/inventory-kardex.dto';
import { InventoryMovementDetailDto } from '../src/modules/inventory/inventory-movement.dto';
import {
  InventoryAdjustmentMode,
  InventoryMovementDirection,
  InventoryMovementPrecision,
  InventoryMovementStatus,
  InventoryMovementType,
} from '../src/modules/inventory/inventory-movement.entity';
import { InventoryOpeningPageDto } from '../src/modules/inventory/inventory-opening.dto';
import {
  InventoryStockPageDto,
  InventoryStockStatus,
} from '../src/modules/inventory/inventory-stock.dto';
import { WarehouseResponseDto } from '../src/modules/inventory/warehouse.dto';
import { WarehouseType } from '../src/modules/inventory/warehouse.entity';
import {
  EquivalenceKind,
  ProductUnitEquivalence,
  UnitUse,
} from '../src/modules/products/product-configuration.entity';
import {
  InventoryControl,
  Product,
  ProductType,
  ProductVariant,
  SupplyPreference,
} from '../src/modules/products/product.entity';
import { AuditLog } from '../src/modules/tenants/audit-log.entity';
import { Branch } from '../src/modules/tenants/branch.entity';
import { bodyOf, openCatalogTestContext } from './support/catalog-test-context';

describe('Inventario Ola 4 MVP (CREAT-30, 31, 33, 36, 37 · PostgreSQL y API)', () => {
  let ctx: Awaited<ReturnType<typeof openCatalogTestContext>>;
  let balancesService: InventoryBalancesService;
  let branch: Branch;
  let wh: WarehouseResponseDto;
  let exactVariant: ProductVariant;
  let secondExactVariant: ProductVariant;
  let estimatedVariant: ProductVariant;
  let periodicVariant: ProductVariant;
  let serviceVariant: ProductVariant;
  let boxUnit: UnitOfMeasure;
  let boxEquivalence: ProductUnitEquivalence;

  const warehousesBase = '/api/tenants/active/warehouses';
  const balancesBase = '/api/tenants/active/inventory/balances';
  const openingsBase = '/api/tenants/active/inventory/openings';
  const adjustmentsBase = '/api/tenants/active/inventory/adjustments';
  const consumptionsBase = '/api/tenants/active/inventory/consumptions';
  const kardexBase = '/api/tenants/active/inventory/kardex';
  const stockBase = '/api/tenants/active/inventory/stock';

  beforeAll(async () => {
    ctx = await openCatalogTestContext('inventory-wave-4');
    balancesService = ctx.app.get(InventoryBalancesService);

    branch = await ctx.db.getRepository(Branch).save({
      tenantId: ctx.tenantId,
      name: 'Sede Ola 4',
      isActive: true,
    });

    const server = ctx.app.getHttpServer();
    wh = bodyOf<WarehouseResponseDto>(
      await request(server)
        .post(warehousesBase)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          branchId: branch.id,
          code: 'ALM-O4',
          name: 'Almacén Principal Ola 4',
          type: WarehouseType.PHYSICAL,
          isDefault: true,
        })
        .expect(201),
    );

    const qtyUnit = await ctx.db.getRepository(UnitOfMeasure).findOneByOrFail({
      isBaseUnit: true,
      dimension: UnitDimension.QUANTITY,
      isActive: true,
    });

    const meterUnit = await ctx.db.getRepository(UnitOfMeasure).save({
      tenantId: ctx.tenantId,
      name: 'Metro lineal Ola4',
      code: 'MTO4',
      symbol: 'm',
      dimension: UnitDimension.LENGTH,
      origin: UnitOrigin.COMPANY,
      conversionFactor: '1',
      isBaseUnit: false,
      isActive: true,
    });

    boxUnit = await ctx.db.getRepository(UnitOfMeasure).save({
      tenantId: ctx.tenantId,
      name: 'Caja x10',
      code: 'CJ10O4',
      symbol: 'cj10',
      dimension: UnitDimension.QUANTITY,
      origin: UnitOrigin.COMPANY,
      conversionFactor: '10',
      isBaseUnit: false,
      isActive: true,
    });

    const productsRepo = ctx.db.getRepository(Product);
    const variantsRepo = ctx.db.getRepository(ProductVariant);

    const exactProd = await productsRepo.save({
      tenantId: ctx.tenantId,
      code: 'O4-FRAN',
      name: 'Franela Sublimable M',
      baseUnitId: qtyUnit.id,
      type: ProductType.BASE,
      inventoryControl: InventoryControl.EXACT,
      supplyPreference: SupplyPreference.STOCK,
      isActive: true,
    });
    exactVariant = await variantsRepo.save({
      tenantId: ctx.tenantId,
      productId: exactProd.id,
      combinationKey: '',
      isActive: true,
    });

    boxEquivalence = await ctx.db.getRepository(ProductUnitEquivalence).save({
      tenantId: ctx.tenantId,
      productId: exactProd.id,
      baseUnitId: qtyUnit.id,
      unitId: boxUnit.id,
      kind: EquivalenceKind.COMMERCIAL,
      use: UnitUse.PURCHASE,
      factor: '10',
      allowsFractional: false,
      isActive: true,
    });

    const secondProd = await productsRepo.save({
      tenantId: ctx.tenantId,
      code: 'O4-TAZA',
      name: 'Taza Blanca 11oz',
      baseUnitId: qtyUnit.id,
      type: ProductType.BASE,
      inventoryControl: InventoryControl.EXACT,
      supplyPreference: SupplyPreference.ON_DEMAND,
      isActive: true,
    });
    secondExactVariant = await variantsRepo.save({
      tenantId: ctx.tenantId,
      productId: secondProd.id,
      combinationKey: '',
      isActive: true,
    });

    const estimatedProd = await productsRepo.save({
      tenantId: ctx.tenantId,
      code: 'O4-VIN',
      name: 'Vinil Textil Negro',
      baseUnitId: meterUnit.id,
      type: ProductType.RAW_MATERIAL,
      inventoryControl: InventoryControl.ESTIMATED,
      supplyPreference: SupplyPreference.STOCK,
      isActive: true,
    });
    estimatedVariant = await variantsRepo.save({
      tenantId: ctx.tenantId,
      productId: estimatedProd.id,
      combinationKey: '',
      isActive: true,
    });

    const periodicProd = await productsRepo.save({
      tenantId: ctx.tenantId,
      code: 'O4-CINT',
      name: 'Cinta Térmica',
      baseUnitId: meterUnit.id,
      type: ProductType.SUPPLY,
      inventoryControl: InventoryControl.PERIODIC,
      supplyPreference: SupplyPreference.STOCK,
      isActive: true,
    });
    periodicVariant = await variantsRepo.save({
      tenantId: ctx.tenantId,
      productId: periodicProd.id,
      combinationKey: '',
      isActive: true,
    });

    const serviceProd = await productsRepo.save({
      tenantId: ctx.tenantId,
      code: 'O4-SERV',
      name: 'Servicio Estampado DTF',
      baseUnitId: qtyUnit.id,
      type: ProductType.SERVICE,
      inventoryControl: InventoryControl.NONE,
      supplyPreference: SupplyPreference.ON_DEMAND,
      isActive: true,
    });
    serviceVariant = await variantsRepo.save({
      tenantId: ctx.tenantId,
      productId: serviceProd.id,
      combinationKey: '',
      isActive: true,
    });
  });

  afterAll(async () => {
    await ctx?.close();
  });

  it('CREAT-30: valida cero, no controlados, duplicados, borrador->confirmación idempotente, bloqueo de doble apertura y apertura incremental', async () => {
    const server = ctx.app.getHttpServer();

    // Rechaza cantidad 0
    await request(server)
      .post(openingsBase)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({
        warehouseId: wh.id,
        lines: [{ variantId: exactVariant.id, quantity: '0' }],
      })
      .expect(400);

    // Rechaza servicio / no controlado
    await request(server)
      .post(openingsBase)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({
        warehouseId: wh.id,
        lines: [{ variantId: serviceVariant.id, quantity: '5' }],
      })
      .expect(400);

    // Rechaza duplicados en el mismo documento
    await request(server)
      .post(openingsBase)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({
        warehouseId: wh.id,
        lines: [
          { variantId: exactVariant.id, quantity: '5' },
          { variantId: exactVariant.id, quantity: '3' },
        ],
      })
      .expect(400);

    // Crea borrador con equivalencia Caja x10 (2 cj10 = 20 base)
    const draft = bodyOf<InventoryMovementDetailDto>(
      await request(server)
        .post(openingsBase)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          warehouseId: wh.id,
          reference: 'INI-2026',
          confirmNow: false,
          lines: [
            {
              variantId: exactVariant.id,
              quantity: '2',
              unitId: boxUnit.id,
              unitEquivalenceId: boxEquivalence.id,
            },
            { variantId: estimatedVariant.id, quantity: '10.5' },
            { variantId: periodicVariant.id, quantity: '25' },
          ],
        })
        .expect(201),
    );
    expect(draft.status).toBe(InventoryMovementStatus.DRAFT);
    expect(draft.type).toBe(InventoryMovementType.OPENING);
    expect(draft.number).toMatch(/^INI-/);

    // Confirmación idempotente
    const [c1, c2] = await Promise.all([
      request(server)
        .post(`${openingsBase}/${draft.id}/confirm`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .set('Idempotency-Key', 'idem-open-1')
        .send({}),
      request(server)
        .post(`${openingsBase}/${draft.id}/confirm`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .set('Idempotency-Key', 'idem-open-1')
        .send({}),
    ]);
    expect(c1.status).toBe(200);
    expect(c2.status).toBe(200);
    const confirmed = bodyOf<InventoryMovementDetailDto>(c1);
    expect(confirmed.lines[0].baseQuantity).toBe('20');
    expect(confirmed.lines[0].factor).toBe('10');
    expect(confirmed.lines[0].physicalBefore).toBe('0');
    expect(confirmed.lines[0].physicalAfter).toBe('20');

    // Impide doble apertura sobre identidad ya abierta
    await request(server)
      .post(openingsBase)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({
        warehouseId: wh.id,
        confirmNow: true,
        lines: [{ variantId: exactVariant.id, quantity: '5' }],
      })
      .expect(409);

    // Permite apertura incremental sobre una identidad nueva (secondExactVariant)
    const inc = bodyOf<InventoryMovementDetailDto>(
      await request(server)
        .post(openingsBase)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .set('Idempotency-Key', 'idem-open-inc-1')
        .send({
          warehouseId: wh.id,
          confirmNow: true,
          lines: [{ variantId: secondExactVariant.id, quantity: '4' }],
        })
        .expect(201),
    );
    expect(inc.status).toBe(InventoryMovementStatus.CONFIRMED);

    const list = bodyOf<InventoryOpeningPageDto>(
      await request(server)
        .get(openingsBase)
        .set('Authorization', `Bearer ${ctx.member.token}`)
        .expect(200),
    );
    expect(list.stats.confirmed).toBe(2);
    expect(list.stats.openedIdentities).toBe(4);
  });

  it('CREAT-31: ajustes positivos/negativos, validación de versión concurrente, protección de reservas y reversión compensatoria', async () => {
    const server = ctx.app.getHttpServer();

    const bal0 = bodyOf<InventoryBalanceResponseDto>(
      await request(server)
        .get(`${balancesBase}/identity`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .query({ warehouseId: wh.id, variantId: exactVariant.id })
        .expect(200),
    );
    expect(bal0.physicalQuantity).toBe('20');

    // Ajuste positivo (+5 -> 25)
    const adjPos = bodyOf<InventoryMovementDetailDto>(
      await request(server)
        .post(adjustmentsBase)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .set('Idempotency-Key', 'idem-adj-pos')
        .send({
          warehouseId: wh.id,
          variantId: exactVariant.id,
          mode: InventoryAdjustmentMode.DELTA,
          direction: InventoryMovementDirection.IN,
          quantity: '5',
          expectedVersion: bal0.version,
          reason: 'Sobrante encontrado en estante',
          notes: 'Conteo parcial del turno mañana',
        })
        .expect(201),
    );
    expect(adjPos.number).toMatch(/^AJU-/);
    expect(adjPos.lines[0].physicalBefore).toBe('20');
    expect(adjPos.lines[0].physicalAfter).toBe('25');

    // Versión obsoleta -> 409 Conflict
    await request(server)
      .post(adjustmentsBase)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({
        warehouseId: wh.id,
        variantId: exactVariant.id,
        mode: InventoryAdjustmentMode.COUNTED,
        countedQuantity: '22',
        expectedVersion: bal0.version,
        reason: 'Intento con saldo desactualizado',
      })
      .expect(409);

    // Simular reserva interna existente para verificar protección en ajuste negativo
    await ctx.db.transaction((manager) =>
      balancesService.applyDelta(manager, {
        tenantId: ctx.tenantId,
        warehouseId: wh.id,
        locationId: bal0.locationId,
        variantId: exactVariant.id,
        reservedDelta: '20',
      }),
    );

    const balRes = bodyOf<InventoryBalanceResponseDto>(
      await request(server)
        .get(`${balancesBase}/identity`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .query({ warehouseId: wh.id, variantId: exactVariant.id })
        .expect(200),
    );

    // Intentar bajar de 25 a 18 violando reserva de 20 -> 409
    await request(server)
      .post(adjustmentsBase)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({
        warehouseId: wh.id,
        variantId: exactVariant.id,
        mode: InventoryAdjustmentMode.COUNTED,
        countedQuantity: '18',
        expectedVersion: balRes.version,
        reason: 'Intento sobre unidades reservadas',
      })
      .expect(409);

    // Liberar reserva simulada
    await ctx.db.transaction((manager) =>
      balancesService.applyDelta(manager, {
        tenantId: ctx.tenantId,
        warehouseId: wh.id,
        locationId: bal0.locationId,
        variantId: exactVariant.id,
        reservedDelta: '-20',
      }),
    );

    const balFree = bodyOf<InventoryBalanceResponseDto>(
      await request(server)
        .get(`${balancesBase}/identity`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .query({ warehouseId: wh.id, variantId: exactVariant.id })
        .expect(200),
    );

    // Ajuste negativo por saldo contado (25 -> 22, diferencia -3)
    const adjNeg = bodyOf<InventoryMovementDetailDto>(
      await request(server)
        .post(adjustmentsBase)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .set('Idempotency-Key', 'idem-adj-neg')
        .send({
          warehouseId: wh.id,
          variantId: exactVariant.id,
          mode: InventoryAdjustmentMode.COUNTED,
          countedQuantity: '22',
          expectedVersion: balFree.version,
          reason: 'Prendas dañadas en planchado',
        })
        .expect(201),
    );
    expect(adjNeg.lines[0].direction).toBe(InventoryMovementDirection.OUT);
    expect(adjNeg.lines[0].baseQuantity).toBe('3');
    expect(adjNeg.lines[0].physicalBefore).toBe('25');
    expect(adjNeg.lines[0].physicalAfter).toBe('22');

    // Reversión compensatoria del ajuste negativo (22 -> 25)
    const rev = bodyOf<InventoryMovementDetailDto>(
      await request(server)
        .post(`${adjustmentsBase}/${adjNeg.id}/reverse`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .set('Idempotency-Key', 'idem-rev-adj-neg')
        .send({ reason: 'Prendas recuperadas' })
        .expect(201),
    );
    expect(rev.type).toBe(InventoryMovementType.REVERSAL);
    expect(rev.reversalOfId).toBe(adjNeg.id);
    expect(rev.lines[0].physicalAfter).toBe('25');

    // Listado de ajustes y auditoría CRX-010
    const list = bodyOf<InventoryAdjustmentPageDto>(
      await request(server)
        .get(adjustmentsBase)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .expect(200),
    );
    expect(list.stats.total).toBe(2);
    expect(list.stats.positive).toBe(1);
    expect(list.stats.negative).toBe(1);
    expect(list.stats.reversed).toBe(1);

    const auditCount = await ctx.db.getRepository(AuditLog).count({
      where: {
        tenantId: ctx.tenantId,
        action: 'INVENTORY_ADJUSTMENT_CONFIRMED',
      },
    });
    expect(auditCount).toBeGreaterThanOrEqual(2);
  });

  it('CREAT-33: consumos exactos, estimados (decimales), revisión periódica sin doble descuento y bloqueo de no controlados', async () => {
    const server = ctx.app.getHttpServer();

    // Rechaza servicio sin control
    await request(server)
      .post(consumptionsBase)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({
        variantId: serviceVariant.id,
        warehouseId: wh.id,
        quantity: '1',
      })
      .expect(400);

    // Consumo ESTIMATED de vinil textil (10.5 - 1.25 = 9.25 m)
    const est = bodyOf<InventoryMovementDetailDto>(
      await request(server)
        .post(consumptionsBase)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .set('Idempotency-Key', 'idem-cons-est')
        .send({
          variantId: estimatedVariant.id,
          warehouseId: wh.id,
          quantity: '1.25',
          origin: 'Taller de estampado',
          reason: 'Consumo aproximado campaña concierto',
        })
        .expect(201),
    );
    expect(est.type).toBe(InventoryMovementType.CONSUMPTION);
    expect(est.precision).toBe(InventoryMovementPrecision.ESTIMATED);
    expect(est.consumptionOrigin).toBe('Taller de estampado');
    expect(est.lines[0].physicalAfter).toBe('9.25');

    // Consumo manual aproximado previo sobre cinta térmica (25 - 2 = 23) + revisión periódica observada en 18 (ajusta SOLO -5, no -7)
    await request(server)
      .post(consumptionsBase)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .set('Idempotency-Key', 'idem-cons-per-est')
      .send({
        variantId: periodicVariant.id,
        warehouseId: wh.id,
        quantity: '2',
        origin: 'Estimación rápida',
      })
      .expect(201);

    const perBal = bodyOf<InventoryBalanceResponseDto>(
      await request(server)
        .get(`${balancesBase}/identity`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .query({ warehouseId: wh.id, variantId: periodicVariant.id })
        .expect(200),
    );
    expect(perBal.physicalQuantity).toBe('23');

    const perReview = bodyOf<InventoryMovementDetailDto>(
      await request(server)
        .post(consumptionsBase)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .set('Idempotency-Key', 'idem-cons-per-rev')
        .send({
          variantId: periodicVariant.id,
          warehouseId: wh.id,
          observedQuantity: '18',
          expectedVersion: perBal.version,
          origin: 'Revisión semanal taller',
        })
        .expect(201),
    );
    expect(perReview.type).toBe(InventoryMovementType.ADJUSTMENT);
    expect(perReview.adjustmentMode).toBe(
      InventoryAdjustmentMode.PERIODIC_REVIEW,
    );
    expect(perReview.precision).toBe(InventoryMovementPrecision.REAL);
    expect(perReview.lines[0].baseQuantity).toBe('5');
    expect(perReview.lines[0].physicalBefore).toBe('23');
    expect(perReview.lines[0].physicalAfter).toBe('18');

    const catalog = bodyOf<InventoryConsumptionPageDto>(
      await request(server)
        .get(consumptionsBase)
        .set('Authorization', `Bearer ${ctx.member.token}`)
        .expect(200),
    );
    expect(catalog.stats.exact).toBeGreaterThanOrEqual(2);
    expect(catalog.stats.estimated).toBeGreaterThanOrEqual(1);
    expect(catalog.stats.periodic).toBeGreaterThanOrEqual(1);
    expect(catalog.stats.none).toBeGreaterThanOrEqual(1);

    const history = bodyOf<InventoryConsumptionHistoryPageDto>(
      await request(server)
        .get(`${consumptionsBase}/history`)
        .set('Authorization', `Bearer ${ctx.member.token}`)
        .expect(200),
    );
    expect(history.total).toBeGreaterThanOrEqual(3);
  });

  it('CREAT-36 y CREAT-37: Kardex con saldo continuo entre páginas, reversiones visibles, Existencias con No aplica, permisos y aislamiento', async () => {
    const server = ctx.app.getHttpServer();

    // Kardex de exactVariant tiene 4 movimientos confirmados:
    // 1) +20 (INI) -> 20
    // 2) +5 (AJU) -> 25
    // 3) -3 (AJU) -> 22
    // 4) +3 (REV) -> 25
    // Consultamos con pageSize=5 para validar serie completa y con filtros de rango sin movimientos
    const kAll = bodyOf<InventoryKardexPageDto>(
      await request(server)
        .get(kardexBase)
        .set('Authorization', `Bearer ${ctx.member.token}`)
        .query({ variantId: exactVariant.id, warehouseId: wh.id, pageSize: 5 })
        .expect(200),
    );
    expect(kAll.total).toBe(4);
    expect(kAll.summary.openingBalance).toBe('0');
    expect(kAll.summary.closingBalance).toBe('25');
    expect(kAll.items.map((i) => i.runningBalance)).toEqual([
      '20',
      '25',
      '22',
      '25',
    ]);
    expect(kAll.items[3].reversalOfNumber).toBeTruthy();
    expect(kAll.items[2].reversedByNumber).toBe(kAll.items[3].number);

    // Agregar 2 consumos rápidos para tener 6 registros y validar paginación sin reinicio de saldo (pageSize=5 -> página 2)
    await request(server)
      .post(consumptionsBase)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .set('Idempotency-Key', 'idem-kardex-c1')
      .send({ variantId: exactVariant.id, warehouseId: wh.id, quantity: '2' })
      .expect(201);
    await request(server)
      .post(consumptionsBase)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .set('Idempotency-Key', 'idem-kardex-c2')
      .send({ variantId: exactVariant.id, warehouseId: wh.id, quantity: '3' })
      .expect(201);

    const kPage2 = bodyOf<InventoryKardexPageDto>(
      await request(server)
        .get(kardexBase)
        .set('Authorization', `Bearer ${ctx.member.token}`)
        .query({
          variantId: exactVariant.id,
          warehouseId: wh.id,
          page: 2,
          pageSize: 5,
        })
        .expect(200),
    );
    expect(kPage2.total).toBe(6);
    expect(kPage2.items).toHaveLength(1);
    // 25 - 2 = 23 (row 5), 23 - 3 = 20 (row 6 en página 2, NO reiniciado a -3!)
    expect(kPage2.items[0].runningBalance).toBe('20');

    // Rango de fechas futuro sin movimientos conserva openingBalance = 20
    const kFuture = bodyOf<InventoryKardexPageDto>(
      await request(server)
        .get(kardexBase)
        .set('Authorization', `Bearer ${ctx.member.token}`)
        .query({
          variantId: exactVariant.id,
          warehouseId: wh.id,
          dateFrom: '2030-01-01',
          dateTo: '2030-01-31',
        })
        .expect(200),
    );
    expect(kFuture.items).toHaveLength(0);
    expect(kFuture.summary.openingBalance).toBe('20');
    expect(kFuture.summary.closingBalance).toBe('20');

    // Kardex rechaza servicio sin control (400) y bloquea acceso cruzado entre tenants (404)
    await request(server)
      .get(kardexBase)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .query({ variantId: serviceVariant.id })
      .expect(400);

    await request(server)
      .get(kardexBase)
      .set('Authorization', `Bearer ${ctx.foreign.token}`)
      .query({ variantId: exactVariant.id })
      .expect(404);

    // CREAT-37: Consulta general de existencias
    const stock = bodyOf<InventoryStockPageDto>(
      await request(server)
        .get(stockBase)
        .set('Authorization', `Bearer ${ctx.member.token}`)
        .query({ pageSize: 20 })
        .expect(200),
    );
    const exactRow = stock.items.find((i) => i.variantId === exactVariant.id);
    const estRow = stock.items.find((i) => i.variantId === estimatedVariant.id);
    const perRow = stock.items.find((i) => i.variantId === periodicVariant.id);
    const srvRow = stock.items.find((i) => i.variantId === serviceVariant.id);

    expect(exactRow?.physicalQuantity).toBe('20');
    expect(exactRow?.stockStatus).toBe(InventoryStockStatus.IN_STOCK);
    expect(estRow?.physicalQuantity).toBe('9.25');
    expect(perRow?.physicalQuantity).toBe('18');
    expect(srvRow?.physicalQuantity).toBeNull();
    expect(srvRow?.stockStatus).toBe(InventoryStockStatus.NOT_APPLICABLE);
    expect(stock.stats.variantsWithStock).toBe(4);
    expect(stock.stats.nonControlledVariants).toBe(1);

    // Permisos: VIEWER puede consultar (OPERATIONS_VIEW), pero no mutar (OPERATIONS_MANAGE -> 403)
    await request(server)
      .get(stockBase)
      .set('Authorization', `Bearer ${ctx.viewer.token}`)
      .expect(200);

    await request(server)
      .post(adjustmentsBase)
      .set('Authorization', `Bearer ${ctx.viewer.token}`)
      .send({
        warehouseId: wh.id,
        variantId: exactVariant.id,
        mode: InventoryAdjustmentMode.DELTA,
        direction: InventoryMovementDirection.IN,
        quantity: '1',
        reason: 'Sin permiso',
      })
      .expect(403);

    await request(server)
      .post(consumptionsBase)
      .set('Authorization', `Bearer ${ctx.viewer.token}`)
      .send({
        warehouseId: wh.id,
        variantId: exactVariant.id,
        quantity: '1',
      })
      .expect(403);

    // Aislamiento entre empresas en stock
    const otherStock = bodyOf<InventoryStockPageDto>(
      await request(server)
        .get(stockBase)
        .set('Authorization', `Bearer ${ctx.foreign.token}`)
        .expect(200),
    );
    expect(otherStock.items.some((i) => i.variantId === exactVariant.id)).toBe(
      false,
    );
  });
});
