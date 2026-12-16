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
import { AuditLog } from '../src/modules/tenants/audit-log.entity';
import { bodyOf, openCatalogTestContext } from './support/catalog-test-context';

type VariantPage = {
  total: number;
  mode: 'SIMPLE' | 'EXPLICIT';
  items: {
    label: string;
    id: string;
    isActive: boolean;
    isDefault: boolean;
    choices: { selectionId: string }[];
  }[];
};
type Preview = {
  combinations: { label: string; selectionIds: string[] }[];
  total: number;
  existing: number;
};

describe('Variantes y dimensiones de producto (PostgreSQL y API)', () => {
  let ctx: Awaited<ReturnType<typeof openCatalogTestContext>>;
  let productId: string;
  let otherProductId: string;
  let defaultId: string;
  let centimeter: UnitOfMeasure;
  let colors: ProductAttributeAssignmentValue[];
  const variants = (id = productId) => ctx.route + '/' + id + '/variants';
  const configuration = (section: string, id = productId) =>
    ctx.route + '/' + id + '/configuration/' + section;
  const get = (path: string, token = ctx.owner.token) =>
    ctx.client.get(path).auth(token, { type: 'bearer' });
  const post = (path: string, body: object, token = ctx.owner.token) =>
    ctx.client.post(path).auth(token, { type: 'bearer' }).send(body);
  const patch = (path: string, body: object, token = ctx.owner.token) =>
    ctx.client.patch(path).auth(token, { type: 'bearer' }).send(body);
  const master = (code: string, tenantId = ctx.tenantId) => ({
    tenantId,
    name: code,
    code: code.toUpperCase(),
  });
  const unit = (code: string) =>
    ctx.db
      .getRepository(UnitOfMeasure)
      .findOneByOrFail({ code, origin: UnitOrigin.STANDARD });

  beforeAll(async () => {
    ctx = await openCatalogTestContext('products');
    centimeter = await unit('CM');
    const fields = {
      baseUnitId: (await unit('UD')).id,
      type: 'BASE',
      inventoryControl: 'NONE',
      supplyPreference: 'ON_DEMAND',
    };
    const first = bodyOf<{ id: string; defaultVariantId: string }>(
      await ctx
        .post({ ...fields, name: 'Corbata', code: 'CORBATA' })
        .expect(201),
    );
    productId = first.id;
    defaultId = first.defaultVariantId;
    otherProductId = bodyOf<{ id: string }>(
      await ctx
        .post({ ...fields, name: 'Otro producto', code: 'OTRO' })
        .expect(201),
    ).id;
    const attribute = await ctx.db.getRepository(ProductAttribute).save({
      ...master('Color'),
      type: ProductAttributeType.COLOR,
      generatesVariants: true,
    });
    const colorRows = await ctx.db.getRepository(ProductColor).save(
      ['Negro', 'Rojo', 'Vinotinto'].map((code) => ({
        ...master(code),
        type: ProductColorType.SOLID,
        tones: ['#000000'],
      })),
    );
    const assignment = bodyOf<{ id: string }>(
      await post(configuration('attributes'), {
        attributeId: attribute.id,
        purpose: 'VARIANT',
        valueIds: colorRows.map(({ id }) => id),
      }).expect(201),
    );
    colors = await ctx.db
      .getRepository(ProductAttributeAssignmentValue)
      .findBy({ tenantId: ctx.tenantId, assignmentId: assignment.id });
  });

  afterAll(async () => {
    await ctx?.close();
  });

  it('previsualiza tres colores y crea parcialmente, de forma manual e incremental', async () => {
    await get(variants(), ctx.member.token)
      .expect(200)
      .expect((response) => {
        expect(bodyOf<VariantPage>(response)).toMatchObject({
          mode: 'SIMPLE',
          items: [{ id: defaultId, isActive: true }],
        });
      });
    const preview = bodyOf<Preview>(
      await get(variants() + '/preview').expect(200),
    );
    expect(preview).toMatchObject({ total: 3, existing: 0 });
    expect(preview.combinations.map(({ label }) => label)).toEqual([
      'Negro',
      'Rojo',
      'Vinotinto',
    ]);
    const [black, red, burgundy] = preview.combinations;
    await post(variants() + '/batch', {
      combinations: [black, red].map(({ selectionIds }) => ({ selectionIds })),
    }).expect(201);
    let list = bodyOf<VariantPage>(
      await get(variants() + '?status=active').expect(200),
    );
    expect(list.mode).toBe('EXPLICIT');
    expect(list.items.map(({ label }) => label)).toEqual(['Negro', 'Rojo']);
    const next = bodyOf<Preview>(
      await get(variants() + '/preview').expect(200),
    );
    expect(next).toMatchObject({
      total: 3,
      existing: 2,
      combinations: [burgundy],
    });
    await post(variants(), { selectionIds: burgundy.selectionIds }).expect(201);
    await get(variants() + '?search=vino&pageSize=5')
      .expect(200)
      .expect((response) => {
        expect(bodyOf<VariantPage>(response)).toMatchObject({
          total: 1,
          items: [{ label: 'Vinotinto' }],
        });
      });
    list = bodyOf<VariantPage>(await get(variants()).expect(200));
    const ids = new Map(list.items.map(({ label, id }) => [label, id]));
    await get(variants() + '/preview')
      .expect(200)
      .expect((response) => {
        expect(bodyOf<Preview>(response)).toMatchObject({
          existing: 3,
          combinations: [],
        });
      });
    for (const variant of list.items.filter(({ isDefault }) => !isDefault)) {
      await patch(variants() + '/' + variant.id + '/status', {
        isActive: false,
      }).expect(200);
    }
    await get(variants())
      .expect(200)
      .expect((response) => {
        const after = bodyOf<VariantPage>(response);
        expect(after.mode).toBe('SIMPLE');
        expect(after.items[0]).toMatchObject({
          id: defaultId,
          isActive: true,
          isDefault: true,
        });
        expect(
          new Map(after.items.map(({ label, id }) => [label, id])),
        ).toEqual(ids);
      });
    await patch(variants() + '/' + ids.get('Negro') + '/status', {
      isActive: true,
    }).expect(200);
    await ctx
      .find(productId)
      .expect(200)
      .expect((response) =>
        expect(bodyOf<object>(response)).toMatchObject({
          defaultVariantId: defaultId,
        }),
      );
  });

  it('protege permisos, ámbito, combinaciones repetidas e historial al desactivar un valor', async () => {
    const fields = { selectionIds: [colors[0].id] };
    await post(variants(), fields).expect(409);
    await post(variants(), fields, ctx.member.token).expect(403);
    await get(variants(), ctx.viewer.token).expect(403);
    await get(variants() + '/options', ctx.foreign.token).expect(404);
    await post(variants(otherProductId), fields).expect(400);
    await patch(variants() + '/' + defaultId + '/status', {
      isActive: false,
    }).expect(400);
    const red = bodyOf<VariantPage>(
      await get(variants() + '?search=rojo').expect(200),
    ).items[0];
    await ctx.db
      .getRepository(ProductAttributeAssignmentValue)
      .update(red.choices[0].selectionId, { isActive: false });
    await patch(variants() + '/' + red.id + '/status', {
      isActive: true,
    }).expect(400);
    await get(variants() + '?search=rojo')
      .expect(200)
      .expect((response) => {
        expect(bodyOf<object>(response)).toMatchObject({
          items: [{ id: red.id, choices: [{ available: false }] }],
        });
      });
  });

  it('acota el producto cartesiano y serializa altas concurrentes sin crear duplicados', async () => {
    const attrs = ctx.db.getRepository(ProductAttribute);
    const values = ctx.db.getRepository(ProductAttributeValue);
    const selected: string[] = [];
    for (const axis of ['Talla', 'Estilo']) {
      const attr = await attrs.save({
        ...master(axis),
        type: ProductAttributeType.SELECT,
        generatesVariants: true,
      });
      const options = await values.save(
        Array.from({ length: 15 }, (_, index) => ({
          ...master(axis + index),
          displayOrder: index + 1,
          attributeId: attr.id,
        })),
      );
      const assignment = bodyOf<{ id: string }>(
        await post(configuration('attributes', otherProductId), {
          attributeId: attr.id,
          purpose: 'VARIANT',
          valueIds: options.map(({ id }) => id),
        }).expect(201),
      );
      selected.push(
        (
          await ctx.db
            .getRepository(ProductAttributeAssignmentValue)
            .findBy({ assignmentId: assignment.id })
        )[0].id,
      );
    }
    const path = variants(otherProductId);
    await get(path + '/preview').expect(400);
    await post(path + '/batch', {
      combinations: [
        { selectionIds: selected },
        { selectionIds: [...selected].reverse() },
      ],
    }).expect(409);
    const responses = await Promise.all([
      post(path, { selectionIds: selected }),
      post(path, { selectionIds: [...selected].reverse() }),
    ]);
    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
    await get(path + '?status=active&page=10&pageSize=5')
      .expect(200)
      .expect((response) => {
        expect(bodyOf<object>(response)).toMatchObject({ total: 1, page: 1 });
      });
  });

  it('agrega límites opcionales sobre el mismo par de personalización, con auditoría y decimales', async () => {
    const location = await ctx.db
      .getRepository(CustomizationLocation)
      .save(master('Frente'));
    const technique = await ctx.db
      .getRepository(PersonalizationTechnique)
      .save(master('Bordado'));
    const pair = bodyOf<{ id: string }>(
      await post(configuration('customizations'), {
        locationId: location.id,
        techniqueId: technique.id,
      }).expect(201),
    );
    const path = configuration('dimensions/' + pair.id);
    await patch(path, {
      minWidth: '0.125000000001',
      maxWidth: '15',
      dimensionUnitId: centimeter.id,
      dimensionNotes: 'Pecho',
    }).expect(200);
    await get(
      configuration('dimensions?search=pecho&pageSize=5'),
      ctx.member.token,
    )
      .expect(200)
      .expect((response) => {
        expect(bodyOf<object>(response)).toMatchObject({
          total: 1,
          items: [
            {
              id: pair.id,
              minWidth: '0.125000000001',
              maxWidth: '15.000000000000',
              minHeight: null,
              dimensionUnit: { id: centimeter.id },
              dimensionNotes: 'Pecho',
            },
          ],
        });
      });
    await patch(path, { minWidth: null, maxWidth: null, dimensionUnitId: null })
      .expect(200)
      .expect((response) => {
        expect(bodyOf<object>(response)).toMatchObject({
          id: pair.id,
          minWidth: null,
          maxWidth: null,
          dimensionNotes: 'Pecho',
        });
      });
    const audit = ctx.db.getRepository(AuditLog);
    const logs = await audit.findBy({
      entityId: pair.id,
      action: 'PRODUCT_CUSTOMIZATION_DIMENSIONS_UPDATED',
    });
    expect(logs).toHaveLength(2);
  });

  it('rechaza límites invertidos o cero, unidades inválidas y escrituras fuera del ámbito', async () => {
    const location = await ctx.db
      .getRepository(CustomizationLocation)
      .save(master('Espalda'));
    const technique = await ctx.db
      .getRepository(PersonalizationTechnique)
      .save(master('DTF'));
    const pair = bodyOf<{ id: string }>(
      await post(configuration('customizations'), {
        locationId: location.id,
        techniqueId: technique.id,
      }).expect(201),
    );
    const path = configuration('dimensions/' + pair.id);
    await patch(path, {
      minHeight: '4',
      maxHeight: '2',
      dimensionUnitId: centimeter.id,
    }).expect(400);
    await patch(path, {
      maxHeight: '0',
      dimensionUnitId: centimeter.id,
    }).expect(400);
    await patch(path, { maxHeight: '4' }).expect(400);
    await patch(path, {
      maxHeight: '4',
      dimensionUnitId: (await unit('UD')).id,
    }).expect(400);
    const foreignUnit = await ctx.db.getRepository(UnitOfMeasure).save({
      ...master('VARA', ctx.foreignTenantId),
      symbol: 'var',
      dimension: UnitDimension.LENGTH,
      origin: UnitOrigin.COMPANY,
      conversionFactor: '1.1',
    });
    await patch(path, {
      maxWidth: '4',
      dimensionUnitId: foreignUnit.id,
    }).expect(400);
    await patch(path, { dimensionNotes: 'Cruce' }, ctx.foreign.token).expect(
      404,
    );
    await patch(path, { dimensionNotes: 'Lectura' }, ctx.member.token).expect(
      403,
    );
    await patch(configuration('dimensions/' + pair.id, otherProductId), {
      dimensionNotes: 'Otro',
    }).expect(404);
    await patch(configuration('customizations/' + pair.id + '/status'), {
      isActive: false,
    }).expect(200);
    await patch(path, { dimensionNotes: 'Histórico' }).expect(400);
  });
});
