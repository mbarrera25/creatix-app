import request from 'supertest';
import { AuditLog } from '../src/modules/tenants/audit-log.entity';
import {
  CampaignPageDto,
  CampaignResponseDto,
} from '../src/modules/commercial/campaign.dto';
import { CampaignStatus } from '../src/modules/commercial/campaign.entity';
import {
  ClientAddressResponseDto,
  ClientContactResponseDto,
  ClientDeliveryOptionsResponseDto,
  ClientDetailResponseDto,
  ClientDuplicateMatchDto,
  ClientPageDto,
  ClientResponseDto,
} from '../src/modules/commercial/client.dto';
import { ClientDocumentType } from '../src/modules/commercial/client.entity';
import { ClientsService } from '../src/modules/commercial/clients.service';
import { bodyOf, openCatalogTestContext } from './support/catalog-test-context';

describe('Gestión comercial Ola 1 — Clientes, direcciones/contactos y campañas (PostgreSQL y API)', () => {
  let ctx: Awaited<ReturnType<typeof openCatalogTestContext>>;
  const clientsBase = '/api/tenants/active/clients';
  const campaignsBase = '/api/tenants/active/campaigns';

  beforeAll(async () => {
    ctx = await openCatalogTestContext('commercial-w1');
  });

  afterAll(async () => {
    await ctx?.close();
  });

  // ===== CREAT-40: Clientes =====

  it('CREAT-40: crea, busca, pagina, detecta duplicados sin bloquear homónimos y audita clientes', async () => {
    const server = ctx.app.getHttpServer();

    // Crear cliente con documento y WhatsApp (MEMBER tiene OPERATIONS_MANAGE)
    const valeria = bodyOf<ClientResponseDto>(
      await request(server)
        .post(clientsBase)
        .set('Authorization', `Bearer ${ctx.member.token}`)
        .send({
          fullName: '  Valeria   Mendoza  ',
          documentType: ClientDocumentType.V,
          documentNumber: '24.819.302',
          whatsapp: '+58 412 555 0192',
          email: 'Valeria@Correo.com',
          instagram: 'valemendoza',
          notes: 'Prefiere entrega en la tarde',
        })
        .expect(201),
    );

    expect(valeria).toMatchObject({
      tenantId: ctx.tenantId,
      fullName: 'Valeria Mendoza',
      documentType: ClientDocumentType.V,
      documentNumber: '24.819.302',
      documentDisplay: 'V-24.819.302',
      whatsapp: '+58 412 555 0192',
      email: 'valeria@correo.com',
      instagram: '@valemendoza',
      isActive: true,
      createdByUserId: ctx.member.id,
      updatedByUserId: ctx.member.id,
      ordersCount: 0,
    });

    // Crear cliente sin documento (documento opcional)
    const sofia = bodyOf<ClientResponseDto>(
      await request(server)
        .post(clientsBase)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          fullName: 'Sofía Delgado',
          whatsapp: '+58 424 712 4409',
        })
        .expect(201),
    );
    expect(sofia.documentType).toBeNull();
    expect(sofia.documentNumber).toBeNull();
    expect(sofia.documentDisplay).toBeNull();

    // Detección de posibles duplicados por documento, teléfono o nombre homónimo
    const dupCheck = bodyOf<ClientDuplicateMatchDto[]>(
      await request(server)
        .post(`${clientsBase}/check-duplicates`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          fullName: 'valeria mendoza',
          documentType: ClientDocumentType.V,
          documentNumber: '24819302',
          whatsapp: '584125550192',
        })
        .expect(201),
    );
    expect(dupCheck).toHaveLength(1);
    expect(dupCheck[0].id).toBe(valeria.id);
    expect(dupCheck[0].reasons).toEqual(
      expect.arrayContaining(['DOCUMENT', 'PHONE', 'NAME']),
    );

    // Crear homónimo permitido (sin bloquear) e informa possibleDuplicates
    const homonym = bodyOf<ClientResponseDto>(
      await request(server)
        .post(clientsBase)
        .set('Authorization', `Bearer ${ctx.admin.token}`)
        .send({
          fullName: 'Valeria Mendoza',
          whatsapp: '+58 414 999 0001',
        })
        .expect(201),
    );
    expect(homonym.id).not.toBe(valeria.id);
    expect(homonym.possibleDuplicates?.some((d) => d.id === valeria.id)).toBe(
      true,
    );

    // Búsqueda por nombre sin acentos, por documento y por teléfono/WhatsApp
    const byName = bodyOf<ClientPageDto>(
      await request(server)
        .get(`${clientsBase}?search=sofia`)
        .set('Authorization', `Bearer ${ctx.viewer.token}`)
        .expect(200),
    );
    expect(byName.items.map((i) => i.id)).toEqual([sofia.id]);

    const byDoc = bodyOf<ClientPageDto>(
      await request(server)
        .get(`${clientsBase}?search=24819302`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .expect(200),
    );
    expect(byDoc.items.map((i) => i.id)).toEqual([valeria.id]);

    const byPhone = bodyOf<ClientPageDto>(
      await request(server)
        .get(`${clientsBase}?search=4247124409`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .expect(200),
    );
    expect(byPhone.items.map((i) => i.id)).toEqual([sofia.id]);

    // Editar conserva createdByUserId inmutable y actualiza updatedByUserId
    const edited = bodyOf<ClientResponseDto>(
      await request(server)
        .patch(`${clientsBase}/${valeria.id}`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({ notes: 'Confirmar por WhatsApp' })
        .expect(200),
    );
    expect(edited.createdByUserId).toBe(ctx.member.id);
    expect(edited.updatedByUserId).toBe(ctx.owner.id);

    // Desactivar y filtrar por estado
    const deactivated = bodyOf<ClientResponseDto>(
      await request(server)
        .patch(`${clientsBase}/${homonym.id}/status`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({ isActive: false })
        .expect(200),
    );
    expect(deactivated.isActive).toBe(false);

    const inactivePage = bodyOf<ClientPageDto>(
      await request(server)
        .get(`${clientsBase}?status=inactive`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .expect(200),
    );
    expect(inactivePage.items.map((i) => i.id)).toEqual([homonym.id]);
    expect(inactivePage.stats).toMatchObject({
      total: 3,
      active: 2,
      inactive: 1,
    });

    // VIEWER no puede crear/editar/cambiar estado
    await request(server)
      .post(clientsBase)
      .set('Authorization', `Bearer ${ctx.viewer.token}`)
      .send({ fullName: 'Bloqueado Viewer' })
      .expect(403);

    // Aislamiento multi-tenant negativo
    await request(server)
      .get(`${clientsBase}/${valeria.id}`)
      .set('Authorization', `Bearer ${ctx.foreign.token}`)
      .expect(404);
    await request(server)
      .patch(`${clientsBase}/${valeria.id}`)
      .set('Authorization', `Bearer ${ctx.foreign.token}`)
      .send({ fullName: 'Intento externo' })
      .expect(404);
    const foreignDup = bodyOf<ClientDuplicateMatchDto[]>(
      await request(server)
        .post(`${clientsBase}/check-duplicates`)
        .set('Authorization', `Bearer ${ctx.foreign.token}`)
        .send({
          documentType: ClientDocumentType.V,
          documentNumber: '24819302',
        })
        .expect(201),
    );
    expect(foreignDup).toHaveLength(0);

    // Verificar auditoría CRX-010
    const audits = await ctx.db.getRepository(AuditLog).find({
      where: { tenantId: ctx.tenantId, entityId: valeria.id },
    });
    expect(audits.map((a) => a.action)).toEqual(
      expect.arrayContaining([
        'COMMERCIAL_CLIENT_CREATED',
        'COMMERCIAL_CLIENT_UPDATED',
      ]),
    );
  });

  // ===== CREAT-41: Direcciones y contactos + snapshot de entrega =====

  it('CREAT-41: gestiona múltiples direcciones/contactos con principal opcional y genera snapshot inmutable', async () => {
    const server = ctx.app.getHttpServer();

    const client = bodyOf<ClientResponseDto>(
      await request(server)
        .post(clientsBase)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          fullName: 'Carlos Rojas',
          whatsapp: '+58 414 230 8841',
        })
        .expect(201),
    );

    // Dirección 1 sin principal (principal es opcional)
    const addr1 = bodyOf<ClientAddressResponseDto>(
      await request(server)
        .post(`${clientsBase}/${client.id}/addresses`)
        .set('Authorization', `Bearer ${ctx.member.token}`)
        .send({
          label: 'Oficina',
          addressLine: 'Av. Francisco de Miranda, Piso 4',
          city: 'Caracas',
          isPrimary: false,
        })
        .expect(201),
    );
    expect(addr1.isPrimary).toBe(false);

    // Dirección 2 marcada como principal
    const addr2 = bodyOf<ClientAddressResponseDto>(
      await request(server)
        .post(`${clientsBase}/${client.id}/addresses`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          label: 'Casa (Delivery)',
          addressLine: 'Urb. Los Palos Grandes, Calle 3',
          reference: 'Frente a la plaza',
          city: 'Caracas',
          state: 'Miranda',
          deliveryNotes: 'Entregar después de las 2pm',
          isPrimary: true,
        })
        .expect(201),
    );
    expect(addr2.isPrimary).toBe(true);

    // Promover addr1 a principal reemplaza atómicamente a addr2
    const promoted = bodyOf<ClientAddressResponseDto>(
      await request(server)
        .patch(`${clientsBase}/${client.id}/addresses/${addr1.id}`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({ isPrimary: true })
        .expect(200),
    );
    expect(promoted.isPrimary).toBe(true);

    const allAddresses = bodyOf<ClientAddressResponseDto[]>(
      await request(server)
        .get(`${clientsBase}/${client.id}/addresses`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .expect(200),
    );
    expect(allAddresses.filter((a) => a.isPrimary).map((a) => a.id)).toEqual([
      addr1.id,
    ]);

    // Contactos múltiples con principal opcional
    const contact1 = bodyOf<ClientContactResponseDto>(
      await request(server)
        .post(`${clientsBase}/${client.id}/contacts`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          name: 'Camila Rojas',
          roleOrRelation: 'Hermana',
          whatsapp: '+58 414 555 8810',
          isPrimary: true,
        })
        .expect(201),
    );
    expect(contact1.isPrimary).toBe(true);

    // Opciones de entrega + snapshot
    const deliveryOptions = bodyOf<ClientDeliveryOptionsResponseDto>(
      await request(server)
        .get(`${clientsBase}/${client.id}/delivery-options`)
        .set('Authorization', `Bearer ${ctx.viewer.token}`)
        .expect(200),
    );
    expect(deliveryOptions.addresses).toHaveLength(2);
    expect(deliveryOptions.contacts).toHaveLength(1);
    expect(deliveryOptions.defaultSnapshot).toMatchObject({
      clientId: client.id,
      addressId: addr1.id,
      addressLabel: 'Oficina',
      contactId: contact1.id,
      contactName: 'Camila Rojas',
    });

    // Snapshot tomado explícitamente conserva datos aunque luego se edite o desactive la dirección
    const clientsService = ctx.app.get(ClientsService);
    const snapshot = await ctx.db.transaction((manager) =>
      clientsService.buildDeliverySnapshot(
        manager,
        ctx.tenantId,
        client.id,
        addr2.id,
        contact1.id,
      ),
    );
    expect(snapshot.addressLine).toBe('Urb. Los Palos Grandes, Calle 3');

    // Desactivar addr1 limpia isPrimary y no rompe snapshot ya capturado
    const deactivatedAddr = bodyOf<ClientAddressResponseDto>(
      await request(server)
        .patch(`${clientsBase}/${client.id}/addresses/${addr1.id}/status`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({ isActive: false })
        .expect(200),
    );
    expect(deactivatedAddr.isActive).toBe(false);
    expect(deactivatedAddr.isPrimary).toBe(false);
    expect(snapshot.addressLine).toBe('Urb. Los Palos Grandes, Calle 3');

    // No se puede marcar como principal una dirección inactiva
    await request(server)
      .patch(`${clientsBase}/${client.id}/addresses/${addr1.id}`)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({ isPrimary: true })
      .expect(400);

    // Ficha integral incluye direcciones y contactos
    const detail = bodyOf<ClientDetailResponseDto>(
      await request(server)
        .get(`${clientsBase}/${client.id}`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .expect(200),
    );
    expect(detail.addresses).toHaveLength(2);
    expect(detail.contacts).toHaveLength(1);

    // Aislamiento multi-tenant en subrecursos
    await request(server)
      .get(`${clientsBase}/${client.id}/addresses`)
      .set('Authorization', `Bearer ${ctx.foreign.token}`)
      .expect(404);
    await request(server)
      .post(`${clientsBase}/${client.id}/contacts`)
      .set('Authorization', `Bearer ${ctx.foreign.token}`)
      .send({ name: 'Externo' })
      .expect(404);
  });

  // ===== CREAT-42: Campañas comerciales =====

  it('CREAT-42: CRUD paginado de campañas, fechas, estados, unicidad por empresa y aislamiento', async () => {
    const server = ctx.app.getHttpServer();

    const shakira = bodyOf<CampaignResponseDto>(
      await request(server)
        .post(campaignsBase)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({
          name: '  Shakira 2027 ',
          description: 'Franelas, bandanas y gorras para el tour',
          startDate: '2026-12-01',
          endDate: '2027-02-20',
          status: CampaignStatus.ACTIVE,
        })
        .expect(201),
    );
    expect(shakira).toMatchObject({
      tenantId: ctx.tenantId,
      name: 'Shakira 2027',
      startDate: '2026-12-01',
      endDate: '2027-02-20',
      isPermanent: false,
      status: CampaignStatus.ACTIVE,
      ordersCount: 0,
      createdByUserId: ctx.owner.id,
    });

    // Campaña permanente sin fechas límite
    const general = bodyOf<CampaignResponseDto>(
      await request(server)
        .post(campaignsBase)
        .set('Authorization', `Bearer ${ctx.member.token}`)
        .send({
          name: 'Pedidos generales',
          isPermanent: true,
          status: CampaignStatus.ACTIVE,
        })
        .expect(201),
    );
    expect(general.isPermanent).toBe(true);
    expect(general.startDate).toBeNull();
    expect(general.endDate).toBeNull();

    // Campaña planificada
    const planned = bodyOf<CampaignResponseDto>(
      await request(server)
        .post(campaignsBase)
        .set('Authorization', `Bearer ${ctx.admin.token}`)
        .send({
          name: 'San Valentín 2027',
          startDate: '2027-01-10',
          endDate: '2027-02-14',
          status: CampaignStatus.PLANNED,
        })
        .expect(201),
    );
    expect(planned.status).toBe(CampaignStatus.PLANNED);

    // Validaciones negativas: nombre duplicado (409), fechas invertidas (400), permanente con fechas (400)
    await request(server)
      .post(campaignsBase)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({ name: 'shakira   2027' })
      .expect(409);

    await request(server)
      .post(campaignsBase)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({
        name: 'Fechas inválidas',
        startDate: '2027-03-10',
        endDate: '2027-03-01',
      })
      .expect(400);

    await request(server)
      .post(campaignsBase)
      .set('Authorization', `Bearer ${ctx.owner.token}`)
      .send({
        name: 'Permanente inválida',
        isPermanent: true,
        startDate: '2027-01-01',
      })
      .expect(400);

    // Otro tenant SÍ puede usar el mismo nombre sin conflicto
    await request(server)
      .post(campaignsBase)
      .set('Authorization', `Bearer ${ctx.foreign.token}`)
      .send({ name: 'Shakira 2027' })
      .expect(201);

    // Cambiar estado a FINISHED y verificar filtro selectableForOrder
    const finished = bodyOf<CampaignResponseDto>(
      await request(server)
        .patch(`${campaignsBase}/${shakira.id}/status`)
        .set('Authorization', `Bearer ${ctx.owner.token}`)
        .send({ status: CampaignStatus.FINISHED })
        .expect(200),
    );
    expect(finished.status).toBe(CampaignStatus.FINISHED);

    const selectable = bodyOf<CampaignPageDto>(
      await request(server)
        .get(`${campaignsBase}?selectableForOrder=true`)
        .set('Authorization', `Bearer ${ctx.viewer.token}`)
        .expect(200),
    );
    expect(selectable.items.map((c) => c.id)).toEqual(
      expect.arrayContaining([general.id, planned.id]),
    );
    expect(selectable.items.some((c) => c.id === shakira.id)).toBe(false);
    expect(selectable.stats).toMatchObject({
      total: 3,
      active: 1,
      planned: 1,
      finished: 1,
      inactive: 0,
    });

    // VIEWER no puede mutar campañas
    await request(server)
      .post(campaignsBase)
      .set('Authorization', `Bearer ${ctx.viewer.token}`)
      .send({ name: 'Bloqueada Viewer' })
      .expect(403);

    // Aislamiento multi-tenant negativo
    await request(server)
      .get(`${campaignsBase}/${shakira.id}`)
      .set('Authorization', `Bearer ${ctx.foreign.token}`)
      .expect(404);
    await request(server)
      .patch(`${campaignsBase}/${shakira.id}/status`)
      .set('Authorization', `Bearer ${ctx.foreign.token}`)
      .send({ status: CampaignStatus.INACTIVE })
      .expect(404);
  });
});
