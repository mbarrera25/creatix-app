import { randomUUID } from 'node:crypto';
import {
  ProductAttribute,
  ProductAttributeType,
} from '../src/modules/catalogs/product-attribute.entity';
import {
  ProductColor,
  ProductColorType,
} from '../src/modules/catalogs/product-color.entity';
import {
  UnitOfMeasure,
  UnitOrigin,
} from '../src/modules/catalogs/unit-of-measure.entity';
import { ProductAttributeAssignmentValue } from '../src/modules/products/product-configuration.entity';
import {
  ProductIdentifierKind,
  ProductVariantIdentifier,
} from '../src/modules/products/product-identifier.entity';
import { AuditLog } from '../src/modules/tenants/audit-log.entity';
import { bodyOf, openCatalogTestContext } from './support/catalog-test-context';

type ProductDetail = { id: string; defaultVariantId: string };
type Candidate = {
  variantId: string;
  label: string;
  sku: string;
  available: boolean;
};
type Preview = { items: Candidate[]; limited: boolean; limit: number };

describe('SKU y códigos de producto (PostgreSQL y API)', () => {
  let ctx: Awaited<ReturnType<typeof openCatalogTestContext>>;
  let baseUnitId: string;
  const url = (product: ProductDetail) =>
    ctx.route + '/' + product.id + '/identifiers';
  const get = (path: string, token = ctx.owner.token) =>
    ctx.client.get(path).auth(token, { type: 'bearer' });
  const post = (path: string, fields: object, token = ctx.owner.token) =>
    ctx.client.post(path).auth(token, { type: 'bearer' }).send(fields);
  const patch = (path: string, fields: object, token = ctx.owner.token) =>
    ctx.client.patch(path).auth(token, { type: 'bearer' }).send(fields);
  const edit = (
    product: ProductDetail,
    fields: object,
    token = ctx.owner.token,
  ) => patch(url(product) + '/' + product.defaultVariantId, fields, token);
  const create = async (code: string, token = ctx.owner.token) =>
    bodyOf<ProductDetail>(
      await ctx
        .post(
          {
            baseUnitId,
            code,
            name: code,
            type: 'BASE',
            inventoryControl: 'NONE',
            supplyPreference: 'ON_DEMAND',
          },
          token,
        )
        .expect(201),
    );

  beforeAll(async () => {
    ctx = await openCatalogTestContext('products');
    baseUnitId = (
      await ctx.db.getRepository(UnitOfMeasure).findOneByOrFail({
        code: 'UD',
        origin: UnitOrigin.STANDARD,
      })
    ).id;
  });

  afterAll(async () => {
    await ctx?.close();
  });

  it('normaliza el SKU, preserva ceros, busca en servidor y admite campos vacíos', async () => {
    const product = await create('SKU-SEARCH');
    await get(url(product))
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          total: 1,
          stats: { active: 1, assigned: 0, missing: 1 },
          items: [
            { variantId: product.defaultVariantId, sku: null, barcode: null },
          ],
        });
      });
    await edit(product, { sku: '  CaFé  SuAve ', barcode: ' 000517 ' })
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({ sku: 'CAFE-SUAVE', barcode: '000517' }),
      );
    for (const search of ['café suave', '00051', 'predeterminada']) {
      await get(
        url(product) +
          '?page=2&pageSize=5&status=active&search=' +
          encodeURIComponent(search),
      )
        .expect(200)
        .expect(({ body }) =>
          expect(body).toMatchObject({ total: 1, page: 1, pageSize: 5 }),
        );
    }
    await get(url(product) + '?search=no-existe')
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({ total: 0, items: [] }),
      );
    await edit(product, { sku: ' ', barcode: null })
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({ sku: null, barcode: null }),
      );
    await edit(product, { sku: 'hola/' }).expect(400);
    await edit(product, { barcode: 123 }).expect(400);
  });

  it('conserva los valores retirados y revierte la edición completa ante una colisión', async () => {
    const owner = await create('SKU-RESERVE');
    const other = await create('SKU-OTHER');
    await edit(owner, { sku: 'ASSIGNED', barcode: '000111' }).expect(200);
    await edit(owner, { sku: 'CHANGED', barcode: '' }).expect(200);
    await edit(other, { sku: ' assigned ' }).expect(409);
    await edit(other, { sku: 'NEW', barcode: '000111' }).expect(409);
    expect(
      await ctx.db
        .getRepository(ProductVariantIdentifier)
        .findBy({ variantId: other.defaultVariantId }),
    ).toEqual([]);
    const retired = await ctx.db
      .getRepository(ProductVariantIdentifier)
      .findOneByOrFail({
        tenantId: ctx.tenantId,
        kind: ProductIdentifierKind.SKU,
        value: 'ASSIGNED',
      });
    expect(retired.retiredAt).toBeInstanceOf(Date);
    await edit(owner, { sku: 'ASSIGNED', barcode: '000111' }).expect(200);
    const restored = await ctx.db
      .getRepository(ProductVariantIdentifier)
      .findOneByOrFail({ id: retired.id });
    expect(restored.retiredAt).toBeNull();
    expect(
      await ctx.db.getRepository(AuditLog).countBy({
        tenantId: ctx.tenantId,
        action: 'PRODUCT_IDENTIFIERS_UPDATED',
        entityId: owner.defaultVariantId,
      }),
    ).toBe(3);
  });

  it('reserva el identificador una sola vez en dos asignaciones concurrentes', async () => {
    const first = await create('SKU-RACE-1');
    const second = await create('SKU-RACE-2');
    const attempts = await Promise.all([
      edit(first, { sku: 'concurrente', barcode: 'BX1' }),
      edit(second, { sku: ' CONCURRENTE ', barcode: 'BX2' }),
    ]);
    expect(attempts.map(({ status }) => status).sort()).toEqual([200, 409]);
    const reserved = await ctx.db
      .getRepository(ProductVariantIdentifier)
      .findBy({
        tenantId: ctx.tenantId,
        kind: ProductIdentifierKind.SKU,
        value: 'CONCURRENTE',
      });
    expect(reserved).toHaveLength(1);
    const winner = attempts[0].status === 200 ? first : second;
    expect(reserved[0].variantId).toBe(winner.defaultVariantId);
  });

  it('comprueba permisos, producto, empresa y estado antes de escribir', async () => {
    const local = await create('SKU-LOCAL');
    const foreign = await create('SKU-FOREIGN', ctx.foreign.token);
    await get(url(local), ctx.member.token).expect(200);
    await get(url(local), ctx.viewer.token).expect(403);
    await edit(local, { sku: 'LOCAL' }, ctx.member.token).expect(403);
    await post(
      url(local) + '/generation/preview',
      { format: 'VALUES' },
      ctx.member.token,
    ).expect(403);
    await get(url(local), ctx.foreign.token).expect(404);
    await edit(foreign, { sku: 'FOREIGN' }).expect(404);
    await patch(url(local) + '/' + foreign.defaultVariantId, {
      sku: 'FOREIGN',
    }).expect(404);
    await patch(url(local) + '/' + randomUUID(), { sku: 'UNKNOWN' }).expect(
      404,
    );
    await edit(
      local,
      { sku: 'SHARED', barcode: '000907' },
      ctx.admin.token,
    ).expect(200);
    await edit(
      foreign,
      { sku: 'SHARED', barcode: '000907' },
      ctx.foreign.token,
    ).expect(200);
    await ctx.patch(local.id + '/status', { isActive: false }).expect(200);
    await edit(local, { sku: 'CHANGED' }).expect(409);
    const list = bodyOf<{ items: { sku: string }[] }>(
      await get(url(local)).expect(200),
    );
    expect(list.items[0].sku).toBe('SHARED');
  });

  it('genera SKU de variantes activas, excluye colisiones y conserva la variante predeterminada', async () => {
    const product = await create('SKU-GENERATE');
    const reserved = await create('SKU-GENERATE-R');
    const { tenantId } = ctx;
    await edit(product, { sku: 'DEFAULT-PRESERVED' }).expect(200);
    await edit(reserved, { sku: 'PRUEBA-ROJO' }).expect(200);
    const attribute = await ctx.db.getRepository(ProductAttribute).save({
      tenantId,
      name: 'Color SKU',
      code: 'SKU-COLOR',
      type: ProductAttributeType.COLOR,
      generatesVariants: true,
    });
    const colors = await ctx.db.getRepository(ProductColor).save(
      ['Rojo', 'Negro'].map((name) => ({
        tenantId,
        name,
        code: name.toUpperCase(),
        type: ProductColorType.SOLID,
        tones: ['#AA0000'],
      })),
    );
    const id = bodyOf<{ id: string }>(
      await post(ctx.route + '/' + product.id + '/configuration/attributes', {
        attributeId: attribute.id,
        purpose: 'VARIANT',
        valueIds: colors.map(({ id }) => id),
      }).expect(201),
    ).id;
    const values = await ctx.db
      .getRepository(ProductAttributeAssignmentValue)
      .findBy({ assignmentId: id });
    const variantUrl = ctx.route + '/' + product.id + '/variants';
    await post(variantUrl + '/batch', {
      combinations: values.map(({ id }) => ({ selectionIds: [id] })),
    }).expect(201);
    await edit(product, { sku: 'SKIP-DEFAULT' }).expect(409);
    const pattern = { prefix: ' prueba ', format: 'VALUES' };
    const { items } = bodyOf<Preview>(
      await post(url(product) + '/generation/preview', pattern).expect(201),
    );
    expect(
      items.map(({ label, sku, available }) => ({ label, sku, available })),
    ).toEqual([
      {
        label: 'Negro',
        sku: 'PRUEBA-NEGRO',
        available: true,
      },
      {
        label: 'Rojo',
        sku: 'PRUEBA-ROJO',
        available: false,
      },
    ]);
    const selections = items.map(({ variantId, sku }) => ({ variantId, sku }));
    await post(url(product) + '/generation', { ...pattern, selections }).expect(
      409,
    );
    expect(
      bodyOf<Preview>(
        await post(url(product) + '/generation/preview', pattern).expect(201),
      ).items,
    ).toEqual(items);
    await post(url(product) + '/generation', {
      ...pattern,
      selections: selections.slice(0, 1),
    }).expect(201);
    const alternate = { prefix: 'COLOR', format: 'ID' };
    const candidates = bodyOf<Preview>(
      await post(url(product) + '/generation/preview', alternate).expect(201),
    ).items;
    expect(candidates).toHaveLength(1);
    expect(candidates[0]).toMatchObject({
      label: 'Rojo',
      sku: /^COLOR-[A-F0-9]{32}$/,
      available: true,
    });
    const selected = [
      { variantId: candidates[0].variantId, sku: candidates[0].sku },
    ];
    await post(url(product) + '/generation', {
      ...alternate,
      selections: selected,
    }).expect(201);
    await post(url(product) + '/generation', {
      ...alternate,
      selections: selected,
    }).expect(201);
    for (const { variantId } of candidates.concat(items.slice(0, 1))) {
      await patch(variantUrl + '/' + variantId + '/status', {
        isActive: false,
      }).expect(200);
    }
    await get(url(product) + '?status=active')
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          total: 1,
          items: [
            { variantId: product.defaultVariantId, sku: 'DEFAULT-PRESERVED' },
          ],
        });
      });
  });
});
