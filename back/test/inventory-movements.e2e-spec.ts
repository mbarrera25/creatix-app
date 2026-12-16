import request from 'supertest';
import {
  UnitDimension,
  UnitOfMeasure,
  UnitOrigin,
} from '../src/modules/catalogs/unit-of-measure.entity';
import { InventoryBalanceResponseDto } from '../src/modules/inventory/inventory-balance.dto';
import { InventoryBalancesService } from '../src/modules/inventory/inventory-balances.service';
import {
  InventoryMovementDetailDto,
  InventoryMovementPageDto,
} from '../src/modules/inventory/inventory-movement.dto';
import {
  InventoryMovementDirection,
  InventoryMovementSource,
  InventoryMovementStatus,
  InventoryMovementType,
} from '../src/modules/inventory/inventory-movement.entity';
import { InventoryMovementsService } from '../src/modules/inventory/inventory-movements.service';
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
import { Tenant } from '../src/modules/tenants/tenant.entity';
import { bodyOf, openCatalogTestContext } from './support/catalog-test-context';

describe('Motor de movimientos de inventario (CREAT-29 · PostgreSQL y API)', () => {
  let ctx: Awaited<ReturnType<typeof openCatalogTestContext>>;
  let balancesService: InventoryBalancesService;
  let movementsService: InventoryMovementsService;
  let branch: Branch;
  let wh: WarehouseResponseDto;
  let transitWh: WarehouseResponseDto;
  let variantA: ProductVariant;
  let variantB: ProductVariant;
  let boxUnit: UnitOfMeasure;
  let boxEquivalence: ProductUnitEquivalence;

  const warehousesBase = '/api/tenants/active/warehouses';
  const balancesBase = '/api/tenants/active/inventory/balances';
  const movementsBase = '/api/tenants/active/inventory/movements';

  beforeAll(async () => {
    ctx = await openCatalogTestContext('inventory-movements');
    balancesService = ctx.app.get(InventoryBalancesService);
    movementsService = ctx.app.get(InventoryMovementsService);

    branch = await ctx.db.getRepository(Branch).save({
      tenantId: ctx.tenantId,
      name: 'Sede Motor',
      isActive: true,
    });

    const server = ctx.app.getHttpServer();
    wh = bodyOf<WarehouseResponseDto>(
      await request(server)
        .post(warehousesBase)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          branchId: branch.id,
          code: 'ALM-M1',
          name: 'Almacén Motor',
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
          code: 'ALM-MTR',
          name: 'Tránsito Motor',
          type: WarehouseType.VIRTUAL,
          isTransit: true,
        })
        .expect(201),
    );

    const baseUnit = await ctx.db.getRepository(UnitOfMeasure).findOneByOrFail({
      isBaseUnit: true,
      dimension: UnitDimension.QUANTITY,
      isActive: true,
    });

    boxUnit = await ctx.db.getRepository(UnitOfMeasure).save({
      tenantId: ctx.tenantId,
      name: 'Caja x12',
      code: 'CAJ12',
      symbol: 'cj',
      dimension: UnitDimension.QUANTITY,
      origin: UnitOrigin.COMPANY,
      conversionFactor: '12',
      isBaseUnit: false,
      isActive: true,
    });

    const productsRepo = ctx.db.getRepository(Product);
    const variantsRepo = ctx.db.getRepository(ProductVariant);

    const prodA = await productsRepo.save({
      tenantId: ctx.tenantId,
      code: 'MOV-A',
      name: 'Franela Blanca M',
      baseUnitId: baseUnit.id,
      type: ProductType.BASE,
      inventoryControl: InventoryControl.EXACT,
      supplyPreference: SupplyPreference.STOCK,
    });
    variantA = await variantsRepo.save({
      tenantId: ctx.tenantId,
      productId: prodA.id,
      combinationKey: '',
      isActive: true,
    });

    boxEquivalence = await ctx.db.getRepository(ProductUnitEquivalence).save({
      tenantId: ctx.tenantId,
      productId: prodA.id,
      baseUnitId: baseUnit.id,
      unitId: boxUnit.id,
      use: UnitUse.PURCHASE,
      kind: EquivalenceKind.COMMERCIAL,
      factor: '12',
      allowsFractional: false,
      isActive: true,
    });

    const prodB = await productsRepo.save({
      tenantId: ctx.tenantId,
      code: 'MOV-B',
      name: 'Gorra Negra',
      baseUnitId: baseUnit.id,
      type: ProductType.BASE,
      inventoryControl: InventoryControl.EXACT,
      supplyPreference: SupplyPreference.STOCK,
    });
    variantB = await variantsRepo.save({
      tenantId: ctx.tenantId,
      productId: prodB.id,
      combinationKey: '',
      isActive: true,
    });
  });

  afterAll(async () => {
    await ctx?.close();
  });

  const getBalance = async (variantId: string) =>
    bodyOf<InventoryBalanceResponseDto>(
      await request(ctx.app.getHttpServer())
        .get(`${balancesBase}/identity`)
        .query({ warehouseId: wh.id, variantId })
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .expect(200),
    );

  it('mantiene borradores sin impacto, respeta factores históricos e idempotencia ante doble envío', async () => {
    const server = ctx.app.getHttpServer();

    // Rechaza cantidad fraccionaria cuando la equivalencia tiene allowsFractional = false
    await request(server)
      .post(movementsBase)
      .set('Authorization', `Bearer ${ctx.member.token}`)
      .send({
        type: InventoryMovementType.ENTRY,
        warehouseId: wh.id,
        reason: 'Fracción no permitida',
        lines: [
          {
            variantId: variantA.id,
            quantity: '1.5',
            unitEquivalenceId: boxEquivalence.id,
          },
        ],
      })
      .expect(400);

    // Crear borrador válido con unidad alternativa (2 cajas x 12 = 24 base)
    const draft = bodyOf<InventoryMovementDetailDto>(
      await request(server)
        .post(movementsBase)
        .set('Authorization', `Bearer ${ctx.member.token}`)
        .send({
          type: InventoryMovementType.ENTRY,
          warehouseId: wh.id,
          reference: 'FAC-100',
          reason: 'Ingreso inicial en cajas',
          lines: [
            {
              variantId: variantA.id,
              quantity: '2',
              unitEquivalenceId: boxEquivalence.id,
            },
          ],
        })
        .expect(201),
    );
    expect(draft.status).toBe(InventoryMovementStatus.DRAFT);
    expect(draft.lines[0]).toMatchObject({
      quantity: '2',
      factor: '12',
      baseQuantity: '24',
      physicalAfter: null,
    });

    // Borrador NO impacta saldo
    expect((await getBalance(variantA.id)).physicalQuantity).toBe('0');

    // Doble envío concurrente de confirmación con la misma Idempotency-Key
    const idemKey = 'confirm-entry-a-1';
    const [res1, res2] = await Promise.all([
      request(server)
        .post(`${movementsBase}/${draft.id}/confirm`)
        .set('Authorization', `Bearer ${ctx.member.token}`)
        .set('Idempotency-Key', idemKey)
        .send({ idempotencyKey: idemKey }),
      request(server)
        .post(`${movementsBase}/${draft.id}/confirm`)
        .set('Authorization', `Bearer ${ctx.member.token}`)
        .set('Idempotency-Key', idemKey)
        .send({ idempotencyKey: idemKey }),
    ]);

    expect(res1.status).toBe(200);
    expect(res2.status).toBe(200);
    const confirmed = bodyOf<InventoryMovementDetailDto>(res1);
    expect(confirmed.status).toBe(InventoryMovementStatus.CONFIRMED);
    expect(confirmed.lines[0].physicalAfter).toBe('24');

    // El saldo se aplicó UNA sola vez (24, no 48)
    expect((await getBalance(variantA.id)).physicalQuantity).toBe('24');

    // Confirmado es inmutable en API y en PostgreSQL (trigger)
    await request(server)
      .patch(`${movementsBase}/${draft.id}`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({ reason: 'Intento editar' })
      .expect(409);

    await request(server)
      .delete(`${movementsBase}/${draft.id}`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .expect(409);

    await expect(
      ctx.db.query('UPDATE inventory_movements SET reason = $1 WHERE id = $2', [
        'Bypass',
        draft.id,
      ]),
    ).rejects.toThrow(/inmutables/);
  });

  it('hace rollback atómico de todas las líneas ante falta de saldo y protege reservas ajenas', async () => {
    const server = ctx.app.getHttpServer();

    // Ingresar 5 unidades de variantB (variantA tiene 24)
    const entryB = bodyOf<InventoryMovementDetailDto>(
      await request(server)
        .post(movementsBase)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          type: InventoryMovementType.ENTRY,
          warehouseId: wh.id,
          reason: 'Stock inicial B',
          lines: [{ variantId: variantB.id, quantity: '5' }],
        })
        .expect(201),
    );
    await request(server)
      .post(`${movementsBase}/${entryB.id}/confirm`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({})
      .expect(200);

    // Salida multilínea: línea 1 válida (4 de A), línea 2 falla (9 de B > 5)
    const badExit = bodyOf<InventoryMovementDetailDto>(
      await request(server)
        .post(movementsBase)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          type: InventoryMovementType.EXIT,
          warehouseId: wh.id,
          reason: 'Salida que debe fallar entera',
          lines: [
            { variantId: variantA.id, quantity: '4' },
            { variantId: variantB.id, quantity: '9' },
          ],
        })
        .expect(201),
    );

    await request(server)
      .post(`${movementsBase}/${badExit.id}/confirm`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({})
      .expect(409);

    // Rollback total: variantA sigue en 24 y variantB sigue en 5; movimiento sigue DRAFT
    expect((await getBalance(variantA.id)).physicalQuantity).toBe('24');
    expect((await getBalance(variantB.id)).physicalQuantity).toBe('5');
    await request(server)
      .delete(`${movementsBase}/${badExit.id}`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .expect(200);

    // Reservar 20 unidades de variantA (quedan 4 disponibles de 24 físicas)
    await ctx.db.transaction((manager) =>
      balancesService.applyDelta(manager, {
        tenantId: ctx.tenantId,
        warehouseId: wh.id,
        locationId: wh.defaultLocationId!,
        variantId: variantA.id,
        reservedDelta: '20',
      }),
    );

    // Salida de 5 de variantA debe fallar (409) por tocar unidades reservadas ajenas
    const blockedExit = bodyOf<InventoryMovementDetailDto>(
      await request(server)
        .post(movementsBase)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          type: InventoryMovementType.EXIT,
          warehouseId: wh.id,
          reason: 'Excede disponible por reserva',
          lines: [{ variantId: variantA.id, quantity: '5' }],
        })
        .expect(201),
    );
    await request(server)
      .post(`${movementsBase}/${blockedExit.id}/confirm`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({})
      .expect(409);
  });

  it('resuelve dos salidas concurrentes sin permitir saldo negativo', async () => {
    const server = ctx.app.getHttpServer();
    // variantB tiene físico = 5, reservado = 0, disponible = 5
    const exit1 = bodyOf<InventoryMovementDetailDto>(
      await request(server)
        .post(movementsBase)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          type: InventoryMovementType.EXIT,
          warehouseId: wh.id,
          reason: 'Salida concurrente 1',
          lines: [{ variantId: variantB.id, quantity: '4' }],
        })
        .expect(201),
    );
    const exit2 = bodyOf<InventoryMovementDetailDto>(
      await request(server)
        .post(movementsBase)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          type: InventoryMovementType.EXIT,
          warehouseId: wh.id,
          reason: 'Salida concurrente 2',
          lines: [{ variantId: variantB.id, quantity: '4' }],
        })
        .expect(201),
    );

    const [r1, r2] = await Promise.all([
      request(server)
        .post(`${movementsBase}/${exit1.id}/confirm`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({ idempotencyKey: 'conc-exit-1' }),
      request(server)
        .post(`${movementsBase}/${exit2.id}/confirm`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({ idempotencyKey: 'conc-exit-2' }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([200, 409]);
    expect((await getBalance(variantB.id)).physicalQuantity).toBe('1');
  });

  it('ejecuta reversión compensatoria vinculada, bloquea doble reversión, valida restricciones y respeta permisos/aislamiento', async () => {
    const server = ctx.app.getHttpServer();

    // Crear y confirmar entrada de 6 de variantB (queda en 1 + 6 = 7)
    const entry = bodyOf<InventoryMovementDetailDto>(
      await request(server)
        .post(movementsBase)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          type: InventoryMovementType.ENTRY,
          warehouseId: wh.id,
          reason: 'Entrada a revertir',
          lines: [{ variantId: variantB.id, quantity: '6' }],
        })
        .expect(201),
    );
    await request(server)
      .post(`${movementsBase}/${entry.id}/confirm`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({})
      .expect(200);
    expect((await getBalance(variantB.id)).physicalQuantity).toBe('7');

    // Revertir con Idempotency-Key -> vuelve a 1
    const revKey = 'rev-entry-b-1';
    const reversal = bodyOf<InventoryMovementDetailDto>(
      await request(server)
        .post(`${movementsBase}/${entry.id}/reverse`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .set('Idempotency-Key', revKey)
        .send({ reason: 'Error de captura', idempotencyKey: revKey })
        .expect(201),
    );
    expect(reversal).toMatchObject({
      type: InventoryMovementType.REVERSAL,
      status: InventoryMovementStatus.CONFIRMED,
      reversalOfId: entry.id,
      reversalOfNumber: entry.number,
    });
    expect(reversal.lines[0].direction).toBe(InventoryMovementDirection.OUT);
    expect((await getBalance(variantB.id)).physicalQuantity).toBe('1');

    // Misma clave idempotente -> devuelve misma reversión sin restar de nuevo
    const reversalRetry = bodyOf<InventoryMovementDetailDto>(
      await request(server)
        .post(`${movementsBase}/${entry.id}/reverse`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .set('Idempotency-Key', revKey)
        .send({ reason: 'Error de captura', idempotencyKey: revKey })
        .expect(201),
    );
    expect(reversalRetry.id).toBe(reversal.id);
    expect((await getBalance(variantB.id)).physicalQuantity).toBe('1');

    // Doble reversión con distinta clave -> 409
    await request(server)
      .post(`${movementsBase}/${entry.id}/reverse`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({ reason: 'Segundo intento', idempotencyKey: 'rev-entry-b-2' })
      .expect(409);

    // Contrato interno postSystemMovement (tránsito + idempotencia)
    const tenant = await ctx.db
      .getRepository(Tenant)
      .findOneByOrFail({ id: ctx.tenantId });
    const sysMove = await ctx.db.transaction((manager) =>
      movementsService.postSystemMovement(manager, {
        tenant,
        userId: ctx.owner.id,
        type: InventoryMovementType.TRANSFER_OUT,
        sourceType: InventoryMovementSource.TRANSFER,
        warehouseId: wh.id,
        reason: 'Despacho a tránsito (contrato motor)',
        idempotencyKey: 'sys-transfer-1',
        allowVirtualWarehouse: true,
        lines: [
          {
            variantId: variantB.id,
            direction: InventoryMovementDirection.OUT,
            quantity: '1',
            transitDelta: '1',
          },
        ],
      }),
    );
    expect(sysMove.status).toBe(InventoryMovementStatus.CONFIRMED);
    const balAfterSys = await getBalance(variantB.id);
    expect(balAfterSys.physicalQuantity).toBe('0');
    expect(balAfterSys.transitQuantity).toBe('1');

    // Permisos: VIEWER puede listar pero no crear; tenant externo recibe 404
    const listPage = bodyOf<InventoryMovementPageDto>(
      await request(server)
        .get(movementsBase)
        .set('Authorization', `Bearer ${ctx.viewer.token}`)
        .expect(200),
    );
    expect(listPage.total).toBeGreaterThanOrEqual(3);

    await request(server)
      .post(movementsBase)
      .set('Authorization', `Bearer ${ctx.viewer.token}`)
      .send({
        type: InventoryMovementType.ENTRY,
        warehouseId: wh.id,
        reason: 'Sin permiso',
        lines: [{ variantId: variantB.id, quantity: '1' }],
      })
      .expect(403);

    await request(server)
      .get(`${movementsBase}/${entry.id}`)
      .set('Authorization', `Bearer ${ctx.foreign.token}`)
      .expect(404);

    // Almacén virtual de tránsito rechazado en movimiento manual
    await request(server)
      .post(movementsBase)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({
        type: InventoryMovementType.ENTRY,
        warehouseId: transitWh.id,
        reason: 'Intento en almacén tránsito',
        lines: [{ variantId: variantB.id, quantity: '1' }],
      })
      .expect(400);

    // Auditoría CRX-010 registrada
    const logs = await ctx.db.getRepository(AuditLog).find({
      where: { tenantId: ctx.tenantId, entityId: entry.id },
      order: { createdAt: 'ASC' },
    });
    expect(logs.map((l) => l.action)).toContain('INVENTORY_MOVEMENT_REVERSED');
  });
});
