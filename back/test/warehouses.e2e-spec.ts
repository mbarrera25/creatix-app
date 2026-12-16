import request from 'supertest';
import { AuditLog } from '../src/modules/tenants/audit-log.entity';
import { Branch } from '../src/modules/tenants/branch.entity';
import {
  WAREHOUSE_DEACTIVATION_CHECKS,
  WarehouseDeactivationCheck,
} from '../src/modules/inventory/warehouse-deactivation-restrictions';
import {
  WarehousePageDto,
  WarehouseResponseDto,
} from '../src/modules/inventory/warehouse.dto';
import { WarehouseType } from '../src/modules/inventory/warehouse.entity';
import { bodyOf, openCatalogTestContext } from './support/catalog-test-context';

describe('Almacenes por sucursal (PostgreSQL y API)', () => {
  let ctx: Awaited<ReturnType<typeof openCatalogTestContext>>;
  let branchA: Branch;
  let branchB: Branch;
  let inactiveBranch: Branch;
  let foreignBranch: Branch;

  const base = '/api/tenants/active/warehouses';

  beforeAll(async () => {
    ctx = await openCatalogTestContext('warehouses');
    const branches = ctx.db.getRepository(Branch);
    branchA = await branches.save({
      tenantId: ctx.tenantId,
      name: 'Sucursal Valencia',
      isActive: true,
    });
    branchB = await branches.save({
      tenantId: ctx.tenantId,
      name: 'Sucursal Caracas',
      isActive: true,
    });
    inactiveBranch = await branches.save({
      tenantId: ctx.tenantId,
      name: 'Sucursal Cerrada',
      isActive: false,
    });
    foreignBranch = await branches.save({
      tenantId: ctx.foreignTenantId,
      name: 'Sucursal Externa',
      isActive: true,
    });
  });

  afterAll(async () => {
    await ctx?.close();
  });

  it('crea un único almacén físico normalizado con ubicación lógica por defecto', async () => {
    const server = ctx.app.getHttpServer();
    const created = bodyOf<WarehouseResponseDto>(
      await request(server)
        .post(base)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          branchId: branchA.id,
          code: '  alm-01  ',
          name: '  Almacén   principal ',
          description: '  Bodega central  ',
          type: WarehouseType.PHYSICAL,
          isDefault: true,
        })
        .expect(201),
    );

    expect(created).toMatchObject({
      tenantId: ctx.tenantId,
      branchId: branchA.id,
      branchName: 'Sucursal Valencia',
      code: 'ALM-01',
      name: 'Almacén principal',
      description: 'Bodega central',
      type: WarehouseType.PHYSICAL,
      isTransit: false,
      countsTowardAvailable: true,
      isDefault: true,
      isActive: true,
      defaultLocationCode: 'GENERAL',
    });

    await request(server)
      .get(`${base}/${created.id}`)
      .set('Authorization', `Bearer ${ctx.member.token}`)
      .expect(200, created);
  });

  it('rechaza códigos duplicados por tenant, sucursales ajenas/inactivas y banderas inválidas', async () => {
    const server = ctx.app.getHttpServer();

    // Código duplicado (case-insensitive)
    await request(server)
      .post(base)
      .set('Authorization', `Bearer ${ctx.admin.token}`)
      .send({
        branchId: branchB.id,
        code: 'alm-01',
        name: 'Otro almacén',
        type: WarehouseType.PHYSICAL,
      })
      .expect(409);

    // Sucursal de otro tenant
    await request(server)
      .post(base)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({
        branchId: foreignBranch.id,
        code: 'ALM-EXT',
        name: 'Almacén externo',
      })
      .expect(400);

    // Sucursal inactiva
    await request(server)
      .post(base)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({
        branchId: inactiveBranch.id,
        code: 'ALM-INA',
        name: 'Almacén inactivo',
      })
      .expect(400);

    // Físico con isTransit = true
    await request(server)
      .post(base)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({
        branchId: branchA.id,
        code: 'ALM-INV',
        name: 'Físico tránsito',
        type: WarehouseType.PHYSICAL,
        isTransit: true,
      })
      .expect(400);

    // Tránsito como predeterminado
    await request(server)
      .post(base)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({
        branchId: branchA.id,
        code: 'ALM-TR1',
        name: 'Tránsito',
        type: WarehouseType.VIRTUAL,
        isTransit: true,
        isDefault: true,
      })
      .expect(400);
  });

  it('maneja almacenes virtuales de tránsito, cambio de predeterminado, filtros y permisos', async () => {
    const server = ctx.app.getHttpServer();

    const virtualTransit = bodyOf<WarehouseResponseDto>(
      await request(server)
        .post(base)
        .set('Authorization', `Bearer ${ctx.admin.token}`)
        .send({
          branchId: branchB.id,
          code: 'TR-01',
          name: 'Tránsito entre sedes',
          type: WarehouseType.VIRTUAL,
          isTransit: true,
        })
        .expect(201),
    );
    expect(virtualTransit.countsTowardAvailable).toBe(false);
    expect(virtualTransit.isTransit).toBe(true);

    const secondPhysical = bodyOf<WarehouseResponseDto>(
      await request(server)
        .post(base)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          branchId: branchB.id,
          code: 'ALM-02',
          name: 'Taller Caracas',
          type: WarehouseType.PHYSICAL,
          isDefault: true,
        })
        .expect(201),
    );
    expect(secondPhysical.isDefault).toBe(true);

    // Permisos: MEMBER puede consultar, no mutar; VIEWER no tiene CATALOGS_VIEW
    await request(server)
      .post(base)
      .set('Authorization', `Bearer ${ctx.member.token}`)
      .send({ branchId: branchA.id, code: 'MEM-1', name: 'No permitido' })
      .expect(403);
    await request(server)
      .get(base)
      .set('Authorization', `Bearer ${ctx.viewer.token}`)
      .expect(403);

    // Aislamiento entre tenants
    await request(server)
      .get(`${base}/${secondPhysical.id}`)
      .set('Authorization', `Bearer ${ctx.foreign.token}`)
      .expect(404);

    // Filtros e indicadores
    const page = bodyOf<WarehousePageDto>(
      await request(server)
        .get(base)
        .query({ type: WarehouseType.VIRTUAL, branchId: branchB.id })
        .set('Authorization', `Bearer ${ctx.member.token}`)
        .expect(200),
    );
    expect(page.total).toBe(1);
    expect(page.items[0].id).toBe(virtualTransit.id);
    expect(page.stats).toMatchObject({
      total: 3,
      active: 3,
      inactive: 0,
      physical: 2,
      virtual: 1,
    });
  });

  it('protege la desactivación ante bloqueos y registra auditoría al desactivar/activar', async () => {
    const server = ctx.app.getHttpServer();

    const warehouse = bodyOf<WarehouseResponseDto>(
      await request(server)
        .post(base)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          branchId: branchA.id,
          code: 'ALM-PROT',
          name: 'Almacén protegido',
        })
        .expect(201),
    );

    // Simular un verificador de existencias/reservas/transferencias registrado
    const checks = ctx.app.get<WarehouseDeactivationCheck[]>(
      WAREHOUSE_DEACTIVATION_CHECKS,
    );
    checks.push({
      inspect: (_m, _t, ids) =>
        Promise.resolve(
          new Map(
            ids
              .filter((id) => id === warehouse.id)
              .map((id) => [
                id,
                'No se puede desactivar porque tiene existencias o reservas activas.',
              ]),
          ),
        ),
    });

    await request(server)
      .patch(`${base}/${warehouse.id}/status`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({ isActive: false })
      .expect(409);

    checks.pop();

    const deactivated = bodyOf<WarehouseResponseDto>(
      await request(server)
        .patch(`${base}/${warehouse.id}/status`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({ isActive: false })
        .expect(200),
    );
    expect(deactivated.isActive).toBe(false);

    const logs = await ctx.db.getRepository(AuditLog).find({
      where: { tenantId: ctx.tenantId, entityId: warehouse.id },
      order: { createdAt: 'ASC' },
    });
    expect(logs.map((l) => l.action)).toEqual([
      'WAREHOUSE_CREATED',
      'WAREHOUSE_DEACTIVATED',
    ]);
  });
});
