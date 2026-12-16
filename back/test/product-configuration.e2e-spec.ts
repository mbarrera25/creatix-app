import { DataSource } from 'typeorm';
import {
  ProductAttribute,
  ProductAttributeType,
} from '../src/modules/catalogs/product-attribute.entity';
import { ProductAttributeValue } from '../src/modules/catalogs/product-attribute-value.entity';
import {
  ProductColor,
  ProductColorType,
} from '../src/modules/catalogs/product-color.entity';
import { CustomizationLocation } from '../src/modules/catalogs/customization-location.entity';
import { PersonalizationTechnique } from '../src/modules/catalogs/personalization-technique.entity';
import {
  UnitDimension,
  UnitOfMeasure,
  UnitOrigin,
} from '../src/modules/catalogs/unit-of-measure.entity';
import { ProductAttributeAssignmentValue } from '../src/modules/products/product-configuration.entity';
import { ProductVariant } from '../src/modules/products/product.entity';
import { AuditLog } from '../src/modules/tenants/audit-log.entity';
import { AuditService } from '../src/modules/tenants/audit.service';
import { bodyOf, openCatalogTestContext } from './support/catalog-test-context';

describe('Configuración de producto (PostgreSQL y API)', () => {
  let ctx: Awaited<ReturnType<typeof openCatalogTestContext>>;
  let db: DataSource;
  let productId: string;
  let otherProductId: string;
  let base: UnitOfMeasure;
  const suffix = (path: string) =>
    `${ctx.route}/${productId}/configuration/${path}`;
  const get = (path: string, token = ctx.owner.token) =>
    ctx.client.get(suffix(path)).auth(token, { type: 'bearer' });
  const post = (path: string, fields: object, token = ctx.owner.token) =>
    ctx.client.post(suffix(path)).auth(token, { type: 'bearer' }).send(fields);
  const patch = (path: string, fields: object, token = ctx.owner.token) =>
    ctx.client.patch(suffix(path)).auth(token, { type: 'bearer' }).send(fields);
  const master = (tenantId: string, name: string) => ({
    tenantId,
    name,
    code: name.toUpperCase(),
  });
  const unit = (code: string) =>
    db
      .getRepository(UnitOfMeasure)
      .findOneByOrFail({ code, origin: UnitOrigin.STANDARD });

  beforeAll(async () => {
    ctx = await openCatalogTestContext('products');
    db = ctx.db;
    base = await unit('M');
    const product = (code: string) => ({
      code,
      name: 'Producto ' + code,
      baseUnitId: base.id,
      type: 'BASE',
      inventoryControl: 'PERIODIC',
      supplyPreference: 'ON_DEMAND',
    });
    productId = bodyOf<{ id: string }>(
      await ctx.post(product('UNO')).expect(201),
    ).id;
    otherProductId = bodyOf<{ id: string }>(
      await ctx.post(product('DOS')).expect(201),
    ).id;
  });
  afterAll(async () => {
    await ctx?.close();
  });

  it('asocia valores de Selección y conserva UUID al retirar, reactivar o inactivar el maestro', async () => {
    const attrs = db.getRepository(ProductAttribute);
    const attribute = await attrs.save({
      ...master(ctx.tenantId, 'Talla'),
      type: ProductAttributeType.SELECT,
      generatesVariants: true,
    });
    const other = await attrs.save({
      ...master(ctx.tenantId, 'Cuello'),
      type: ProductAttributeType.SELECT,
    });
    const foreign = await attrs.save({
      ...master(ctx.foreignTenantId, 'Ajeno'),
      type: ProductAttributeType.SELECT,
    });
    const values = db.getRepository(ProductAttributeValue);
    const value = await values.save({
      ...master(ctx.tenantId, 'GRANDE'),
      attributeId: attribute.id,
      displayOrder: 1,
    });
    const mismatch = await values.save({
      ...master(ctx.tenantId, 'REDONDO'),
      attributeId: other.id,
      displayOrder: 1,
    });
    const fields = {
      attributeId: attribute.id,
      purpose: 'VARIANT',
      valueIds: [value.id],
    };
    await post('attributes', { ...fields, attributeId: foreign.id }).expect(
      404,
    );
    await post('attributes', { ...fields, valueIds: [mismatch.id] }).expect(
      400,
    );
    await post('attributes', {
      ...fields,
      valueIds: [value.id, value.id],
    }).expect(400);
    const row = bodyOf<{ id: string }>(
      await post('attributes', fields).expect(201),
    );
    await post('attributes', fields).expect(409);
    await get('attributes/options/' + attribute.id + '/values')
      .expect(200)
      .expect((response) => {
        expect(bodyOf<{ id: string }[]>(response).map(({ id }) => id)).toEqual([
          value.id,
        ]);
      });
    const references = db.getRepository(ProductAttributeAssignmentValue);
    const reference = await references.findOneByOrFail({
      assignmentId: row.id,
    });
    await patch('attributes/' + row.id, {
      purpose: 'DESCRIPTIVE',
      valueIds: [],
    }).expect(200);
    expect(
      await references.findOneByOrFail({ id: reference.id }),
    ).toMatchObject({ isActive: false });
    await patch('attributes/' + row.id, {
      purpose: 'VARIANT',
      valueIds: [value.id],
    }).expect(200);
    expect(
      await references.findOneByOrFail({ id: reference.id }),
    ).toMatchObject({ isActive: true });
    await values.update(value.id, { isActive: false });
    const page = bodyOf<object>(
      await get('attributes?status=active&search=talla&pageSize=5').expect(200),
    );
    expect(page).toMatchObject({
      total: 1,
      pageSize: 5,
      items: [{ id: row.id, values: [{ id: value.id, isActive: false }] }],
    });
    await db.getRepository(ProductVariant).insert({
      tenantId: ctx.tenantId,
      productId,
      combinationKey: 'explicit-test',
    });
    await patch('attributes/' + row.id + '/status', { isActive: false }).expect(
      409,
    );
  });

  it('usa colores canónicos, valida tipos descriptivos y protege el tipo del color asociado', async () => {
    const attrs = db.getRepository(ProductAttribute);
    const colorAttribute = await attrs.save({
      ...master(ctx.tenantId, 'Color'),
      type: ProductAttributeType.COLOR,
    });
    const number = await attrs.save({
      ...master(ctx.tenantId, 'Grosor'),
      type: ProductAttributeType.NUMBER,
      generatesVariants: true,
    });
    const color = await db.getRepository(ProductColor).save({
      ...master(ctx.tenantId, 'GRIS'),
      type: ProductColorType.SOLID,
      tones: ['#808080'],
    });
    await post('attributes', {
      attributeId: colorAttribute.id,
      purpose: 'DESCRIPTIVE',
      valueIds: [color.id],
    }).expect(201);
    await ctx.client
      .patch('/api/tenants/active/catalogs/product-colors/' + color.id)
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({ type: 'PATTERN', patternName: 'Muestra' })
      .expect(409);
    await post('attributes', {
      attributeId: number.id,
      purpose: 'DESCRIPTIVE',
      freeValue: 'varios',
    }).expect(400);
    await post('attributes', {
      attributeId: number.id,
      purpose: 'VARIANT',
      freeValue: '2',
    }).expect(400);
    await post('attributes', {
      attributeId: number.id,
      purpose: 'DESCRIPTIVE',
      freeValue: '0.125',
    }).expect(201);
    await ctx.client
      .patch('/api/tenants/active/catalogs/product-attributes/' + number.id)
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({ type: 'TEXT' })
      .expect(409);
  });

  it('gestiona pares de personalización, rechaza carreras y conserva la asociación sustituida', async () => {
    const locations = db.getRepository(CustomizationLocation);
    const techniques = db.getRepository(PersonalizationTechnique);
    const location = await locations.save(master(ctx.tenantId, 'Manga'));
    const otherLocation = await locations.save(master(ctx.tenantId, 'Espalda'));
    const foreignLocation = await locations.save(
      master(ctx.foreignTenantId, 'Frente'),
    );
    const technique = await techniques.save(master(ctx.tenantId, 'DTF'));
    const fields = { locationId: location.id, techniqueId: technique.id };
    await post('customizations', {
      ...fields,
      locationId: foreignLocation.id,
    }).expect(400);
    const parallel = await Promise.all([
      post('customizations', fields),
      post('customizations', fields),
    ]);
    expect(parallel.map(({ status }) => status).sort()).toEqual([201, 409]);
    const first = parallel.find(({ status }) => status === 201)!;
    const row = bodyOf<{ id: string }>(first);
    const replacement = bodyOf<{ id: string }>(
      await patch('customizations/' + row.id, {
        ...fields,
        locationId: otherLocation.id,
      }).expect(200),
    );
    expect(replacement.id).not.toBe(row.id);
    await get('customizations?status=inactive&search=manga&pageSize=5')
      .expect(200)
      .expect((response) =>
        expect(bodyOf<object>(response)).toMatchObject({
          total: 1,
          items: [{ id: row.id, isActive: false }],
        }),
      );
    await locations.update(location.id, { isActive: false });
    await patch('customizations/' + row.id + '/status', {
      isActive: true,
    }).expect(400);
    const logs = await db
      .getRepository(AuditLog)
      .findBy({ entityType: 'ProductCustomization', entityId: row.id });
    expect(logs.map(({ action }) => action).sort()).toEqual([
      'PRODUCT_CUSTOMIZATION_CREATED',
      'PRODUCT_CUSTOMIZATION_DEACTIVATED',
    ]);
  });

  it('combina paginación, pertenencia y permisos sin filtrar información de otras empresas', async () => {
    const locations = db.getRepository(CustomizationLocation);
    const technique = await db
      .getRepository(PersonalizationTechnique)
      .save(master(ctx.tenantId, 'Vinil'));
    let first = '';
    for (let number = 0; number < 7; number++) {
      const location = await locations.save(
        master(ctx.tenantId, 'Zona ' + number),
      );
      const inserted = bodyOf<{ id: string }>(
        await post('customizations', {
          locationId: location.id,
          techniqueId: technique.id,
        }).expect(201),
      );
      if (!first) first = inserted.id;
    }
    const page = bodyOf<{ items: { location: { name: string } }[] }>(
      await get(
        'customizations?status=active&search=zona&pageSize=5&page=2&sort=-name',
        ctx.member.token,
      ).expect(200),
    );
    expect(page).toMatchObject({ total: 7, totalPages: 2, page: 2 });
    expect(page.items.map(({ location }) => location.name)).toEqual([
      'Zona 1',
      'Zona 0',
    ]);
    await get('customizations', ctx.viewer.token).expect(403);
    await get('customizations/options', ctx.foreign.token).expect(404);
    await patch(
      'customizations/' + first + '/status',
      { isActive: false },
      ctx.member.token,
    ).expect(403);
    await ctx.client
      .patch(
        `${ctx.route}/${otherProductId}/configuration/customizations/${first}/status`,
      )
      .auth(ctx.owner.token, { type: 'bearer' })
      .send({ isActive: false })
      .expect(404);
    await get('units?pageSize=7').expect(400);
  });

  it('calcula equivalencias exactas, acepta una comercial entre magnitudes y valida las fracciones', async () => {
    const centimeter = await unit('CM');
    const count = await unit('UD');
    const dimensional = {
      unitId: centimeter.id,
      use: 'CONSUMPTION',
      kind: 'DIMENSIONAL',
      allowsFractional: true,
    };
    const row = bodyOf<{ id: string; factor: string }>(
      await post('units', dimensional).expect(201),
    );
    expect(row.factor).toBe('0.01');
    await post('units', dimensional).expect(409);
    await post('units', { ...dimensional, unitId: count.id }).expect(400);
    await post('units', { ...dimensional, unitId: base.id }).expect(400);
    await post('units/' + row.id + '/preview', { quantity: '0.125' }).expect(
      201,
      { baseQuantity: '0.00125' },
    );
    const commercial = {
      unitId: count.id,
      use: 'PURCHASE',
      kind: 'COMMERCIAL',
      allowsFractional: false,
    };
    await post('units', { ...commercial, factor: '0' }).expect(400);
    await post('units', { ...commercial, factor: 0.1 }).expect(400);
    const pack = bodyOf<{ id: string }>(
      await post('units', { ...commercial, factor: '25.125000000001' }).expect(
        201,
      ),
    );
    await post('units/' + pack.id + '/preview', { quantity: '0.5' }).expect(
      400,
    );
    await post('units/' + pack.id + '/preview', { quantity: '3' }).expect(201, {
      baseQuantity: '75.375000000003',
    });
    await ctx.patch(productId, { baseUnitId: centimeter.id }).expect(409);
    await patch('units/' + pack.id + '/status', { isActive: false }).expect(
      200,
    );
    await patch('units/' + row.id + '/status', { isActive: false }).expect(200);
    await ctx.patch(productId, { baseUnitId: centimeter.id }).expect(200);
    await patch('units/' + pack.id + '/status', { isActive: true }).expect(400);
    await get('units?status=inactive')
      .expect(200)
      .expect((response) => {
        expect(bodyOf<object>(response)).toMatchObject({
          total: 2,
          items: [{ baseUnit: { id: base.id } }, { baseUnit: { id: base.id } }],
        });
      });
  });

  it('aísla unidades empresariales y revierte cambios al fallar la auditoría', async () => {
    const foreignUnit = await db.getRepository(UnitOfMeasure).save({
      ...master(ctx.foreignTenantId, 'ROLLO-4'),
      symbol: 'rl',
      dimension: UnitDimension.QUANTITY,
      conversionFactor: '1',
      origin: UnitOrigin.COMPANY,
    });
    const fields = {
      unitId: foreignUnit.id,
      use: 'SALE',
      kind: 'COMMERCIAL',
      factor: '4',
      allowsFractional: true,
    };
    await post('units', fields).expect(400);
    const options = bodyOf<{ units: { id: string }[] }>(
      await get('units/options').expect(200),
    );
    expect(options.units.map(({ id }) => id)).not.toContain(foreignUnit.id);
    const audit = jest
      .spyOn(ctx.app.get(AuditService), 'log')
      .mockRejectedValueOnce(new Error('Prueba de rollback'));
    try {
      await post('units', { ...fields, unitId: (await unit('UD')).id }).expect(
        500,
      );
    } finally {
      audit.mockRestore();
    }
    await get('units?status=active')
      .expect(200)
      .expect((response) => {
        expect(bodyOf<object>(response)).toMatchObject({ total: 0 });
      });
  });
});
