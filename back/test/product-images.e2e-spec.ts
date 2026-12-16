import sharp from 'sharp';
import {
  UnitOfMeasure,
  UnitOrigin,
} from '../src/modules/catalogs/unit-of-measure.entity';
import { ProductImage } from '../src/modules/products/product-image.entity';
import { AuditLog } from '../src/modules/tenants/audit-log.entity';
import { bodyOf, openCatalogTestContext } from './support/catalog-test-context';

describe('Imágenes de producto (PostgreSQL y API)', () => {
  let ctx: Awaited<ReturnType<typeof openCatalogTestContext>>;
  let product: { id: string; defaultVariantId: string };
  let otherProduct: { id: string; defaultVariantId: string };
  let png: Buffer;
  let path: string;

  const get = (url: string, token = ctx.owner.token) =>
    ctx.client.get(url).auth(token, { type: 'bearer' });
  const patch = (url: string, fields: object, token = ctx.owner.token) =>
    ctx.client.patch(url).auth(token, { type: 'bearer' }).send(fields);
  const upload = (
    name: string,
    options: {
      file?: Buffer;
      variantId?: string;
      order?: number;
      primary?: boolean;
      token?: string;
    } = {},
  ) => {
    const request = ctx.client
      .post(path)
      .auth(options.token ?? ctx.owner.token, { type: 'bearer' })
      .field('name', name)
      .field('displayOrder', String(options.order ?? 1))
      .field('isPrimary', String(options.primary ?? false));
    if (options.variantId) request.field('variantId', options.variantId);
    return request.attach('file', options.file ?? png, {
      filename: 'imagen.png',
      contentType: 'image/png',
    });
  };

  beforeAll(async () => {
    ctx = await openCatalogTestContext('products');
    const unit = await ctx.db
      .getRepository(UnitOfMeasure)
      .findOneByOrFail({ code: 'UD', origin: UnitOrigin.STANDARD });
    const create = async (code: string) =>
      bodyOf<typeof product>(
        await ctx
          .post({
            code,
            name: code,
            type: 'BASE',
            inventoryControl: 'NONE',
            supplyPreference: 'ON_DEMAND',
            baseUnitId: unit.id,
          })
          .expect(201),
      );
    product = await create('IMAGEN-A');
    otherProduct = await create('IMAGEN-B');
    path = ctx.route + '/' + product.id + '/images';
    png = await sharp({
      create: { width: 24, height: 12, channels: 4, background: '#765fe3' },
    })
      .png()
      .withMetadata({ orientation: 6 })
      .toBuffer();
  });

  afterAll(async () => {
    await ctx?.close();
  });

  it('normaliza orientación, retira metadatos y protege original y miniatura por rol y ámbito', async () => {
    const row = bodyOf<{ id: string }>(
      await upload('  Foto inicial  ').expect(201),
    );
    await get(path + '?search=foto&pageSize=5', ctx.member.token)
      .expect(200)
      .expect((response) => {
        const data = bodyOf<{ items: Record<string, unknown>[] }>(response);
        expect(data).toMatchObject({
          total: 1,
          items: [{ id: row.id, name: 'Foto inicial', width: 12, height: 24 }],
        });
        expect(data.items[0]).not.toHaveProperty('content');
        expect(data.items[0]).not.toHaveProperty('preview');
      });
    const bytes = await get(path + '/' + row.id + '/content', ctx.member.token)
      .expect(200)
      .expect('Content-Type', /image\/webp/)
      .expect('Cache-Control', 'private, no-store')
      .expect('X-Content-Type-Options', 'nosniff')
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => callback(null, Buffer.concat(chunks)));
      });
    expect(await sharp(bodyOf<Buffer>(bytes)).metadata()).toMatchObject({
      format: 'webp',
      width: 12,
      height: 24,
    });
    expect(
      (await sharp(bodyOf<Buffer>(bytes)).metadata()).exif,
    ).toBeUndefined();
    await get(path + '/' + row.id + '/preview', ctx.member.token).expect(200);
    await get(path + '/' + row.id + '/preview', ctx.viewer.token).expect(403);
    await get(path + '/' + row.id + '/content', ctx.foreign.token).expect(404);
    await get(
      ctx.route + '/' + otherProduct.id + '/images/' + row.id + '/content',
    ).expect(404);
    await upload('Lectura', { token: ctx.member.token }).expect(403);
    await patch(
      path + '/' + row.id,
      { name: 'Cambiar', displayOrder: 1, isPrimary: false },
      ctx.member.token,
    ).expect(403);
  });

  it('rechaza archivos activos, falsificados, corruptos, excesivos y variantes ajenas', async () => {
    await upload('SVG', {
      file: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
    }).expect(400);
    await upload('Falso', {
      file: Buffer.from('esto no es una imagen'),
    }).expect(400);
    await upload('Truncado', {
      file: png.subarray(0, Math.floor(png.length / 2)),
    }).expect(400);
    await upload('Supera tamaño', {
      file: Buffer.alloc(5 * 1024 * 1024 + 1),
    }).expect(413);
    const dimensions = await sharp({
      create: { width: 4100, height: 4100, channels: 3, background: '#fff' },
    })
      .png()
      .toBuffer();
    await upload('Supera píxeles', { file: dimensions }).expect(400);
    await upload('Variante ajena', {
      variantId: otherProduct.defaultVariantId,
    }).expect(400);
  });

  it('mantiene una principal por ámbito con concurrencia y resuelve la portada por orden y fallback', async () => {
    const responses = await Promise.all([
      upload('Concurrencia A', { primary: true, order: 30 }),
      upload('Concurrencia B', { primary: true, order: 20 }),
    ]);
    expect(responses.map(({ status }) => status)).toEqual([201, 201]);
    const list = bodyOf<{ total: number; items: { id: string }[] }>(
      await get(
        path + '?kind=primary&scope=product&search=concurrencia',
      ).expect(200),
    );
    expect(list.total).toBe(1);
    const imageId = list.items[0].id;
    const variantUrl = path + '/cover?variantId=' + product.defaultVariantId;
    await get(variantUrl)
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          image: { id: imageId },
          source: 'product',
        });
      });
    await get(
      path + '/cover?variantId=' + otherProduct.defaultVariantId,
    ).expect(404);
    const later = bodyOf<{ id: string }>(
      await upload('Variante secundaria', {
        variantId: product.defaultVariantId,
        order: 4,
      }).expect(201),
    );
    const earlier = bodyOf<{ id: string }>(
      await upload('Variante prioritaria', {
        variantId: product.defaultVariantId,
        order: 2,
      }).expect(201),
    );
    await get(variantUrl)
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          image: { id: earlier.id },
          source: 'variant',
        });
      });
    await patch(path + '/' + later.id, {
      name: 'Nueva principal',
      displayOrder: 4,
      isPrimary: true,
    }).expect(200);
    await get(variantUrl)
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          image: { id: later.id },
          source: 'variant',
        });
      });
    await ctx.client
      .delete(path + '/' + later.id)
      .auth(ctx.owner.token, { type: 'bearer' })
      .expect(204);
    await get(path + '/' + later.id + '/content').expect(404);
    await get(variantUrl)
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          image: { id: earlier.id },
          source: 'variant',
        });
      });
    const removed = await ctx.db.getRepository(ProductImage).findOneOrFail({
      where: { id: later.id },
      select: { id: true, content: true, preview: true, removedAt: true },
    });
    expect(removed).toMatchObject({ content: null, preview: null });
    expect(removed.removedAt).toBeInstanceOf(Date);
    const logs = await ctx.db
      .getRepository(AuditLog)
      .findBy({ entityId: later.id });
    expect(logs.map(({ action }) => action)).toEqual(
      expect.arrayContaining([
        'PRODUCT_IMAGE_CREATED',
        'PRODUCT_IMAGE_UPDATED',
        'PRODUCT_IMAGE_REMOVED',
      ]),
    );
  });
});
