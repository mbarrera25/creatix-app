import request from 'supertest';
import {
  SupplierContactResponseDto,
  SupplierDetailResponseDto,
  SupplierDuplicateMatchDto,
  SupplierPageDto,
  SupplierResponseDto,
} from '../src/modules/purchasing/supplier.dto';
import {
  SupplierDocumentType,
  SupplierPersonType,
} from '../src/modules/purchasing/supplier.entity';
import { AuditLog } from '../src/modules/tenants/audit-log.entity';
import { bodyOf, openCatalogTestContext } from './support/catalog-test-context';

describe('Sprint 6 Ola 1 — Proveedores y contactos (CREAT-55, CREAT-56)', () => {
  let ctx: Awaited<ReturnType<typeof openCatalogTestContext>>;
  const base = '/api/tenants/active/suppliers';

  beforeAll(async () => {
    ctx = await openCatalogTestContext('purchasing-w1');
  });

  afterAll(async () => {
    if (ctx) await ctx.close();
  });

  it('CREAT-55: CRUD paginado (5/10/20/50), filtros, documento opcional, duplicados no bloqueantes, permisos y aislamiento', async () => {
    const server = ctx.app.getHttpServer();

    // 1. Proveedor jurídico con documento
    const legal = bodyOf<SupplierResponseDto>(
      await request(server)
        .post(base)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          personType: SupplierPersonType.LEGAL,
          name: 'Textiles Caracas C.A.',
          documentType: SupplierDocumentType.J,
          documentNumber: '40291834-2',
          phone: '+58 212 555 0100',
          whatsapp: '+58 412 882 1904',
          email: 'ventas@textilescaracas.test',
          address: 'Av. Bolívar, Caracas',
          notes: 'Despacho los martes y jueves',
        })
        .expect(201),
    );
    expect(legal.personType).toBe(SupplierPersonType.LEGAL);
    expect(legal.documentDisplay).toBe('J-40291834-2');
    expect(legal.isActive).toBe(true);
    expect(legal.purchasesCount).toBe(0);
    expect(legal.pendingBalancesByCurrency).toEqual([]);

    // 2. Proveedor natural SIN documento (documento opcional)
    const natural = bodyOf<SupplierResponseDto>(
      await request(server)
        .post(base)
        .set('Authorization', `Bearer ${ctx.member.token}`)
        .send({
          personType: SupplierPersonType.NATURAL,
          name: 'José Pérez Sublimación',
          whatsapp: '+58 414 700 1122',
        })
        .expect(201),
    );
    expect(natural.personType).toBe(SupplierPersonType.NATURAL);
    expect(natural.documentNumber).toBeNull();
    expect(natural.documentDisplay).toBeNull();

    // 3. Advertencia de duplicados por documento, teléfono y nombre (no bloquea alta)
    const dupMatches = bodyOf<SupplierDuplicateMatchDto[]>(
      await request(server)
        .post(`${base}/check-duplicates`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          documentType: SupplierDocumentType.J,
          documentNumber: '402918342',
          whatsapp: '584128821904',
          name: 'textiles caracas c.a.',
        })
        .expect(200),
    );
    expect(dupMatches).toHaveLength(1);
    expect(dupMatches[0].id).toBe(legal.id);
    expect(dupMatches[0].reasons).toEqual(
      expect.arrayContaining(['DOCUMENT', 'PHONE', 'NAME']),
    );

    // 4. Permite crear homónimo pese a advertencia y desactivar sin borrar historial
    const homonym = bodyOf<SupplierResponseDto>(
      await request(server)
        .post(base)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          personType: SupplierPersonType.NATURAL,
          name: 'José Pérez Sublimación',
        })
        .expect(201),
    );

    await request(server)
      .patch(`${base}/${homonym.id}/status`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({ isActive: false })
      .expect(200);

    // 5. Búsqueda sin acentos + filtro personType + filtro status + pageSize 5
    const filtered = bodyOf<SupplierPageDto>(
      await request(server)
        .get(base)
        .query({
          page: 1,
          pageSize: 5,
          search: 'jose perez',
          personType: SupplierPersonType.NATURAL,
          status: 'active',
        })
        .set('Authorization', `Bearer ${ctx.viewer.token}`)
        .expect(200),
    );
    expect(filtered.items.map((i) => i.id)).toEqual([natural.id]);
    expect(filtered.pageSize).toBe(5);
    expect(filtered.stats).toMatchObject({
      total: 3,
      active: 2,
      inactive: 1,
      legal: 1,
      natural: 2,
    });

    // 6. Edición de proveedor
    const updated = bodyOf<SupplierResponseDto>(
      await request(server)
        .patch(`${base}/${legal.id}`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({ notes: 'Crédito 15 días en USD' })
        .expect(200),
    );
    expect(updated.notes).toBe('Crédito 15 días en USD');

    // 7. VIEWER bloqueado para mutaciones (403)
    await request(server)
      .post(base)
      .set('Authorization', `Bearer ${ctx.viewer.token}`)
      .send({ name: 'Proveedor Bloqueado' })
      .expect(403);

    // 8. Aislamiento cross-tenant (404 / vacío)
    await request(server)
      .get(`${base}/${legal.id}`)
      .set('Authorization', `Bearer ${ctx.foreign.token}`)
      .expect(404);
    await request(server)
      .patch(`${base}/${legal.id}`)
      .set('Authorization', `Bearer ${ctx.foreign.token}`)
      .send({ name: 'Hack' })
      .expect(404);
    const foreignDup = bodyOf<SupplierDuplicateMatchDto[]>(
      await request(server)
        .post(`${base}/check-duplicates`)
        .set('Authorization', `Bearer ${ctx.foreign.token}`)
        .send({
          documentType: SupplierDocumentType.J,
          documentNumber: '40291834-2',
        })
        .expect(200),
    );
    expect(foreignDup).toHaveLength(0);

    // 9. Auditoría CRX-010
    const audits = await ctx.db.getRepository(AuditLog).find({
      where: { tenantId: ctx.tenantId, entityId: legal.id },
    });
    expect(audits.map((a) => a.action)).toEqual(
      expect.arrayContaining([
        'PURCHASING_SUPPLIER_CREATED',
        'PURCHASING_SUPPLIER_UPDATED',
      ]),
    );
  });

  it('CREAT-56: gestiona múltiples contactos por proveedor, principal opcional único, desactivación y aislamiento', async () => {
    const server = ctx.app.getHttpServer();

    const supplier = bodyOf<SupplierResponseDto>(
      await request(server)
        .post(base)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          personType: SupplierPersonType.LEGAL,
          name: 'DTF Express Venezuela',
        })
        .expect(201),
    );

    // Contacto 1 sin principal (principal es opcional)
    const c1 = bodyOf<SupplierContactResponseDto>(
      await request(server)
        .post(`${base}/${supplier.id}/contacts`)
        .set('Authorization', `Bearer ${ctx.member.token}`)
        .send({
          name: 'Andrea Rojas',
          roleOrDepartment: 'Ventas',
          whatsapp: '+58 412 111 2233',
          email: 'andrea@dtfexpress.test',
          isPrimary: false,
        })
        .expect(201),
    );
    expect(c1.isPrimary).toBe(false);

    // Contacto 2 principal
    const c2 = bodyOf<SupplierContactResponseDto>(
      await request(server)
        .post(`${base}/${supplier.id}/contacts`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          name: 'Luis Gómez',
          roleOrDepartment: 'Despacho',
          phone: '+58 212 333 4455',
          isPrimary: true,
        })
        .expect(201),
    );
    expect(c2.isPrimary).toBe(true);

    // Promover Contacto 1 a principal desmarca automáticamente a Contacto 2
    await request(server)
      .patch(`${base}/${supplier.id}/contacts/${c1.id}`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({ isPrimary: true })
      .expect(200);

    const detail = bodyOf<SupplierDetailResponseDto>(
      await request(server)
        .get(`${base}/${supplier.id}`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .expect(200),
    );
    expect(detail.contactsCount).toBe(2);
    expect(detail.primaryContactName).toBe('Andrea Rojas');
    expect(detail.contacts.find((c) => c.id === c1.id)?.isPrimary).toBe(true);
    expect(detail.contacts.find((c) => c.id === c2.id)?.isPrimary).toBe(false);

    // Desactivar Contacto 1 quita principal y preserva el registro
    const deactivated = bodyOf<SupplierContactResponseDto>(
      await request(server)
        .patch(`${base}/${supplier.id}/contacts/${c1.id}/status`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({ isActive: false })
        .expect(200),
    );
    expect(deactivated.isActive).toBe(false);
    expect(deactivated.isPrimary).toBe(false);

    // No permite marcar como principal un contacto inactivo (400)
    await request(server)
      .patch(`${base}/${supplier.id}/contacts/${c1.id}`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({ isPrimary: true })
      .expect(400);

    // Aislamiento cross-tenant en contactos (404)
    await request(server)
      .get(`${base}/${supplier.id}/contacts`)
      .set('Authorization', `Bearer ${ctx.foreign.token}`)
      .expect(404);
    await request(server)
      .post(`${base}/${supplier.id}/contacts`)
      .set('Authorization', `Bearer ${ctx.foreign.token}`)
      .send({ name: 'Externo' })
      .expect(404);
  });
});
