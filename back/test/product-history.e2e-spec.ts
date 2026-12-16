import { randomUUID } from 'node:crypto';
import {
  UnitOfMeasure,
  UnitOrigin,
} from '../src/modules/catalogs/unit-of-measure.entity';
import { AuditLog } from '../src/modules/tenants/audit-log.entity';
import { bodyOf, openCatalogTestContext } from './support/catalog-test-context';

type ProductInfo = {
  id: string;
  defaultVariantId: string;
  canViewHistory: boolean;
  hasComponents: boolean;
};
type HistoryPage = {
  items: {
    id: string;
    action: string;
    label: string;
    actorName: string;
    createdAt: string;
  }[];
  total: number;
  page: number;
  pageSize: number;
};

describe('Ficha integral e historial de producto (PostgreSQL y API)', () => {
  let ctx: Awaited<ReturnType<typeof openCatalogTestContext>>;
  let unitId: string;
  let product: ProductInfo;
  let other: ProductInfo;
  let foreign: ProductInfo;

  const get = (id: string, query = '', token = ctx.owner.token) =>
    ctx.client
      .get(`${ctx.route}/${id}/history${query}`)
      .auth(token, { type: 'bearer' });

  const create = (code: string, type = 'BASE', token = ctx.owner.token) =>
    ctx
      .post(
        {
          code,
          name: code,
          type,
          baseUnitId: unitId,
          inventoryControl: 'NONE',
          supplyPreference: 'ON_DEMAND',
        },
        token,
      )
      .expect(201)
      .then(bodyOf<ProductInfo>);

  beforeAll(async () => {
    ctx = await openCatalogTestContext('products');
    unitId = (
      await ctx.db.getRepository(UnitOfMeasure).findOneByOrFail({
        origin: UnitOrigin.STANDARD,
        code: 'UD',
      })
    ).id;
    product = await create('HISTORIAL');
    other = await create('OTRO');
    foreign = await create('PRIVADO', 'BASE', ctx.foreign.token);
  });

  afterAll(() => ctx?.close());

  it('aísla el acceso por empresa, producto y rol de auditoría de CRX-010', async () => {
    await get(product.id, '', ctx.admin.token).expect(200);
    await get(product.id, '', ctx.member.token).expect(403);
    await get(product.id, '', ctx.viewer.token).expect(403);
    await get(foreign.id).expect(404);
    await get(product.id, '', ctx.foreign.token).expect(404);
    await get(randomUUID()).expect(404);
    await get('invalido').expect(400);
    await get(product.id, '?section=invalida&pageSize=3').expect(400);
    await ctx.client.get(`${ctx.route}/${product.id}/history`).expect(401);
    await ctx
      .find(product.id)
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          canViewHistory: true,
          hasComponents: false,
        });
      });
    await ctx
      .find(product.id, ctx.member.token)
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          canViewHistory: false,
          hasComponents: false,
        });
      });
  });

  it('correlaciona eventos reales, combina filtros y devuelve una página estable sin metadatos', async () => {
    const patch = (path: string, fields: object, token = ctx.owner.token) =>
      ctx.client
        .patch(`${ctx.route}/${product.id}${path}`)
        .auth(token, { type: 'bearer' })
        .send(fields)
        .expect(200);
    await patch(
      `/identifiers/${product.defaultVariantId}`,
      { barcode: '0136' },
      ctx.admin.token,
    );
    await patch('/status', { isActive: false });
    await patch('/status', { isActive: true });
    await patch('', { name: 'Nombre actualizado' });
    await patch('', { material: 'Algodón' });

    const first = bodyOf<HistoryPage>(
      await get(product.id, '?pageSize=5').expect(200),
    );
    const last = bodyOf<HistoryPage>(
      await get(product.id, '?pageSize=5&page=99').expect(200),
    );
    expect(first).toMatchObject({ total: 6, page: 1, pageSize: 5 });
    expect(last).toMatchObject({ total: 6, page: 2, pageSize: 5 });
    expect(
      new Set([...first.items, ...last.items].map(({ id }) => id)).size,
    ).toBe(6);
    expect(last.items[0]).toMatchObject({
      action: 'PRODUCT_CREATED',
      label: 'Producto creado',
      actorName: 'OWNER',
    });
    expect(Object.keys(last.items[0]).sort()).toEqual([
      'action',
      'actorName',
      'createdAt',
      'id',
      'label',
    ]);
    const edits = bodyOf<HistoryPage>(
      await get(product.id, '?section=identifiers&search=codigo').expect(200),
    );
    expect(edits.total).toBe(1);
    expect(edits.items[0]).toMatchObject({
      action: 'PRODUCT_IDENTIFIERS_UPDATED',
      actorName: 'ADMIN',
    });
    expect(
      bodyOf<HistoryPage>(
        await get(product.id, '?section=general&search=ADMIN').expect(200),
      ).total,
    ).toBe(0);
    expect(bodyOf<HistoryPage>(await get(other.id).expect(200)).total).toBe(1);
  });

  it('expone un kit y conserva su sección cuando quedan componentes históricos', async () => {
    const kit = await create('KIT-HISTORIAL', 'KIT');
    await ctx
      .find(kit.id)
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({ hasComponents: true });
      });
    const components = `${ctx.route}/${kit.id}/components`;
    const { id } = bodyOf<{ id: string }>(
      await ctx.client
        .post(components)
        .auth(ctx.owner.token, { type: 'bearer' })
        .send({ componentProductId: other.id, unitId, quantity: '1' })
        .expect(201),
    );
    await ctx.client
      .patch(`${components}/${id}/status`)
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({ isActive: false })
      .expect(200);
    await ctx.patch(kit.id, { type: 'BASE' }).expect(200);
    await ctx
      .find(kit.id, ctx.member.token)
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({ type: 'BASE', hasComponents: true });
      });
    const page = bodyOf<HistoryPage>(
      await get(kit.id, '?section=components').expect(200),
    );
    expect(page.items.map(({ action }) => action)).toEqual([
      'PRODUCT_COMPONENT_DEACTIVATED',
      'PRODUCT_COMPONENT_CREATED',
    ]);
  });

  it('conserva eventos sin responsable y ordena fechas iguales por UUID', async () => {
    const target = await create('SISTEMA');
    const dates = new Date('2026-01-01T01:00:00Z');
    const base = {
      tenantId: ctx.tenantId,
      productId: target.id,
      action: 'PRODUCT_UPDATED',
      createdAt: dates,
    };
    const logs = ctx.db.getRepository(AuditLog);
    const system = await logs.save({ ...base, actorUserId: null });
    const unavailable = await logs.save({
      ...base,
      actorUserId: ctx.foreign.id,
    });
    const page = bodyOf<HistoryPage>(await get(target.id).expect(200));
    expect(page.items.slice(1).map(({ id }) => id)).toEqual(
      [system.id, unavailable.id].sort().reverse(),
    );
    expect(page.items).toContainEqual(
      expect.objectContaining({ id: system.id, actorName: 'Sistema' }),
    );
    expect(page.items).toContainEqual(
      expect.objectContaining({
        id: unavailable.id,
        actorName: 'Responsable no disponible',
      }),
    );
  });
});
