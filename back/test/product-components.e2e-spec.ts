import {
  UnitOfMeasure,
  UnitOrigin,
} from '../src/modules/catalogs/unit-of-measure.entity';
import { ProductComponent } from '../src/modules/products/product-component.entity';
import { AuditLog } from '../src/modules/tenants/audit-log.entity';
import { AuditService } from '../src/modules/tenants/audit.service';
import { bodyOf, openCatalogTestContext } from './support/catalog-test-context';

type ProductInfo = { id: string; defaultVariantId: string };
type ComponentPage = {
  items: (ProductComponent & {
    componentName: string;
    variantLabel: string | null;
  })[];
  total: number;
  page: number;
  pageSize: number;
  stats: { total: number; active: number; inactive: number };
};

describe('Componentes de kits comerciales (PostgreSQL y API)', () => {
  let ctx: Awaited<ReturnType<typeof openCatalogTestContext>>;
  let piece: string;
  let meter: string;
  let kit: ProductInfo;
  let component: ProductInfo;
  let foreign: ProductInfo;

  const get = (path: string, token = ctx.owner.token) =>
    ctx.client.get(path).auth(token, { type: 'bearer' });
  const post = (path: string, body: object, token = ctx.owner.token) =>
    ctx.client.post(path).auth(token, { type: 'bearer' }).send(body);
  const patch = (path: string, body: object, token = ctx.owner.token) =>
    ctx.client.patch(path).auth(token, { type: 'bearer' }).send(body);
  const url = (id = kit.id) => ctx.route + '/' + id + '/components';
  const fixture = (
    code: string,
    type: 'KIT' | 'BASE' = 'KIT',
    token = ctx.owner.token,
  ) =>
    ctx
      .post(
        {
          code,
          name: code,
          type,
          baseUnitId: piece,
          inventoryControl: 'NONE',
          supplyPreference: 'ON_DEMAND',
        },
        token,
      )
      .expect(201)
      .then(bodyOf<ProductInfo>);
  const fields = (target = component.id, unitId = piece, quantity = '1') => ({
    componentProductId: target,
    unitId,
    quantity,
  });

  beforeAll(async () => {
    ctx = await openCatalogTestContext('products');
    const units = ctx.db.getRepository(UnitOfMeasure);
    piece = (
      await units.findOneByOrFail({ origin: UnitOrigin.STANDARD, code: 'UD' })
    ).id;
    meter = (
      await units.findOneByOrFail({ origin: UnitOrigin.STANDARD, code: 'M' })
    ).id;
    kit = await fixture('KIT-PRINCIPAL');
    component = await fixture('ALGODON', 'BASE');
    foreign = await fixture('OTRA-EMPRESA', 'BASE', ctx.foreign.token);
  });

  afterAll(() => ctx?.close());

  it('guarda un componente de producto o variante con identidad protegida y búsqueda paginada', async () => {
    const product = bodyOf<ProductComponent>(
      await post(url(), fields(component.id, piece, '0.000000000001')).expect(
        201,
      ),
    );
    const variant = bodyOf<ProductComponent>(
      await post(url(), {
        ...fields(),
        componentVariantId: component.defaultVariantId,
      }).expect(201),
    );
    expect(product.componentVariantId).toBeNull();
    expect(variant.componentVariantId).toBe(component.defaultVariantId);
    await post(url(), fields()).expect(409);
    await post(url(), {
      ...fields(),
      componentVariantId: kit.defaultVariantId,
    }).expect(400);
    const filtered = bodyOf<ComponentPage>(
      await get(url() + '?search=algodon&page=5&pageSize=5&sort=-name').expect(
        200,
      ),
    );
    expect(filtered).toMatchObject({
      total: 2,
      page: 1,
      pageSize: 5,
      stats: { total: 2, active: 2, inactive: 0 },
    });
    expect(filtered.items).toContainEqual(
      expect.objectContaining({ id: product.id, quantity: '0.000000000001' }),
    );
    const byVariant = bodyOf<ComponentPage>(
      await get(url() + '?search=predeterminada').expect(200),
    );
    expect(byVariant.items.map(({ id }) => id)).toEqual([variant.id]);
    expect(byVariant.items[0].variantLabel).toBe('Variante predeterminada');
  });

  it('rechaza referencias inactivas, unidades ajenas y modificaciones sin permiso', async () => {
    const inactive = await fixture('INACTIVO', 'BASE');
    await ctx.patch(inactive.id + '/status', { isActive: false }).expect(200);
    await get(url(), ctx.member.token).expect(200);
    await get(url(), ctx.viewer.token).expect(403);
    await get(url(), ctx.foreign.token).expect(404);
    await post(url(), fields(), ctx.member.token).expect(403);
    await post(url(), fields(foreign.id)).expect(400);
    await post(url(), fields(inactive.id)).expect(400);
    await post(url(component.id), fields(kit.id)).expect(400);
    await post(url(), fields(component.id, meter)).expect(400);
    await post(url(), fields(component.id, piece, '0')).expect(400);
    await post(url(), fields(component.id, piece, '0.0000000000001')).expect(
      400,
    );
    await get(url() + '/options/' + foreign.id + '/units').expect(400);
    await ctx.patch(kit.id, { type: 'BASE' }).expect(409);
  });

  it('preserva factor de Consumo exacto y refresca la captura al reactivar', async () => {
    const child = await fixture('MATERIAL-ROLLO', 'BASE');
    const equivalences = ctx.route + '/' + child.id + '/configuration/units';
    const equivalence = bodyOf<{ id: string }>(
      await post(equivalences, {
        unitId: meter,
        use: 'CONSUMPTION',
        kind: 'COMMERCIAL',
        factor: '0.123456789123',
        allowsFractional: false,
      }).expect(201),
    );
    const options = bodyOf<
      { id: string; factor: string; equivalenceId: string | null }[]
    >(await get(url() + '/options/' + child.id + '/units').expect(200));
    expect(options).toContainEqual(
      expect.objectContaining({
        id: meter,
        factor: '0.123456789123',
        equivalenceId: equivalence.id,
      }),
    );
    await post(url(), fields(child.id, meter, '1.1')).expect(400);
    const row = bodyOf<ProductComponent>(
      await post(url(), fields(child.id, meter, '2')).expect(201),
    );
    await patch(equivalences + '/' + equivalence.id, {
      kind: 'COMMERCIAL',
      factor: '0.567',
      allowsFractional: false,
    }).expect(200);
    const rows = ctx.db.getRepository(ProductComponent);
    expect(await rows.findOneByOrFail({ id: row.id })).toMatchObject({
      factor: '0.123456789123',
      equivalenceId: equivalence.id,
      baseUnitId: piece,
      quantity: '2.000000000000',
    });
    await patch(url() + '/' + row.id + '/status', { isActive: false }).expect(
      200,
    );
    await post(url(), fields(child.id, meter)).expect(409);
    await patch(equivalences + '/' + equivalence.id + '/status', {
      isActive: false,
    }).expect(200);
    await patch(url() + '/' + row.id + '/status', { isActive: true }).expect(
      400,
    );
    await patch(equivalences + '/' + equivalence.id + '/status', {
      isActive: true,
    }).expect(200);
    await patch(url() + '/' + row.id + '/status', { isActive: true }).expect(
      200,
    );
    expect(await rows.findOneByOrFail({ id: row.id })).toMatchObject({
      factor: '0.567000000000',
      equivalenceId: equivalence.id,
      baseUnitId: piece,
      isActive: true,
    });
    expect(
      await ctx.db.getRepository(AuditLog).findOneBy({
        tenantId: ctx.tenantId,
        entityId: row.id,
        action: 'PRODUCT_COMPONENT_ACTIVATED',
      }),
    ).not.toBeNull();
  });

  it('impide ciclos directos, indirectos y concurrentes', async () => {
    const a = await fixture('KIT-A');
    const b = await fixture('KIT-B');
    const c = await fixture('KIT-C');
    await post(url(a.id), fields(a.id)).expect(409);
    const first = bodyOf<ProductComponent>(
      await post(url(a.id), fields(b.id)).expect(201),
    );
    await post(url(b.id), fields(c.id)).expect(201);
    await post(url(c.id), fields(a.id)).expect(409);
    await patch(url(a.id) + '/' + first.id + '/status', {
      isActive: false,
    }).expect(200);
    await post(url(c.id), fields(a.id)).expect(201);
    await patch(url(a.id) + '/' + first.id + '/status', {
      isActive: true,
    }).expect(409);
    const left = await fixture('KIT-IZQ');
    const right = await fixture('KIT-DER');
    const concurrent = await Promise.all([
      post(url(left.id), fields(right.id)),
      post(url(right.id), fields(left.id)),
    ]);
    expect(concurrent.map(({ status }) => status).sort()).toEqual([201, 409]);
  });

  it('revierte el componente si falla la auditoría', async () => {
    const child = await fixture('ROLLBACK', 'BASE');
    const log = jest
      .spyOn(ctx.app.get(AuditService), 'log')
      .mockRejectedValueOnce(new Error('Fallo de auditoría'));
    try {
      await post(url(), fields(child.id)).expect(500);
    } finally {
      log.mockRestore();
    }
    expect(
      await ctx.db.getRepository(ProductComponent).existsBy({
        tenantId: ctx.tenantId,
        productId: kit.id,
        componentProductId: child.id,
      }),
    ).toBe(false);
  });
});
