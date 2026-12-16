import { AuditService } from '../src/modules/tenants/audit.service';
import {
  Product,
  ProductVariant,
} from '../src/modules/products/product.entity';
import {
  UnitOfMeasure,
  UnitOrigin,
  UnitDimension,
} from '../src/modules/catalogs/unit-of-measure.entity';
import { ProductCategory } from '../src/modules/catalogs/product-category.entity';
import { AuditLog } from '../src/modules/tenants/audit-log.entity';
import { bodyOf, openCatalogTestContext } from './support/catalog-test-context';

type Detail = Product & {
  defaultVariantId: string;
  category: { isActive: boolean };
  baseUnit: { isActive: boolean };
};

describe('Productos (PostgreSQL y API)', () => {
  let ctx: Awaited<ReturnType<typeof openCatalogTestContext>>;
  let baseUnitId: string;
  const basic = (code: string, fields: object = {}) => ({
    code,
    name: 'Artículo ' + code,
    baseUnitId,
    type: 'BASE',
    supplyPreference: 'ON_DEMAND',
    inventoryControl: 'EXACT',
    ...fields,
  });
  beforeAll(async () => {
    ctx = await openCatalogTestContext('products');
    baseUnitId = (
      await ctx.db.getRepository(UnitOfMeasure).findOneByOrFail({
        origin: UnitOrigin.STANDARD,
        code: 'UD',
      })
    ).id;
  });
  afterAll(async () => {
    await ctx?.close();
  });

  it('crea bajo pedido sin existencias y conserva la identidad y referencias al cambiar estado', async () => {
    const product = bodyOf<Detail>(
      await ctx.post(basic(' p-01 ', { customizable: true })).expect(201),
    );
    expect(product).toMatchObject({
      code: 'P-01',
      supplyPreference: 'ON_DEMAND',
      customizable: true,
      isActive: true,
    });
    const variant = await ctx.db
      .getRepository(ProductVariant)
      .findOneByOrFail({ id: product.defaultVariantId });
    expect(variant).toMatchObject({
      tenantId: ctx.tenantId,
      productId: product.id,
      combinationKey: '',
      isActive: true,
    });
    await ctx
      .patch(
        product.id,
        { name: 'Artículo editado', manufacturable: true },
        ctx.admin.token,
      )
      .expect(200);
    await ctx.patch(product.id + '/status', { isActive: false }).expect(200);
    const inactive = bodyOf<Detail>(
      await ctx.find(product.id, ctx.member.token).expect(200),
    );
    expect(inactive).toMatchObject({
      id: product.id,
      defaultVariantId: variant.id,
      isActive: false,
      name: 'Artículo editado',
      manufacturable: true,
    });
    await ctx.patch(product.id + '/status', { isActive: true }).expect(200);
    const events = await ctx.db
      .getRepository(AuditLog)
      .findBy({ entityType: 'Product', entityId: product.id });
    expect(events.map(({ action }) => action).sort()).toEqual([
      'PRODUCT_ACTIVATED',
      'PRODUCT_CREATED',
      'PRODUCT_DEACTIVATED',
      'PRODUCT_UPDATED',
    ]);
    await ctx.post(basic('p-01'), ctx.foreign.token).expect(201);
  });

  it('valida servicios, UUID, enumeraciones y booleanos de alta y edición', async () => {
    await ctx.post(basic('S-01', { type: 'SERVICE' })).expect(400);
    await ctx
      .post(
        basic('S-01', {
          type: 'SERVICE',
          inventoryControl: 'NONE',
          supplyPreference: 'STOCK',
        }),
      )
      .expect(400);
    for (const fields of [
      { code: '   ' },
      { name: null },
      { baseUnitId: null },
      { type: 'OTHER' },
      { sellable: 'true' },
      { isActive: null },
      { tenantId: ctx.foreignTenantId },
    ]) {
      await ctx.post(basic('BAD', fields)).expect(400);
    }
    const service = bodyOf<Detail>(
      await ctx
        .post(basic('S-01', { type: 'SERVICE', inventoryControl: 'NONE' }))
        .expect(201),
    );
    await ctx.patch(service.id, { inventoryControl: 'ESTIMATED' }).expect(400);
    await ctx.patch(service.id, { baseUnitId: null }).expect(400);
    await ctx.patch(service.id, { name: null }).expect(400);
    await ctx.patch(service.id, { manufacturable: null }).expect(400);
    await ctx.find('no-es-uuid').expect(400);
    await ctx.list('?pageSize=7').expect(400);
  });

  it('protege el código en altas simultáneas y revierte producto y variante si falla la auditoría', async () => {
    const outcomes = await Promise.all([
      ctx.post(basic('PARALLEL')),
      ctx.post(basic(' parallel ')),
    ]);
    expect(outcomes.map(({ status }) => status).sort()).toEqual([201, 409]);
    const audit = jest
      .spyOn(ctx.app.get(AuditService), 'log')
      .mockRejectedValueOnce(new Error('Fallo de prueba'));
    try {
      await ctx.post(basic('ROLLBACK')).expect(500);
      await ctx
        .list('?search=ROLLBACK')
        .expect(200)
        .expect(({ body }) => expect(body).toMatchObject({ total: 0 }));
    } finally {
      audit.mockRestore();
    }
    const variants = await ctx.db
      .getRepository(ProductVariant)
      .countBy({ tenantId: ctx.tenantId });
    expect(variants).toBe(
      await ctx.db.getRepository(Product).countBy({ tenantId: ctx.tenantId }),
    );
  });

  it('filtra y ordena en servidor con paginación de cinco filas e indicadores globales', async () => {
    for (let index = 1; index <= 12; index++) {
      const code = 'PAGE-' + String(index).padStart(2, '0');
      await ctx
        .post(
          basic(code, {
            type: index < 12 ? 'SUPPLY' : 'KIT',
            isActive: index !== 11,
          }),
        )
        .expect(201);
    }
    const result = bodyOf<{ items: Product[] }>(
      await ctx
        .list(
          '?search=PAGE-&page=2&pageSize=5&type=SUPPLY&status=active&sort=-name',
        )
        .expect(200),
    );
    expect(result).toMatchObject({
      total: 10,
      totalPages: 2,
      page: 2,
      pageSize: 5,
      stats: { inactive: 1 },
    });
    expect(result.items.map(({ code }) => code)).toEqual([
      'PAGE-05',
      'PAGE-04',
      'PAGE-03',
      'PAGE-02',
      'PAGE-01',
    ]);
  });

  it('aísla datos, permisos y opciones y conserva maestros inactivos ya vinculados', async () => {
    const categories = ctx.db.getRepository(ProductCategory);
    const own = await categories.save({
      tenantId: ctx.tenantId,
      code: 'OWN',
      name: 'Propia',
    });
    const foreign = await categories.save({
      tenantId: ctx.foreignTenantId,
      code: 'OTHER',
      name: 'Ajena',
    });
    const units = ctx.db.getRepository(UnitOfMeasure);
    const unit = (tenantId: string, code: string) =>
      units.save({
        tenantId,
        name: 'Unidad ' + code,
        code,
        symbol: code,
        dimension: UnitDimension.QUANTITY,
        origin: UnitOrigin.COMPANY,
        conversionFactor: '2',
      });
    const companyUnit = await unit(ctx.tenantId, 'PROPIA');
    const foreignUnit = await unit(ctx.foreignTenantId, 'AJENA');
    await ctx.post(basic('CROSS', { categoryId: foreign.id })).expect(400);
    await ctx.post(basic('CROSS', { baseUnitId: foreignUnit.id })).expect(400);
    const product = bodyOf<Detail>(
      await ctx
        .post(
          basic('HISTORY', {
            categoryId: own.id,
            baseUnitId: companyUnit.id,
          }),
        )
        .expect(201),
    );
    await ctx.client.get(ctx.route).expect(401);
    await ctx.list('', ctx.member.token).expect(200);
    await ctx.list('', ctx.viewer.token).expect(403);
    await ctx
      .find('options', ctx.member.token)
      .expect(200)
      .expect((response) => {
        const options = bodyOf<{
          categories: { id: string }[];
          units: { id: string; name: string; symbol: string }[];
        }>(response);
        expect(options.categories.map(({ id }) => id)).toEqual([own.id]);
        expect(options.units).toContainEqual({
          id: companyUnit.id,
          name: companyUnit.name,
          symbol: companyUnit.symbol,
        });
        expect(options.units.map(({ id }) => id)).not.toContain(foreignUnit.id);
      });
    await ctx.find('options', ctx.viewer.token).expect(403);
    await ctx.post(basic('DENIED'), ctx.member.token).expect(403);
    await ctx
      .patch(product.id, { name: 'Denegado' }, ctx.member.token)
      .expect(403);
    await ctx.find(product.id, ctx.foreign.token).expect(404);
    await ctx
      .patch(product.id + '/status', { isActive: false }, ctx.foreign.token)
      .expect(404);
    await categories.update(own.id, { isActive: false });
    await units.update(companyUnit.id, { isActive: false });
    await ctx.post(basic('INACTIVE', { categoryId: own.id })).expect(400);
    await ctx
      .post(basic('INACTIVE', { baseUnitId: companyUnit.id }))
      .expect(400);
    const updated = bodyOf<Detail>(
      await ctx.patch(product.id, { material: ' Papel ' }).expect(200),
    );
    expect(updated).toMatchObject({
      material: 'Papel',
      category: { isActive: false },
      baseUnit: { isActive: false },
    });
    await expect(
      units.update(companyUnit.id, { conversionFactor: '3' }),
    ).rejects.toMatchObject({
      driverError: { constraint: 'CHK_referenced_unit_conversion' },
    });
    await expect(
      ctx.db.getRepository(ProductVariant).insert({
        tenantId: ctx.foreignTenantId,
        productId: product.id,
        combinationKey: 'foreign',
      }),
    ).rejects.toMatchObject({
      driverError: { constraint: 'FK_product_variants_product' },
    });
  });
});
