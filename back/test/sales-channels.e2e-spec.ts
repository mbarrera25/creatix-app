import {
  SalesChannelPageDto,
  SalesChannelResponseDto,
} from '../src/modules/catalogs/sales-channel.dto';
import { SalesChannel } from '../src/modules/catalogs/sales-channel.entity';
import { AuditLog } from '../src/modules/tenants/audit-log.entity';
import { AuditService } from '../src/modules/tenants/audit.service';
import { bodyOf, openCatalogTestContext } from './support/catalog-test-context';

describe('Canales de venta (PostgreSQL y API)', () => {
  let ctx: Awaited<ReturnType<typeof openCatalogTestContext>>;
  beforeAll(async () => {
    ctx = await openCatalogTestContext('sales-channels');
  });
  afterAll(async () => {
    await ctx?.close();
  });

  it('crea activo y normalizado, consulta y edita el mismo UUID', async () => {
    const item = bodyOf<SalesChannelResponseDto>(
      await ctx
        .post({
          name: '  Tienda   física  ',
          code: ' tienda\t local ',
          description: '   Mostrador  ',
        })
        .expect(201),
    );
    expect(item).toMatchObject({
      tenantId: ctx.tenantId,
      name: 'Tienda física',
      code: 'TIENDA LOCAL',
      description: 'Mostrador',
      isActive: true,
    });
    await ctx.find(item.id, ctx.member.token).expect(200, item);
    const updated = bodyOf<SalesChannelResponseDto>(
      await ctx
        .patch(
          item.id,
          {
            name: 'Tienda principal',
            description: null,
          },
          ctx.admin.token,
        )
        .expect(200),
    );
    expect(updated).toMatchObject({
      id: item.id,
      code: 'TIENDA LOCAL',
      createdAt: item.createdAt,
      name: 'Tienda principal',
      description: null,
    });
  });

  it('valida obligatoriedad, longitudes, estado, UUID y orden', async () => {
    const valid = { code: 'WEB', name: 'Catálogo web' };
    for (const invalid of [
      { name: '' },
      { name: undefined },
      { code: ' \t ' },
      { code: undefined },
      { name: 'A'.repeat(101) },
      { code: 'B'.repeat(31) },
      { description: 'C'.repeat(256) },
      { description: 5 },
      { isActive: 'false' },
      { isActive: null },
      { tenantId: ctx.foreignTenantId },
    ])
      await ctx.post({ ...valid, ...invalid }).expect(400);
    const item = bodyOf<SalesChannelResponseDto>(
      await ctx
        .post({
          ...valid,
          code: 'A'.repeat(30),
          name: 'Ñ'.repeat(100),
          description: 'A'.repeat(255),
          isActive: false,
        })
        .expect(201),
    );
    expect(item).toMatchObject({ isActive: false });
    await ctx.patch(item.id, { name: null }).expect(400);
    await ctx.patch(`${item.id}/status`, { isActive: 1 }).expect(400);
    await ctx.find('sin-uuid').expect(400);
    await ctx.list('?sort=description').expect(400);
    await ctx.list('?pageSize=11').expect(400);
  });

  it('impone unicidad normalizada por empresa y conserva inactivos', async () => {
    const channel = {
      name: 'Feria regional',
      code: 'FER-REG',
      isActive: false,
    };
    const item = bodyOf<SalesChannelResponseDto>(
      await ctx.post(channel).expect(201),
    );
    await ctx.post(channel, ctx.foreign.token).expect(201);
    await ctx.post({ name: '  FERIA  Regional  ', code: 'OTRO' }).expect(409);
    await ctx.post({ name: 'Otro canal', code: ' fer-reg ' }).expect(409);
    const outcomes = await Promise.all([
      ctx.post({ name: 'WhatsApp', code: 'WA' }),
      ctx.post({ name: 'WHATSAPP', code: 'WA2' }),
    ]);
    expect(outcomes.map(({ status }) => status).sort()).toEqual([201, 409]);
    const other = bodyOf<SalesChannelResponseDto>(
      await ctx.post({ name: 'Referidos', code: 'REF' }).expect(201),
    );
    await ctx.patch(other.id, { code: item.code }).expect(409);
    await ctx.patch(other.id, { name: item.name }).expect(409);
  });

  it('pagina, ordena y combina filtros con indicadores globales', async () => {
    await ctx.db.getRepository(SalesChannel).insert(
      Array.from({ length: 24 }, (_, index) => {
        const number = String(index + 1).padStart(2, '0');
        return {
          tenantId: ctx.tenantId,
          name: `Evento ${number}`,
          code: `EVT-${number}`,
          isActive: index % 2 === 0,
        };
      }),
    );
    const all = bodyOf<SalesChannelPageDto>(await ctx.list().expect(200));
    const page = bodyOf<SalesChannelPageDto>(
      await ctx
        .list('?search=evento&status=active&page=2&sort=-name')
        .expect(200),
    );
    expect(page).toMatchObject({
      stats: all.stats,
      page: 2,
      total: 12,
      totalPages: 2,
      pageSize: 10,
    });
    expect(page.items.map(({ code }) => code)).toEqual(['EVT-03', 'EVT-01']);
    const code = bodyOf<SalesChannelPageDto>(
      await ctx.list('?search=evt-02&status=inactive&pageSize=50').expect(200),
    );
    expect(code).toMatchObject({
      total: 1,
      items: [{ code: 'EVT-02' }],
      stats: all.stats,
    });
  });

  it('protege permisos y aísla todas las operaciones de otra empresa', async () => {
    const item = bodyOf<SalesChannelResponseDto>(
      await ctx.post({ name: 'Contacto directo', code: 'CD' }).expect(201),
    );
    await ctx.client.get(ctx.route).expect(401);
    await ctx.list('', ctx.member.token).expect(200);
    await ctx.list('', ctx.viewer.token).expect(403);
    await ctx
      .post({ name: 'Lectura', code: 'LECT' }, ctx.member.token)
      .expect(403);
    await ctx.patch(item.id, { name: 'Cambio' }, ctx.member.token).expect(403);
    await ctx
      .patch(`${item.id}/status`, { isActive: false }, ctx.member.token)
      .expect(403);
    await ctx.find(item.id, ctx.foreign.token).expect(404);
    await ctx.patch(item.id, { name: 'Cambio' }, ctx.foreign.token).expect(404);
    await ctx
      .patch(`${item.id}/status`, { isActive: false }, ctx.foreign.token)
      .expect(404);
    const other = bodyOf<SalesChannelPageDto>(
      await ctx.list('', ctx.foreign.token).expect(200),
    );
    expect(other).toMatchObject({
      items: [{ tenantId: ctx.foreignTenantId, code: 'FER-REG' }],
      stats: { total: 1, active: 0, inactive: 1 },
    });
  });

  it('audita alta, edición y estados con rollback y conserva una referencia histórica', async () => {
    const item = bodyOf<SalesChannelResponseDto>(
      await ctx.post({ name: 'Evento comercial', code: 'EVENTO' }).expect(201),
    );
    const log = jest
      .spyOn(ctx.app.get(AuditService), 'log')
      .mockRejectedValueOnce(new Error('Fallo de prueba'));
    try {
      await ctx
        .patch(item.id, { description: 'Revertida', isActive: false })
        .expect(500);
      await ctx.find(item.id).expect(200, item);
    } finally {
      log.mockRestore();
    }
    const rollback = new Error('Revertir la tabla de prueba');
    await expect(
      ctx.db.transaction(async (manager) => {
        await manager.query(`
        CREATE TABLE sales_channel_test_reference (
          tenant_id uuid NOT NULL, channel_id uuid NOT NULL,
          FOREIGN KEY (tenant_id, channel_id) REFERENCES sales_channels ("tenantId", id)
        )
      `);
        await manager.query(
          'INSERT INTO sales_channel_test_reference VALUES ($1, $2)',
          [ctx.tenantId, item.id],
        );
        await manager.update(
          SalesChannel,
          { id: item.id },
          { isActive: false },
        );
        const retained: { channel_id: string }[] = await manager.query(
          'SELECT channel_id FROM sales_channel_test_reference',
        );
        expect(retained).toEqual([{ channel_id: item.id }]);
        await expect(
          manager.transaction(() =>
            manager.delete(SalesChannel, { id: item.id }),
          ),
        ).rejects.toMatchObject({ driverError: { code: '23503' } });
        throw rollback;
      }),
    ).rejects.toBe(rollback);
    await ctx
      .patch(item.id, { description: 'Origen en exposición', isActive: false })
      .expect(200);
    expect(
      bodyOf<SalesChannelResponseDto>(await ctx.find(item.id).expect(200))
        .isActive,
    ).toBe(false);
    await ctx.patch(`${item.id}/status`, { isActive: true }).expect(200);
    await ctx.client
      .delete(`${ctx.route}/${item.id}`)
      .auth(ctx.owner.token, { type: 'bearer' })
      .expect(404);
    const logs = await ctx.db.getRepository(AuditLog).findBy({
      tenantId: ctx.tenantId,
      entityId: item.id,
      entityType: 'SalesChannel',
    });
    expect(logs).toHaveLength(4);
    expect(logs.every(({ actorUserId }) => actorUserId === ctx.owner.id)).toBe(
      true,
    );
    expect(logs.map(({ action }) => action).sort()).toEqual([
      'SALES_CHANNEL_ACTIVATED',
      'SALES_CHANNEL_CREATED',
      'SALES_CHANNEL_DEACTIVATED',
      'SALES_CHANNEL_UPDATED',
    ]);
  });
});
