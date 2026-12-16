import { AddCatalogTemplates1747000000000 } from '../src/database/migrations/1747000000000-AddCatalogTemplates';
import {
  CatalogTemplate,
  CatalogTemplateItem,
  CatalogType,
  PlanItem,
  TenantTemplateApplication,
  TenantTemplateItemMapping,
} from '../src/modules/catalogs/templates/catalog-template.entity';
import {
  ProductAttribute,
  ProductAttributeType,
} from '../src/modules/catalogs/product-attribute.entity';
import { ProductAttributeValue } from '../src/modules/catalogs/product-attribute-value.entity';
import { ProductCategory } from '../src/modules/catalogs/product-category.entity';
import { SalesChannel } from '../src/modules/catalogs/sales-channel.entity';
import { AuditLog } from '../src/modules/tenants/audit-log.entity';
import { AuditService } from '../src/modules/tenants/audit.service';
import { bodyOf, openCatalogTestContext } from './support/catalog-test-context';

const T = CatalogType;
type Card = {
  id: string;
  code: string;
  state: string;
  catalogTypes: CatalogType[];
  version: number;
};
type List = { items: Card[]; stats: { applications: number } };
type Preview = {
  items: PlanItem[];
  newItems: number;
  pendingDependencies: PlanItem[];
};

