import request from 'supertest';
import { AuditLog } from '../src/modules/tenants/audit-log.entity';
import { Branch } from '../src/modules/tenants/branch.entity';
import {
  WarehouseLocationPageDto,
  WarehouseLocationResponseDto,
} from '../src/modules/inventory/warehouse-location.dto';
import { WarehouseResponseDto } from '../src/modules/inventory/warehouse.dto';
import { WarehouseType } from '../src/modules/inventory/warehouse.entity';
import { bodyOf, openCatalogTestContext } from './support/catalog-test-context';

describe('Ubicaciones internas (CREAT-27 · PostgreSQL y API)', () => {
  let ctx: Awaited<ReturnType<typeof openCatalogTestContext>>;
  let branch: Branch;
  let foreignBranch: Branch;
  let warehouseA: WarehouseResponseDto;
  let warehouseB: WarehouseResponseDto;
  let foreignWarehouse: WarehouseResponseDto;

  const warehousesBase = '/api/tenants/active/warehouses';
  const locationsBase = '/api/tenants/active/warehouse-locations';

  beforeAll(async () => {
    ctx = await openCatalogTestContext('warehouse-locations');
    const branches = ctx.db.getRepository(Branch);
    branch = await branches.save({
      tenantId: ctx.tenantId,
      name: 'Sucursal Principal',
      isActive: true,
    });
    foreignBranch = await branches.save({
      tenantId: ctx.foreignTenantId,
      name: 'Sucursal Ajena',
      isActive: true,
    });

    const server = ctx.app.getHttpServer();
    warehouseA = bodyOf<WarehouseResponseDto>(
      await request(server)
        .post(warehousesBase)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          branchId: branch.id,
          code: 'ALM-A',
          name: 'Almacén A',
          type: WarehouseType.PHYSICAL,
        })
        .expect(201),
    );
    warehouseB = bodyOf<WarehouseResponseDto>(
      await request(server)
        .post(warehousesBase)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          branchId: branch.id,
          code: 'ALM-B',
          name: 'Almacén B',
          type: WarehouseType.PHYSICAL,
        })
        .expect(201),
    );
    foreignWarehouse = bodyOf<WarehouseResponseDto>(
      await request(server)
        .post(warehousesBase)
        .set('Authorization', `Bearer ${ctx.foreign.token}`)
        .send({
          branchId: foreignBranch.id,
          code: 'ALM-EXT',
          name: 'Almacén Externo',
          type: WarehouseType.PHYSICAL,
        })
        .expect(201),
    );
  });

  afterAll(async () => {
    await ctx?.close();
  });

  it('crea automáticamente la ubicación GENERAL para almacenes sin estantes e impide desactivarla', async () => {
    const server = ctx.app.getHttpServer();
    expect(warehouseA.defaultLocationId).toBeTruthy();
    expect(warehouseA.defaultLocationCode).toBe('GENERAL');

    const page = bodyOf<WarehouseLocationPageDto>(
      await request(server)
        .get(locationsBase)
        .query({ warehouseId: warehouseA.id })
        .set('Authorization', `Bearer ${ctx.member.token}`)
        .expect(200),
    );

    expect(page.total).toBe(1);
    expect(page.items[0]).toMatchObject({
      id: warehouseA.defaultLocationId,
      warehouseId: warehouseA.id,
      code: 'GENERAL',
      isDefault: true,
      isActive: true,
      parentId: null,
    });

    // No se permite desactivar la ubicación predeterminada
    await request(server)
      .patch(`${locationsBase}/${warehouseA.defaultLocationId}/status`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({ isActive: false })
      .expect(409);

    // No se permite cambiar código ni asignar padre a GENERAL
    await request(server)
      .patch(`${locationsBase}/${warehouseA.defaultLocationId}`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({ code: 'OTRO' })
      .expect(400);
  });

  it('soporta jerarquías simples, evita ciclos, padres de otro almacén y duplicados', async () => {
    const server = ctx.app.getHttpServer();

    const zona = bodyOf<WarehouseLocationResponseDto>(
      await request(server)
        .post(locationsBase)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          warehouseId: warehouseA.id,
          code: '  zona-a ',
          name: 'Zona A',
        })
        .expect(201),
    );
    expect(zona.code).toBe('ZONA-A');

    const estante = bodyOf<WarehouseLocationResponseDto>(
      await request(server)
        .post(locationsBase)
        .set('Authorization', `Bearer ${ctx.admin.token}`)
        .send({
          warehouseId: warehouseA.id,
          parentId: zona.id,
          code: 'EST-1',
          name: 'Estante 1',
        })
        .expect(201),
    );
    expect(estante.parentId).toBe(zona.id);
    expect(estante.parentCode).toBe('ZONA-A');

    const nivel = bodyOf<WarehouseLocationResponseDto>(
      await request(server)
        .post(locationsBase)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          warehouseId: warehouseA.id,
          parentId: estante.id,
          code: 'NIV-1',
          name: 'Nivel 1',
        })
        .expect(201),
    );

    // Código duplicado en el mismo almacén -> 409
    await request(server)
      .post(locationsBase)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({
        warehouseId: warehouseA.id,
        code: 'est-1',
        name: 'Duplicado',
      })
      .expect(409);

    // Mismo código en OTRO almacén -> permitido (201)
    await request(server)
      .post(locationsBase)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({
        warehouseId: warehouseB.id,
        code: 'EST-1',
        name: 'Estante 1 en B',
      })
      .expect(201);

    // Padre de otro almacén -> 400
    await request(server)
      .post(locationsBase)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({
        warehouseId: warehouseB.id,
        parentId: zona.id,
        code: 'CRUZ',
        name: 'Padre cruzado',
      })
      .expect(400);

    // Ciclo directo (self-parent) -> 400
    await request(server)
      .patch(`${locationsBase}/${zona.id}`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({ parentId: zona.id })
      .expect(400);

    // Ciclo indirecto (zona -> estante -> nivel -> zona) -> 400
    await request(server)
      .patch(`${locationsBase}/${zona.id}`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({ parentId: nivel.id })
      .expect(400);

    // No permitir desactivar padre con hijos activos -> 409
    await request(server)
      .patch(`${locationsBase}/${zona.id}/status`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({ isActive: false })
      .expect(409);

    // Desactivar hoja -> 200 y auditoría
    await request(server)
      .patch(`${locationsBase}/${nivel.id}/status`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({ isActive: false })
      .expect(200);

    const logs = await ctx.db.getRepository(AuditLog).find({
      where: { tenantId: ctx.tenantId, entityId: nivel.id },
      order: { createdAt: 'ASC' },
    });
    expect(logs.map((l) => l.action)).toEqual([
      'WAREHOUSE_LOCATION_CREATED',
      'WAREHOUSE_LOCATION_DEACTIVATED',
    ]);
  });

  it('aplica permisos y aislamiento multi-tenant', async () => {
    const server = ctx.app.getHttpServer();

    // MEMBER no puede crear
    await request(server)
      .post(locationsBase)
      .set('Authorization', `Bearer ${ctx.member.token}`)
      .send({
        warehouseId: warehouseA.id,
        code: 'MEM-1',
        name: 'No permitido',
      })
      .expect(403);

    // VIEWER no tiene CATALOGS_VIEW
    await request(server)
      .get(locationsBase)
      .set('Authorization', `Bearer ${ctx.viewer.token}`)
      .expect(403);

    // No puede crear ubicación en almacén de otro tenant
    await request(server)
      .post(locationsBase)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({
        warehouseId: foreignWarehouse.id,
        code: 'EXT-1',
        name: 'Ajeno',
      })
      .expect(400);

    // Tenant externo no puede leer ubicación de ctx.tenantId
    await request(server)
      .get(`${locationsBase}/${warehouseA.defaultLocationId}`)
      .set('Authorization', `Bearer ${ctx.foreign.token}`)
      .expect(404);
  });
});
