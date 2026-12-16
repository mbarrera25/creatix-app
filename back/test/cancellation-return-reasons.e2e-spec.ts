import {
  CancellationReturnReasonPageDto,
  CancellationReturnReasonResponseDto,
} from '../src/modules/catalogs/cancellation-return-reason.dto';
import {
  CancellationReturnReason,
  CancellationReturnReasonType,
} from '../src/modules/catalogs/cancellation-return-reason.entity';
import { AuditLog } from '../src/modules/tenants/audit-log.entity';
import { AuditService } from '../src/modules/tenants/audit.service';
import { bodyOf, openCatalogTestContext } from './support/catalog-test-context';

const { CANCELLATION, RETURN } = CancellationReturnReasonType;
const base = { type: CANCELLATION, requiresObservations: false };

describe('Motivos de cancelación y devolución (PostgreSQL y API)', () => {
  let ctx: Awaited<ReturnType<typeof openCatalogTestContext>>;
  beforeAll(async () => {
    ctx = await openCatalogTestContext('cancellation-return-reasons');
  });
  afterAll(async () => {
    await ctx?.close();
  });

  it('crea y consulta ambos tipos con observaciones y códigos normalizados', async () => {
    for (const [type, requiresObservations] of [
      [CANCELLATION, true],
      [RETURN, false],
    ] as const) {
      const item = bodyOf<CancellationReturnReasonResponseDto>(
        await ctx
          .post({
            type,
            requiresObservations,
            code: ' reclamo\t libre ',
            name: ' Reclamo  libre ',
            description: '  Caso particular ',
          })
          .expect(201),
      );
      expect(item).toMatchObject({
        type,
        requiresObservations,
        tenantId: ctx.tenantId,
        code: 'RECLAMO LIBRE',
        name: 'Reclamo libre',
        description: 'Caso particular',
        isActive: true,
        isTypeLocked: false,
      });
      await ctx.find(item.id, ctx.member.token).expect(200, item);
    }
  });

  it('rechaza campos y tipos inválidos, incluidas las claves de protección enviadas por clientes', async () => {
    const valid = { ...base, name: 'Defecto', code: 'DEF' };
    for (const invalid of [
      { type: undefined },
      { type: null },
      { type: 'DEVOLUCION' },
      { requiresObservations: undefined },
      { requiresObservations: 'true' },
      { requiresObservations: null },
      { name: ' ' },
      { code: null },
      { code: 'A'.repeat(31) },
      { name: 'B'.repeat(101) },
      { description: 'C'.repeat(256) },
      { tenantId: ctx.tenantId },
      { isTypeLocked: true },
    ])
      await ctx.post({ ...valid, ...invalid }).expect(400);
    const { id } = bodyOf<CancellationReturnReasonResponseDto>(
      await ctx.post(valid).expect(201),
    );
    await ctx.patch(id, { type: null }).expect(400);
    await ctx.patch(id, { requiresObservations: null }).expect(400);
    await ctx.patch(id, { isTypeLocked: false }).expect(400);
    await ctx.list('?type=OTHER').expect(400);
    await ctx.list('?sort=type').expect(400);
    await ctx.list('?pageSize=11').expect(400);
  });

  it('aplica unicidad por tipo y empresa, incluso en inactivos y al reclasificar', async () => {
    const item = {
      ...base,
      name: 'Impago parcial',
      code: 'IMP',
      isActive: false,
    };
    const { id } = bodyOf<CancellationReturnReasonResponseDto>(
      await ctx.post(item).expect(201),
    );
    const other = bodyOf<CancellationReturnReasonResponseDto>(
      await ctx.post({ ...item, type: RETURN }).expect(201),
    );
    await ctx.post(item, ctx.foreign.token).expect(201);
    await ctx
      .post({ ...item, code: 'OTRO', name: ' IMPAGO  PARCIAL ' })
      .expect(409);
    await ctx.post({ ...item, code: ' imp ', name: 'Vencido' }).expect(409);
    await ctx.patch(other.id, { type: CANCELLATION }).expect(409);
    await ctx.patch(id, { type: RETURN }).expect(409);
    const outcomes = await Promise.all([
      ctx.post({ ...base, code: 'WH1', name: 'Concurrente' }),
      ctx.post({ ...base, code: 'WH2', name: 'CONCURRENTE' }),
    ]);
    expect(outcomes.map(({ status }) => status).sort()).toEqual([201, 409]);
  });

  it('combina tipo, estado y búsqueda en PostgreSQL, con orden e indicadores empresariales', async () => {
    await ctx.db.getRepository(CancellationReturnReason).insert(
      Array.from({ length: 26 }, (_, index) => {
        const number = String(index + 1).padStart(2, '0');
        return {
          tenantId: ctx.tenantId,
          code: `EVENTO-${number}`,
          name: `Evento ${number}`,
          type: index < 24 ? RETURN : CANCELLATION,
          isActive: index % 2 === 0,
        };
      }),
    );
    const all = bodyOf<CancellationReturnReasonPageDto>(
      await ctx.list().expect(200),
    );
    const filtered = bodyOf<CancellationReturnReasonPageDto>(
      await ctx
        .list('?type=RETURN&status=active&search=EVENTO&page=2&sort=-name')
        .expect(200),
    );
    expect(filtered).toMatchObject({
      stats: all.stats,
      page: 2,
      total: 12,
      totalPages: 2,
    });
    expect(filtered.items.map(({ code }) => code)).toEqual([
      'EVENTO-03',
      'EVENTO-01',
    ]);
    const last = bodyOf<CancellationReturnReasonPageDto>(
      await ctx
        .list('?type=CANCELLATION&status=inactive&search=evento-26&pageSize=20')
        .expect(200),
    );
    expect(last).toMatchObject({
      items: [{ code: 'EVENTO-26' }],
      total: 1,
      stats: all.stats,
    });
  });

  it('protege todos los endpoints con permisos y tenant activo', async () => {
    const { id } = bodyOf<CancellationReturnReasonResponseDto>(
      await ctx
        .post({ ...base, name: 'Cliente sin contacto', code: 'SC' })
        .expect(201),
    );
    await ctx.client.get(ctx.route).expect(401);
    await ctx.list('?type=CANCELLATION', ctx.member.token).expect(200);
    await ctx.list('', ctx.viewer.token).expect(403);
    await ctx
      .post({ ...base, name: 'Otro motivo', code: 'OTRO' }, ctx.member.token)
      .expect(403);
    await ctx.patch(id, { name: 'Cambio' }, ctx.member.token).expect(403);
    await ctx
      .patch(`${id}/status`, { isActive: false }, ctx.member.token)
      .expect(403);
    await ctx.find(id, ctx.foreign.token).expect(404);
    await ctx.patch(id, { type: RETURN }, ctx.foreign.token).expect(404);
    await ctx
      .patch(`${id}/status`, { isActive: false }, ctx.foreign.token)
      .expect(404);
    const other = bodyOf<CancellationReturnReasonPageDto>(
      await ctx.list('', ctx.foreign.token).expect(200),
    );
    expect(other).toMatchObject({
      items: [{ tenantId: ctx.foreignTenantId, code: 'IMP' }],
      stats: { total: 1, active: 0, inactive: 1 },
    });
  });

  it('audita las ediciones y el estado y revierte cambios si falla la auditoría', async () => {
    const definition = { ...base, name: 'Cambio de decisión', code: 'DEC' };
    const item = bodyOf<CancellationReturnReasonResponseDto>(
      await ctx.post(definition).expect(201),
    );
    const spy = jest
      .spyOn(ctx.app.get(AuditService), 'log')
      .mockRejectedValueOnce(new Error('Fallo de prueba'));
    try {
      await ctx
        .patch(item.id, { type: RETURN, requiresObservations: true })
        .expect(500);
      await ctx.find(item.id).expect(200, item);
    } finally {
      spy.mockRestore();
    }
    const changed = bodyOf<CancellationReturnReasonResponseDto>(
      await ctx
        .patch(item.id, {
          type: RETURN,
          requiresObservations: true,
          isActive: false,
        })
        .expect(200),
    );
    expect(changed).toMatchObject({
      id: item.id,
      type: RETURN,
      requiresObservations: true,
      isActive: false,
    });
    await ctx.patch(`${item.id}/status`, { isActive: false }).expect(200);
    await ctx.patch(`${item.id}/status`, { isActive: true }).expect(200);
    await ctx.client
      .delete(`${ctx.route}/${item.id}`)
      .auth(ctx.owner.token, { type: 'bearer' })
      .expect(404);
    const logs = await ctx.db.getRepository(AuditLog).findBy({
      tenantId: ctx.tenantId,
      entityId: item.id,
      entityType: 'CancellationReturnReason',
    });
    expect(logs).toHaveLength(4);
    expect(logs.every(({ actorUserId }) => actorUserId === ctx.owner.id)).toBe(
      true,
    );
    expect(
      Object.fromEntries(
        logs.map(({ action, metadata }) => [
          action,
          JSON.parse(metadata!) as unknown,
        ]),
      ),
    ).toEqual({
      CANCELLATION_RETURN_REASON_CREATED: {
        ...definition,
        description: null,
        isActive: true,
      },
      CANCELLATION_RETURN_REASON_UPDATED: {
        before: { type: CANCELLATION, requiresObservations: false },
        after: { type: RETURN, requiresObservations: true },
      },
      CANCELLATION_RETURN_REASON_DEACTIVATED: { before: true, after: false },
      CANCELLATION_RETURN_REASON_ACTIVATED: { before: false, after: true },
    });
  });

  it('bloquea el tipo de un motivo referenciado y conserva su edición y estado', async () => {
    const { id } = bodyOf<CancellationReturnReasonResponseDto>(
      await ctx
        .post({
          ...base,
          name: 'Histórico',
          code: 'HIST',
        })
        .expect(201),
    );
    const reference = (tenantId: string, type: CancellationReturnReasonType) =>
      ctx.db.query(
        'INSERT INTO cancellation_return_reason_uses ("tenantId", "reasonId", type) VALUES ($1, $2, $3)',
        [tenantId, id, type],
      );
    await expect(
      reference(ctx.foreignTenantId, CANCELLATION),
    ).rejects.toMatchObject({ driverError: { code: '23503' } });
    await expect(reference(ctx.tenantId, RETURN)).rejects.toMatchObject({
      driverError: { code: '23503' },
    });
    await reference(ctx.tenantId, CANCELLATION);
    await expect(
      ctx.db
        .getRepository(CancellationReturnReason)
        .update({ id }, { type: RETURN }),
    ).rejects.toMatchObject({ driverError: { code: '23503' } });
    expect(
      bodyOf<CancellationReturnReasonResponseDto>(
        await ctx.find(id).expect(200),
      ).isTypeLocked,
    ).toBe(true);
    const list = bodyOf<CancellationReturnReasonPageDto>(
      await ctx.list('?search=HIST').expect(200),
    );
    expect(list.items).toMatchObject([{ id, isTypeLocked: true }]);
    const conflict = bodyOf<{ code: string; currentType: string }>(
      await ctx
        .patch(id, { type: RETURN, requiresObservations: true })
        .expect(409),
    );
    expect(conflict).toMatchObject({
      code: 'REASON_TYPE_LOCKED',
      currentType: CANCELLATION,
    });
    const updated = bodyOf<CancellationReturnReasonResponseDto>(
      await ctx
        .patch(id, {
          type: CANCELLATION,
          requiresObservations: true,
        })
        .expect(200),
    );
    expect(updated).toMatchObject({
      id,
      type: CANCELLATION,
      requiresObservations: true,
      isTypeLocked: true,
    });
    await ctx.patch(`${id}/status`, { isActive: false }).expect(200);
    const inactive = bodyOf<CancellationReturnReasonResponseDto>(
      await ctx.find(id).expect(200),
    );
    expect(inactive).toMatchObject({
      id,
      isActive: false,
      isTypeLocked: true,
      type: CANCELLATION,
    });
    await expect(
      ctx.db.getRepository(CancellationReturnReason).delete({ id }),
    ).rejects.toMatchObject({ driverError: { code: '23503' } });
  });
});