describe('Plantillas empresariales (PostgreSQL y API)', () => {
  let ctx: Awaited<ReturnType<typeof openCatalogTestContext>>;
  let templates: Record<string, Card>;
  const catalog = (path: string) => `/api/tenants/active/catalogs/${path}`;
  const token = () => ctx.owner.token;
  const list = async (jwt = token()) =>
    bodyOf<List>(await ctx.list('', jwt).expect(200));
  const command = (
    code: string,
    operation: string,
    catalogs: CatalogType[],
    jwt = token(),
    version = 1,
  ) =>
    ctx.client
      .post(`${ctx.route}/${templates[code].id}/${operation}`)
      .auth(jwt, { type: 'bearer' })
      .send({ catalogs, version });
  const apply = async (
    code: string,
    catalogs: CatalogType[],
    jwt = token(),
    version = 1,
  ) =>
    bodyOf<TenantTemplateApplication>(
      await command(code, 'apply', catalogs, jwt, version).expect(201),
    );
  const preview = async (
    code: string,
    catalogs: CatalogType[],
    jwt = token(),
  ) =>
    bodyOf<Preview>(await command(code, 'preview', catalogs, jwt).expect(200));
  const history = (query = '', jwt = token()) =>
    ctx.client
      .get(catalog('catalog-template-applications') + query)
      .auth(jwt, { type: 'bearer' });
  const state = async (code: string, jwt = token()) =>
    (await list(jwt)).items.find((card) => card.code === code)?.state;

  beforeAll(async () => {
    ctx = await openCatalogTestContext('catalog-templates');
    templates = Object.fromEntries(
      (await list()).items.map((item) => [item.code, item]),
    );
  });

  afterAll(async () => {
    await ctx?.close();
  });

  it('carga cinco definiciones versionadas, opcionales e idempotentes', async () => {
    const repository = ctx.db.getRepository(CatalogTemplateItem);
    const before = await repository.find({
      order: { templateId: 'ASC', stableItemKey: 'ASC' },
    });

    await ctx.db.manager.transaction(async (manager) => {
      await new AddCatalogTemplates1747000000000().seed(manager.queryRunner!);
    });
    expect(
      await repository.find({
        order: { templateId: 'ASC', stableItemKey: 'ASC' },
      }),
    ).toEqual(before);
    expect(Object.keys(templates)).toHaveLength(5);
    expect(Object.values(templates).map(({ state }) => state)).toEqual(
      Array(5).fill('NOT_APPLIED'),
    );
    expect(
      await ctx.db.manager.countBy(TenantTemplateApplication, {
        tenantId: ctx.tenantId,
      }),
    ).toBe(0);
    expect(
      await ctx.db.manager.countBy(ProductCategory, { tenantId: ctx.tenantId }),
    ).toBe(0);
    for (const item of before.filter(({ dependencyKey }) => dependencyKey)) {
      const dependency = before.find(
        (candidate) =>
          candidate.templateId === item.templateId &&
          candidate.stableItemKey === item.dependencyKey,
      );
      expect(dependency?.processingOrder).toBeLessThan(item.processingOrder);
    }
    await ctx.find(templates.TEXTIL.id, ctx.member.token).expect(200);
    await ctx.find(templates.TEXTIL.id, ctx.viewer.token).expect(403);
    await command('TEXTIL', 'apply', [T.Categories], ctx.member.token).expect(
      403,
    );
    await command('TEXTIL', 'preview', [], token()).expect(400);
    await command('TEXTIL', 'apply', [T.Categories, T.Categories]).expect(400);
    await command('TEXTIL', 'preview', [T.Channels]).expect(400);
    await ctx.client
      .post(`${ctx.route}/${templates.TEXTIL.id}/apply`)
      .auth(token(), { type: 'bearer' })
      .send({
        version: 1,
        catalogs: [T.Categories],
        tenantId: ctx.foreignTenantId,
      })
      .expect(400);
  });

  it('previsualiza sin escribir y exige una dependencia seleccionada o ya disponible', async () => {
    const pending = await preview(
      'TEXTIL',
      [T.AttributeValues],
      ctx.member.token,
    );
    expect(pending.pendingDependencies).toHaveLength(6);
    expect(
      await ctx.db.manager.countBy(TenantTemplateItemMapping, {
        tenantId: ctx.tenantId,
      }),
    ).toBe(0);
    expect(
      await ctx.db.manager.countBy(TenantTemplateApplication, {
        tenantId: ctx.tenantId,
      }),
    ).toBe(0);

    const failed = await apply('TEXTIL', [T.AttributeValues]);
    expect(failed).toMatchObject({
      status: 'FAILED',
      createdItems: 0,
      totalItems: 6,
    });
    expect(await state('TEXTIL')).toBe('NOT_APPLIED');
    const partial = await apply('TEXTIL', [T.Attributes]);
    expect(partial).toMatchObject({ status: 'APPLIED', createdItems: 3 });
    expect(await state('TEXTIL')).toBe('PARTIAL');
    expect((await preview('TEXTIL', [T.AttributeValues])).newItems).toBe(6);

    const tallas = await ctx.db.manager.findOneByOrFail(ProductAttribute, {
      tenantId: ctx.tenantId,
      code: 'TALLA',
    });
    await ctx.db.manager.update(ProductAttribute, tallas.id, {
      isActive: false,
    });
    expect(
      (await preview('TEXTIL', [T.AttributeValues])).pendingDependencies,
    ).toHaveLength(6);
    await ctx.db.manager.update(ProductAttribute, tallas.id, {
      isActive: true,
    });
    expect(await apply('TEXTIL', [T.AttributeValues])).toMatchObject({
      createdItems: 6,
    });
    const values = await ctx.db.manager.find(ProductAttributeValue, {
      where: { tenantId: ctx.tenantId, attributeId: tallas.id },
      order: { displayOrder: 'ASC' },
    });
    expect(values.map(({ code }) => code)).toEqual([
      'XS',
      'S',
      'M',
      'L',
      'XL',
      'XXL',
    ]);
    await expect(
      ctx.db.manager.update(ProductAttribute, tallas.id, {
        type: ProductAttributeType.TEXT,
      }),
    ).rejects.toThrow();
  });

  it('completa las cinco plantillas, comparte identidades y conserva toda la configuración monetaria', async () => {
    const currencies = await ctx.db.query<{ id: string; code: string }[]>(
      "SELECT id, code FROM currencies WHERE code IN ('USD', 'VES')",
    );
    const ids = Object.fromEntries(
      currencies.map(({ id, code }) => [code, id]),
    );
    for (const id of Object.values(ids)) {
      await ctx.client
        .patch(catalog('currencies/' + id + '/status'))
        .auth(token(), { type: 'bearer' })
        .send({ enabled: true })
        .expect(204);
    }
    await ctx.client
      .patch(catalog('currencies/settings'))
      .auth(token(), { type: 'bearer' })
      .send({ baseCurrencyId: ids.USD, defaultCurrencyId: ids.VES })
      .expect(204);
    await ctx.client
      .patch(catalog('exchange-rates/settings'))
      .auth(token(), { type: 'bearer' })
      .send({ mode: 'MANUAL', pairs: ['USD/VES'] })
      .expect(204);
    await ctx.client
      .post(catalog('exchange-rates'))
      .auth(token(), { type: 'bearer' })
      .send({
        sourceCurrencyId: ids.USD,
        targetCurrencyId: ids.VES,
        provider: 'BCV',
        rate: '3.01',
        effectiveAt: '2026-01-02T12:00:00-04:00',
      })
      .expect(201);
    const snapshot = () =>
      ctx.db.query<object[]>(
        `
      SELECT (SELECT to_jsonb(t) FROM tenants t WHERE id = $1) AS tenant,
      (SELECT jsonb_agg(c ORDER BY c."currencyId") FROM tenant_currencies c WHERE "tenantId" = $1) AS currencies,
      (SELECT jsonb_agg(s) FROM exchange_rate_settings s WHERE "tenantId" = $1) AS settings,
      (SELECT jsonb_agg(r ORDER BY r.id) FROM tenant_exchange_rates r WHERE "tenantId" = $1) AS rates
    `,
        [ctx.tenantId],
      );
    const before = await snapshot();
    for (const code of [
      'TEXTIL',
      'SUBLIMACION',
      'PAPELERIA',
      'ARTESANAL',
      'GENERAL',
    ]) {
      expect(await apply(code, templates[code].catalogTypes)).toMatchObject({
        status: 'APPLIED',
        conflictingItems: 0,
      });
      expect(await state(code)).toBe('COMPLETE');
    }
    expect(await snapshot()).toEqual(before);
    const only = await ctx.db.manager.findBy(TenantTemplateItemMapping, {
      tenantId: ctx.tenantId,
      stableItemKey: 'UNITS:UD',
    });
    expect(only).toHaveLength(1);
    const [unit] = await ctx.db.query<{ origin: string }[]>(
      'SELECT origin FROM units_of_measure WHERE id = $1',
      [only[0].targetRecordId],
    );
    expect(unit.origin).toBe('STANDARD');
    expect(
      await ctx.db.manager.countBy(ProductCategory, {
        tenantId: ctx.tenantId,
        code: 'LLAVEROS',
      }),
    ).toBe(1);
    expect(
      await ctx.db.manager.countBy(ProductAttribute, {
        tenantId: ctx.tenantId,
        code: 'COLOR',
      }),
    ).toBe(1);
    const capacity = await ctx.db.manager.findOneByOrFail(ProductAttribute, {
      tenantId: ctx.tenantId,
      code: 'CAPACIDAD',
    });
    expect(capacity.unitOfMeasureId).toBe(
      (
        await ctx.db.manager.findOneByOrFail(TenantTemplateItemMapping, {
          tenantId: ctx.tenantId,
          stableItemKey: 'UNITS:ML',
        })
      ).targetRecordId,
    );

    const garment = await ctx.db.manager.findOneByOrFail(ProductCategory, {
      tenantId: ctx.tenantId,
      code: 'FRANELAS',
    });
    await ctx.db.manager.update(ProductCategory, garment.id, {
      name: 'Franelas premium',
      code: 'FR-PREM',
      isActive: false,
    });
    expect(await apply('TEXTIL', templates.TEXTIL.catalogTypes)).toMatchObject({
      status: 'NO_CHANGES',
      createdItems: 0,
    });
    expect(
      await ctx.db.manager.findOneBy(ProductCategory, { id: garment.id }),
    ).toMatchObject({
      name: 'Franelas premium',
      code: 'FR-PREM',
      isActive: false,
    });
  });

  it('conserva coincidencias manuales e inactivos, omite colisiones ambiguas y aísla el historial', async () => {
    const [manual] = await ctx.db.manager.save(SalesChannel, [
      {
        tenantId: ctx.foreignTenantId,
        code: 'WHATSAPP',
        name: 'WhatsApp',
        isActive: false,
        description: 'Privado',
      },
      { tenantId: ctx.foreignTenantId, code: 'INSTAGRAM', name: 'Red social' },
      { tenantId: ctx.foreignTenantId, code: 'RED', name: 'Instagram' },
    ]);
    const result = await apply('GENERAL', [T.Channels], ctx.foreign.token);
    expect(result).toMatchObject({
      status: 'APPLIED_WITH_CONFLICTS',
      createdItems: 5,
      skippedItems: 1,
      conflictingItems: 1,
    });
    expect(
      await ctx.db.manager.findOneBy(SalesChannel, { id: manual.id }),
    ).toMatchObject({ isActive: false, description: 'Privado' });
    expect(
      await ctx.db.manager.findOneBy(TenantTemplateItemMapping, {
        tenantId: ctx.foreignTenantId,
        stableItemKey: 'SALES_CHANNELS:WHATSAPP',
      }),
    ).toMatchObject({ targetRecordId: manual.id });
    await history('/' + result.id).expect(404);
    await history('/' + result.id, ctx.foreign.token).expect(200);
    expect(
      (await preview('GENERAL', [T.Channels])).items.find(
        ({ name }) => name === 'Instagram',
      )?.status,
    ).toBe('PROVISIONED');
    const page = bodyOf<{
      items: unknown[];
      total: number;
      totalPages: number;
    }>(await history('?pageSize=5&search=owner').expect(200));
    expect(page.items).toHaveLength(5);
    expect(page.total).toBeGreaterThan(5);
    expect(page.totalPages).toBeGreaterThan(1);
    await history('?pageSize=15').expect(400);
    await history('?from=2026-12-20&to=2026-12-19').expect(400);
    expect(
      bodyOf<{ total: number }>(
        await history('?status=FAILED&search=textil').expect(200),
      ).total,
    ).toBe(1);
    expect(
      bodyOf<{ total: number }>(await history('?to=2001-01-01').expect(200))
        .total,
    ).toBe(0);
    await history('', ctx.viewer.token).expect(403);
  });

  it('revierte creaciones y su auditoría, registra el fallo y serializa dos aplicaciones simultáneas', async () => {
    const audit = ctx.app.get<AuditService>(AuditService);
    const original = audit.log.bind(audit) as AuditService['log'];
    let writes = 0;
    const spy = jest.spyOn(audit, 'log').mockImplementation(async (...args) => {
      if (args[2] === 'PRODUCT_CATEGORY_CREATED' && ++writes === 2)
        throw new Error('Fallo controlado de auditoría');
      await original(...args);
    });
    let failed: TenantTemplateApplication;
    try {
      failed = await apply('PAPELERIA', [T.Categories], ctx.foreign.token);
    } finally {
      spy.mockRestore();
    }
    expect(failed).toMatchObject({ status: 'FAILED', createdItems: 0 });
    expect(
      failed.resultDetail.items.every(({ status }) => status === 'ROLLED_BACK'),
    ).toBe(true);
    expect(
      await ctx.db.manager.countBy(ProductCategory, {
        tenantId: ctx.foreignTenantId,
      }),
    ).toBe(0);
    expect(
      await ctx.db.manager.countBy(TenantTemplateItemMapping, {
        applicationId: failed.id,
      }),
    ).toBe(0);
    expect(
      await ctx.db.manager.countBy(AuditLog, {
        tenantId: ctx.foreignTenantId,
        action: 'PRODUCT_CATEGORY_CREATED',
      }),
    ).toBe(0);
    expect(
      await ctx.db.manager.countBy(AuditLog, {
        entityId: failed.id,
        action: 'CATALOG_TEMPLATE_APPLICATION',
      }),
    ).toBe(1);
    const results = await Promise.all([
      apply('PAPELERIA', [T.Categories], ctx.foreign.token),
      apply('PAPELERIA', [T.Categories], ctx.foreign.token),
    ]);
    expect(results.map(({ createdItems }) => createdItems).sort()).toEqual([
      0, 5,
    ]);
    expect(
      await ctx.db.manager.countBy(ProductCategory, {
        tenantId: ctx.foreignTenantId,
      }),
    ).toBe(5);
    const creation = results.find(({ createdItems }) => createdItems)!;
    const logs = await ctx.db.manager.findBy(AuditLog, {
      tenantId: ctx.foreignTenantId,
      action: 'PRODUCT_CATEGORY_CREATED',
    });
    expect(logs).toHaveLength(5);
    expect(
      logs.every(
        ({ metadata }) =>
          (JSON.parse(metadata ?? '{}') as { templateApplicationId?: string })
            .templateApplicationId === creation.id,
      ),
    ).toBe(true);
  });

  it('conserva el intento fallido cuando la auditoría de la ejecución falla', async () => {
    const audit = ctx.app.get<AuditService>(AuditService);
    const original = audit.log.bind(audit) as AuditService['log'];
    const spy = jest.spyOn(audit, 'log').mockImplementation(async (...args) => {
      if (args[2] === 'CATALOG_TEMPLATE_APPLICATION')
        throw new Error('Auditoría no disponible');
      await original(...args);
    });
    try {
      const failed = await apply(
        'ARTESANAL',
        [T.Techniques],
        ctx.foreign.token,
      );
      expect(failed).toMatchObject({ status: 'FAILED', createdItems: 0 });
      expect(
        await ctx.db.manager.countBy(TenantTemplateItemMapping, {
          applicationId: failed.id,
        }),
      ).toBe(0);
      expect(
        await ctx.db.manager.countBy(AuditLog, {
          tenantId: ctx.foreignTenantId,
          action: 'PERSONALIZATION_TECHNIQUE_CREATED',
        }),
      ).toBe(0);
      await history('/' + failed.id, ctx.foreign.token).expect(200);
    } finally {
      spy.mockRestore();
    }
  });

  it('detecta una revisión con elementos nuevos y rechaza la versión anterior al confirmar', async () => {
    const id = templates.TEXTIL.id;
    const template = await ctx.db.manager.findOneByOrFail(CatalogTemplate, {
      id,
      version: 1,
    });
    await ctx.db.manager.insert(CatalogTemplate, { ...template, version: 2 });
    try {
      const items = await ctx.db.manager.findBy(CatalogTemplateItem, {
        templateId: id,
        templateVersion: 1,
      });
      await ctx.db.manager.transaction(async (manager) => {
        await manager.insert(
          CatalogTemplateItem,
          items.map((item) => ({ ...item, templateVersion: 2 })),
        );
        await manager.insert(CatalogTemplateItem, {
          templateId: id,
          templateVersion: 2,
          catalogType: T.Categories,
          stableItemKey: 'CATEGORIES:BUFANDAS',
          itemData: { name: 'Bufandas', code: 'BUFANDAS', parentId: null },
          processingOrder: 10,
        });
      });
      expect(await state('TEXTIL')).toBe('UPDATE_AVAILABLE');
      await command('TEXTIL', 'apply', [T.Categories]).expect(409);
      expect(await apply('TEXTIL', [T.Categories], token(), 2)).toMatchObject({
        createdItems: 1,
        templateVersion: 2,
      });
      expect(await state('TEXTIL')).toBe('COMPLETE');
    } finally {
      await ctx.db.manager.delete(TenantTemplateItemMapping, {
        tenantId: ctx.tenantId,
        stableItemKey: 'CATEGORIES:BUFANDAS',
      });
      await ctx.db.manager.delete(TenantTemplateApplication, {
        tenantId: ctx.tenantId,
        templateId: id,
        templateVersion: 2,
      });
      await ctx.db.manager.delete(CatalogTemplate, { id, version: 2 });
    }
  });
});
