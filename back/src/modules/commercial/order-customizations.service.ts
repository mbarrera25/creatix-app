import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In, IsNull } from 'typeorm';
import { CustomizationLocation } from '../catalogs/customization-location.entity';
import { PersonalizationTechnique } from '../catalogs/personalization-technique.entity';
import { ProductCustomization } from '../products/product-configuration.entity';
import { AuditService } from '../tenants/audit.service';
import { Tenant, TenantStatus } from '../tenants/tenant.entity';
import {
  CommercialAuthorizationService,
  CommercialPermission,
} from './commercial-authorization.service';
import { normalizeMultilineOptionalText } from './commercial-normalization';
import {
  ALLOWED_CUSTOMIZATION_MIME_TYPES,
  MAX_CUSTOMIZATION_ATTACHMENT_BYTES,
  OrderCustomizationAttachmentDto,
  OrderLineCustomizationDto,
  ProductCustomizationRuleDto,
  SaveOrderLineCustomizationsDto,
  UpdateCustomizationApprovalDto,
} from './order-customization.dto';
import {
  CustomizationApprovalStatus,
  CustomizationAttachmentKind,
  OrderCustomizationAttachment,
  OrderLineCustomization,
} from './order-customization.entity';
import { parsePositiveDimensionCm } from './order-decimal';
import {
  Order,
  OrderEvent,
  OrderEventType,
  OrderLine,
  OrderStatus,
} from './order.entity';

function isDtfTechnique(name: string, code?: string | null): boolean {
  const hay = `${name} ${code ?? ''}`.toUpperCase();
  return hay.includes('DTF');
}

function trimNumeric(val: string | null): string | null {
  if (val === null || val === undefined) return null;
  const trimmed = String(val).trim();
  if (!trimmed.includes('.')) return trimmed;
  return trimmed.replace(/\.?0+$/, '') || '0';
}

@Injectable()
export class OrderCustomizationsService {
  constructor(
    private readonly database: DataSource,
    private readonly authorization: CommercialAuthorizationService,
    private readonly audit: AuditService,
  ) {}

  async getProductRules(
    userId: string,
    tenantId: string | undefined,
    productId: string,
  ): Promise<ProductCustomizationRuleDto[]> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        CommercialPermission.ORDERS_VIEW,
      );

      const rules = await manager.getRepository(ProductCustomization).find({
        where: { tenantId: tenant.id, productId, isActive: true },
        order: { createdAt: 'ASC' },
      });
      if (!rules.length) return [];

      const techIds = Array.from(new Set(rules.map((r) => r.techniqueId)));
      const locIds = Array.from(new Set(rules.map((r) => r.locationId)));
      const [techs, locs] = await Promise.all([
        manager
          .getRepository(PersonalizationTechnique)
          .find({ where: { tenantId: tenant.id, id: In(techIds) } }),
        manager
          .getRepository(CustomizationLocation)
          .find({ where: { tenantId: tenant.id, id: In(locIds) } }),
      ]);
      const techMap = new Map(techs.map((t) => [t.id, t]));
      const locMap = new Map(locs.map((l) => [l.id, l]));

      return rules.map((r) => ({
        id: r.id,
        techniqueId: r.techniqueId,
        techniqueName: techMap.get(r.techniqueId)?.name ?? '—',
        locationId: r.locationId,
        locationName: locMap.get(r.locationId)?.name ?? '—',
        minWidthCm: trimNumeric(r.minWidth),
        maxWidthCm: trimNumeric(r.maxWidth),
        minHeightCm: trimNumeric(r.minHeight),
        maxHeightCm: trimNumeric(r.maxHeight),
        dimensionNotes: r.dimensionNotes,
      }));
    });
  }

  async listForLine(
    userId: string,
    tenantId: string | undefined,
    orderId: string,
    lineId: string,
  ): Promise<OrderLineCustomizationDto[]> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        CommercialPermission.ORDERS_VIEW,
      );
      await this.requireOrderAndLine(manager, tenant.id, orderId, lineId);
      return this.loadCustomizationsForLines(manager, tenant.id, [lineId]).then(
        (m) => m.get(lineId) ?? [],
      );
    });
  }

  async saveForLine(
    userId: string,
    tenantId: string | undefined,
    orderId: string,
    lineId: string,
    dto: SaveOrderLineCustomizationsDto,
  ): Promise<OrderLineCustomizationDto[]> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        CommercialPermission.ORDERS_MANAGE,
      );
      const { order, line } = await this.requireOrderAndLine(
        manager,
        tenant.id,
        orderId,
        lineId,
        true,
      );

      if (
        order.status === OrderStatus.CANCELLED ||
        order.status === OrderStatus.DELIVERED
      ) {
        throw new BadRequestException(
          'No se pueden modificar personalizaciones de un pedido entregado o cancelado',
        );
      }

      if (!line.isCustomizable) {
        throw new BadRequestException(
          `El producto "${line.productNameSnapshot}" es listo para venta y no admite personalizaciones`,
        );
      }

      const custRepo = manager.getRepository(OrderLineCustomization);
      const existing = await custRepo.find({
        where: { tenantId: tenant.id, orderLineId: line.id },
        order: { sequenceNumber: 'ASC' },
      });
      const existingMap = new Map(existing.map((c) => [c.id, c]));

      const inputs = dto.customizations ?? [];
      if (inputs.length > 0 && !line.requiresCustomization) {
        line.requiresCustomization = true;
        await manager.getRepository(OrderLine).save(line);
      }

      // Cargar reglas de producto, técnicas y ubicaciones del tenant
      const techIds = Array.from(new Set(inputs.map((i) => i.techniqueId)));
      const locIds = Array.from(new Set(inputs.map((i) => i.locationId)));

      const [techs, locs, productRules] = await Promise.all([
        techIds.length
          ? manager
              .getRepository(PersonalizationTechnique)
              .find({ where: { tenantId: tenant.id, id: In(techIds) } })
          : Promise.resolve([]),
        locIds.length
          ? manager
              .getRepository(CustomizationLocation)
              .find({ where: { tenantId: tenant.id, id: In(locIds) } })
          : Promise.resolve([]),
        manager.getRepository(ProductCustomization).find({
          where: {
            tenantId: tenant.id,
            productId: line.productId,
            isActive: true,
          },
        }),
      ]);

      const techMap = new Map(techs.map((t) => [t.id, t]));
      const locMap = new Map(locs.map((l) => [l.id, l]));
      const maxUnits = Math.max(1, Math.ceil(Number(line.quantity) || 1));

      const keepIds = new Set<string>();
      const savedIds: string[] = [];

      for (let i = 0; i < inputs.length; i++) {
        const input = inputs[i];
        const prev = input.id ? existingMap.get(input.id) : undefined;
        if (input.id && !prev) {
          throw new BadRequestException(
            `Personalización #${i + 1}: el identificador no pertenece a esta línea del pedido`,
          );
        }

        const technique = techMap.get(input.techniqueId);
        if (!technique) {
          throw new BadRequestException(
            `Personalización #${i + 1}: la técnica no pertenece a la empresa activa`,
          );
        }
        if (
          !technique.isActive &&
          (!prev || prev.techniqueId !== technique.id)
        ) {
          throw new BadRequestException(
            `Personalización #${i + 1}: la técnica "${technique.name}" está inactiva`,
          );
        }

        const location = locMap.get(input.locationId);
        if (!location) {
          throw new BadRequestException(
            `Personalización #${i + 1}: la ubicación no pertenece a la empresa activa`,
          );
        }
        if (!location.isActive && (!prev || prev.locationId !== location.id)) {
          throw new BadRequestException(
            `Personalización #${i + 1}: la ubicación "${location.name}" está inactiva`,
          );
        }

        const width =
          input.widthCm !== undefined &&
          input.widthCm !== null &&
          String(input.widthCm).trim() !== ''
            ? parsePositiveDimensionCm(
                input.widthCm,
                `Personalización #${i + 1} (ancho cm)`,
              )
            : null;
        const height =
          input.heightCm !== undefined &&
          input.heightCm !== null &&
          String(input.heightCm).trim() !== ''
            ? parsePositiveDimensionCm(
                input.heightCm,
                `Personalización #${i + 1} (alto cm)`,
              )
            : null;

        // Validar restricciones dimensionales configuradas en el producto (si existen para técnica+ubicación)
        const matchingRule = productRules.find(
          (r) => r.techniqueId === technique.id && r.locationId === location.id,
        );
        if (matchingRule) {
          this.validateDimensionLimits(
            i + 1,
            width?.formatted ?? null,
            height?.formatted ?? null,
            matchingRule,
          );
        }

        const unitIndex = input.unitIndex ?? null;
        if (unitIndex !== null && (unitIndex < 1 || unitIndex > maxUnits)) {
          throw new BadRequestException(
            `Personalización #${i + 1}: la unidad asignada (${unitIndex}) debe estar entre 1 y ${maxUnits}`,
          );
        }

        const printCount = input.printCount ?? 1;
        const nextApproval =
          input.approvalStatus ??
          prev?.approvalStatus ??
          CustomizationApprovalStatus.PENDING;

        const approvalChanged = prev && prev.approvalStatus !== nextApproval;
        const isNewlyApproved =
          nextApproval === CustomizationApprovalStatus.APPROVED &&
          (!prev || approvalChanged);

        const hasPrintable = prev
          ? (await manager.getRepository(OrderCustomizationAttachment).count({
              where: {
                tenantId: tenant.id,
                customizationId: prev.id,
                kind: CustomizationAttachmentKind.PRINTABLE,
                removedAt: IsNull(),
              },
            })) > 0
          : false;

        const dtfReady =
          isDtfTechnique(technique.name, technique.code) &&
          hasPrintable &&
          Boolean(width?.formatted && height?.formatted);

        const entity = prev
          ? Object.assign(prev, {
              sequenceNumber: i + 1,
              techniqueId: technique.id,
              techniqueNameSnapshot: technique.name,
              locationId: location.id,
              locationNameSnapshot: location.name,
              widthCm: width?.formatted ?? null,
              heightCm: height?.formatted ?? null,
              printCount,
              unitIndex,
              approvalStatus: nextApproval,
              approvedAt: isNewlyApproved
                ? new Date()
                : nextApproval === CustomizationApprovalStatus.APPROVED
                  ? prev.approvedAt
                  : null,
              approvedByUserId: isNewlyApproved
                ? userId
                : nextApproval === CustomizationApprovalStatus.APPROVED
                  ? prev.approvedByUserId
                  : null,
              notes: normalizeMultilineOptionalText(input.notes),
              dtfReady,
              updatedByUserId: userId,
            })
          : custRepo.create({
              tenantId: tenant.id,
              orderId: order.id,
              orderLineId: line.id,
              sequenceNumber: i + 1,
              techniqueId: technique.id,
              techniqueNameSnapshot: technique.name,
              locationId: location.id,
              locationNameSnapshot: location.name,
              widthCm: width?.formatted ?? null,
              heightCm: height?.formatted ?? null,
              printCount,
              unitIndex,
              approvalStatus: nextApproval,
              approvedAt: isNewlyApproved ? new Date() : null,
              approvedByUserId: isNewlyApproved ? userId : null,
              notes: normalizeMultilineOptionalText(input.notes),
              productionBatchRef: null,
              dtfReady,
              createdByUserId: userId,
              updatedByUserId: userId,
            });

        const saved = await custRepo.save(entity);
        keepIds.add(saved.id);
        savedIds.push(saved.id);
      }

      const toRemove = existing.filter((c) => !keepIds.has(c.id));
      if (toRemove.length > 0) {
        await custRepo.remove(toRemove);
      }

      order.updatedByUserId = userId;
      await manager.getRepository(Order).save(order);

      await this.recordAudit(
        manager,
        tenant.id,
        order.id,
        userId,
        `Personalizaciones actualizadas en línea #${line.lineNumber} (${savedIds.length} configuradas)`,
        'COMMERCIAL_ORDER_CUSTOMIZATIONS_UPDATED',
        {
          orderLineId: line.id,
          lineNumber: line.lineNumber,
          customizationsCount: savedIds.length,
        },
      );

      return this.loadCustomizationsForLines(manager, tenant.id, [
        line.id,
      ]).then((m) => m.get(line.id) ?? []);
    });
  }

  async updateApproval(
    userId: string,
    tenantId: string | undefined,
    orderId: string,
    lineId: string,
    customizationId: string,
    dto: UpdateCustomizationApprovalDto,
  ): Promise<OrderLineCustomizationDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        CommercialPermission.ORDERS_MANAGE,
      );
      const { order, line } = await this.requireOrderAndLine(
        manager,
        tenant.id,
        orderId,
        lineId,
        true,
      );
      if (
        order.status === OrderStatus.CANCELLED ||
        order.status === OrderStatus.DELIVERED
      ) {
        throw new BadRequestException(
          'No se puede cambiar la aprobación en un pedido entregado o cancelado',
        );
      }

      const cust = await manager.getRepository(OrderLineCustomization).findOne({
        where: {
          id: customizationId,
          tenantId: tenant.id,
          orderId: order.id,
          orderLineId: line.id,
        },
      });
      if (!cust) {
        throw new NotFoundException('Personalización no encontrada');
      }

      cust.approvalStatus = dto.approvalStatus;
      if (dto.approvalStatus === CustomizationApprovalStatus.APPROVED) {
        cust.approvedAt = new Date();
        cust.approvedByUserId = userId;
      } else {
        cust.approvedAt = null;
        cust.approvedByUserId = null;
      }
      if (dto.notes !== undefined) {
        cust.notes = normalizeMultilineOptionalText(dto.notes);
      }
      cust.updatedByUserId = userId;
      await manager.getRepository(OrderLineCustomization).save(cust);

      await this.recordAudit(
        manager,
        tenant.id,
        order.id,
        userId,
        `Personalización #${cust.sequenceNumber} (${cust.locationNameSnapshot}) marcada como ${dto.approvalStatus}`,
        'COMMERCIAL_ORDER_CUSTOMIZATION_APPROVAL',
        {
          orderLineId: line.id,
          customizationId: cust.id,
          approvalStatus: dto.approvalStatus,
        },
      );

      const list =
        (
          await this.loadCustomizationsForLines(manager, tenant.id, [line.id])
        ).get(line.id) ?? [];
      return list.find((c) => c.id === cust.id)!;
    });
  }

  async uploadAttachment(
    userId: string,
    tenantId: string | undefined,
    orderId: string,
    lineId: string,
    customizationId: string,
    kind: CustomizationAttachmentKind,
    file?: {
      originalname: string;
      mimetype: string;
      size: number;
      buffer: Buffer;
    },
  ): Promise<OrderCustomizationAttachmentDto> {
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException('Debes adjuntar un archivo válido');
    }
    if (file.buffer.length > MAX_CUSTOMIZATION_ATTACHMENT_BYTES) {
      throw new BadRequestException(
        'El archivo supera el tamaño máximo permitido de 15 MB',
      );
    }
    if (!ALLOWED_CUSTOMIZATION_MIME_TYPES.has(file.mimetype)) {
      throw new BadRequestException(
        'Formato de archivo no permitido. Usa PNG, JPG, WEBP, SVG, PDF o AI/EPS.',
      );
    }

    const safeFileName = Array.from(file.originalname || 'archivo')
      .map((ch) => (ch.charCodeAt(0) < 32 ? '_' : ch))
      .join('')
      .replace(/[/\\<>:"|?*]/g, '_')
      .trim()
      .slice(0, 200);
    const sha256 = createHash('sha256').update(file.buffer).digest('hex');

    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        CommercialPermission.ORDERS_MANAGE,
      );
      const { order, line } = await this.requireOrderAndLine(
        manager,
        tenant.id,
        orderId,
        lineId,
        true,
      );
      if (
        order.status === OrderStatus.CANCELLED ||
        order.status === OrderStatus.DELIVERED
      ) {
        throw new BadRequestException(
          'No se pueden adjuntar archivos a un pedido entregado o cancelado',
        );
      }

      const cust = await manager.getRepository(OrderLineCustomization).findOne({
        where: {
          id: customizationId,
          tenantId: tenant.id,
          orderId: order.id,
          orderLineId: line.id,
        },
      });
      if (!cust) {
        throw new NotFoundException('Personalización no encontrada');
      }

      const attachRepo = manager.getRepository(OrderCustomizationAttachment);
      const saved = await attachRepo.save(
        attachRepo.create({
          tenantId: tenant.id,
          orderId: order.id,
          customizationId: cust.id,
          kind,
          originalFileName: safeFileName || 'archivo',
          mimeType: file.mimetype,
          sizeBytes: file.buffer.length,
          sha256,
          content: file.buffer,
          uploadedByUserId: userId,
          removedAt: null,
        }),
      );

      // Actualizar bandera preparatoria dtfReady si aplica
      if (
        kind === CustomizationAttachmentKind.PRINTABLE &&
        isDtfTechnique(cust.techniqueNameSnapshot) &&
        cust.widthCm &&
        cust.heightCm
      ) {
        cust.dtfReady = true;
        cust.updatedByUserId = userId;
        await manager.getRepository(OrderLineCustomization).save(cust);
      }

      await this.recordAudit(
        manager,
        tenant.id,
        order.id,
        userId,
        `Archivo ${kind === CustomizationAttachmentKind.PRINTABLE ? 'imprimible' : 'original'} "${saved.originalFileName}" adjuntado`,
        'COMMERCIAL_ORDER_ATTACHMENT_UPLOADED',
        {
          orderLineId: line.id,
          customizationId: cust.id,
          attachmentId: saved.id,
          kind,
          mimeType: saved.mimeType,
          sizeBytes: saved.sizeBytes,
        },
      );

      return this.toAttachmentDto(saved);
    });
  }

  async downloadAttachment(
    userId: string,
    tenantId: string | undefined,
    orderId: string,
    lineId: string,
    customizationId: string,
    attachmentId: string,
  ): Promise<{ buffer: Buffer; mimeType: string; fileName: string }> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        CommercialPermission.ORDERS_VIEW,
      );
      await this.requireOrderAndLine(manager, tenant.id, orderId, lineId);

      const att = await manager
        .getRepository(OrderCustomizationAttachment)
        .findOne({
          select: {
            id: true,
            originalFileName: true,
            mimeType: true,
            content: true,
          },
          where: {
            id: attachmentId,
            tenantId: tenant.id,
            orderId,
            customizationId,
            removedAt: IsNull(),
          },
        });
      if (!att || !att.content) {
        throw new NotFoundException('Archivo adjunto no encontrado');
      }
      return {
        buffer: att.content,
        mimeType: att.mimeType,
        fileName: att.originalFileName,
      };
    });
  }

  async removeAttachment(
    userId: string,
    tenantId: string | undefined,
    orderId: string,
    lineId: string,
    customizationId: string,
    attachmentId: string,
  ): Promise<void> {
    await this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        CommercialPermission.ORDERS_MANAGE,
      );
      const { order, line } = await this.requireOrderAndLine(
        manager,
        tenant.id,
        orderId,
        lineId,
        true,
      );
      if (
        order.status === OrderStatus.CANCELLED ||
        order.status === OrderStatus.DELIVERED
      ) {
        throw new BadRequestException(
          'No se pueden eliminar archivos de un pedido entregado o cancelado',
        );
      }

      const attachRepo = manager.getRepository(OrderCustomizationAttachment);
      const att = await attachRepo.findOne({
        where: {
          id: attachmentId,
          tenantId: tenant.id,
          orderId: order.id,
          customizationId,
          removedAt: IsNull(),
        },
      });
      if (!att) {
        throw new NotFoundException('Archivo adjunto no encontrado');
      }

      att.removedAt = new Date();
      att.content = null;
      await attachRepo.save(att);

      if (att.kind === CustomizationAttachmentKind.PRINTABLE) {
        const remainingPrintable = await attachRepo.count({
          where: {
            tenantId: tenant.id,
            customizationId,
            kind: CustomizationAttachmentKind.PRINTABLE,
            removedAt: IsNull(),
          },
        });
        if (remainingPrintable === 0) {
          await manager
            .getRepository(OrderLineCustomization)
            .update(
              { id: customizationId, tenantId: tenant.id },
              { dtfReady: false, updatedByUserId: userId },
            );
        }
      }

      await this.recordAudit(
        manager,
        tenant.id,
        order.id,
        userId,
        `Archivo adjunto "${att.originalFileName}" eliminado`,
        'COMMERCIAL_ORDER_ATTACHMENT_REMOVED',
        {
          orderLineId: line.id,
          customizationId,
          attachmentId: att.id,
          kind: att.kind,
        },
      );
    });
  }

  async loadCustomizationsForLines(
    manager: EntityManager,
    tenantId: string,
    lineIds: string[],
  ): Promise<Map<string, OrderLineCustomizationDto[]>> {
    const map = new Map<string, OrderLineCustomizationDto[]>();
    if (!lineIds.length) return map;

    const rows = await manager.getRepository(OrderLineCustomization).find({
      where: { tenantId, orderLineId: In(lineIds) },
      order: { sequenceNumber: 'ASC', createdAt: 'ASC' },
    });
    if (!rows.length) return map;

    const custIds = rows.map((r) => r.id);
    const attachments = await manager
      .getRepository(OrderCustomizationAttachment)
      .find({
        where: {
          tenantId,
          customizationId: In(custIds),
          removedAt: IsNull(),
        },
        order: { createdAt: 'ASC' },
      });

    const attByCust = new Map<string, OrderCustomizationAttachmentDto[]>();
    for (const a of attachments) {
      const list = attByCust.get(a.customizationId) ?? [];
      list.push(this.toAttachmentDto(a));
      attByCust.set(a.customizationId, list);
    }

    for (const row of rows) {
      const list = map.get(row.orderLineId) ?? [];
      list.push({
        id: row.id,
        orderId: row.orderId,
        orderLineId: row.orderLineId,
        sequenceNumber: row.sequenceNumber,
        techniqueId: row.techniqueId,
        techniqueNameSnapshot: row.techniqueNameSnapshot,
        locationId: row.locationId,
        locationNameSnapshot: row.locationNameSnapshot,
        widthCm: row.widthCm,
        heightCm: row.heightCm,
        printCount: row.printCount,
        unitIndex: row.unitIndex,
        approvalStatus: row.approvalStatus,
        approvedAt: row.approvedAt,
        approvedByUserId: row.approvedByUserId,
        notes: row.notes,
        productionBatchRef: row.productionBatchRef,
        dtfReady: row.dtfReady,
        attachments: attByCust.get(row.id) ?? [],
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      });
      map.set(row.orderLineId, list);
    }

    return map;
  }

  private validateDimensionLimits(
    idx: number,
    widthStr: string | null,
    heightStr: string | null,
    rule: ProductCustomization,
  ) {
    if (widthStr !== null) {
      const w = Number(widthStr);
      if (rule.minWidth !== null && w < Number(rule.minWidth)) {
        throw new BadRequestException(
          `Personalización #${idx}: el ancho (${w} cm) es menor al mínimo permitido por el producto (${trimNumeric(rule.minWidth)} cm)`,
        );
      }
      if (rule.maxWidth !== null && w > Number(rule.maxWidth)) {
        throw new BadRequestException(
          `Personalización #${idx}: el ancho (${w} cm) supera el máximo permitido por el producto (${trimNumeric(rule.maxWidth)} cm)`,
        );
      }
    }
    if (heightStr !== null) {
      const h = Number(heightStr);
      if (rule.minHeight !== null && h < Number(rule.minHeight)) {
        throw new BadRequestException(
          `Personalización #${idx}: el alto (${h} cm) es menor al mínimo permitido por el producto (${trimNumeric(rule.minHeight)} cm)`,
        );
      }
      if (rule.maxHeight !== null && h > Number(rule.maxHeight)) {
        throw new BadRequestException(
          `Personalización #${idx}: el alto (${h} cm) supera el máximo permitido por el producto (${trimNumeric(rule.maxHeight)} cm)`,
        );
      }
    }
  }

  private toAttachmentDto(
    a: OrderCustomizationAttachment,
  ): OrderCustomizationAttachmentDto {
    return {
      id: a.id,
      kind: a.kind,
      originalFileName: a.originalFileName,
      mimeType: a.mimeType,
      sizeBytes: a.sizeBytes,
      sha256: a.sha256,
      uploadedByUserId: a.uploadedByUserId,
      createdAt: a.createdAt,
    };
  }

  private async requireOrderAndLine(
    manager: EntityManager,
    tenantId: string,
    orderId: string,
    lineId: string,
    lockOrder = false,
  ) {
    const qb = manager
      .createQueryBuilder(Order, 'o')
      .where('o.id = :orderId AND o."tenantId" = :tenantId', {
        orderId,
        tenantId,
      });
    if (lockOrder) qb.setLock('pessimistic_write');
    const order = await qb.getOne();
    if (!order) {
      throw new NotFoundException('Pedido no encontrado en la empresa activa');
    }
    const line = await manager.getRepository(OrderLine).findOne({
      where: { id: lineId, orderId: order.id, tenantId },
    });
    if (!line) {
      throw new NotFoundException('Línea de pedido no encontrada');
    }
    return { order, line };
  }

  private async recordAudit(
    manager: EntityManager,
    tenantId: string,
    orderId: string,
    actorUserId: string,
    summary: string,
    auditAction: string,
    metadata: Record<string, unknown>,
  ) {
    const eventRepo = manager.getRepository(OrderEvent);
    await eventRepo.save(
      eventRepo.create({
        tenantId,
        orderId,
        eventType: OrderEventType.ORDER_UPDATED,
        actorUserId,
        previousOwnerUserId: null,
        newOwnerUserId: null,
        summary,
        metadata,
      }),
    );
    await this.audit.log(
      tenantId,
      actorUserId,
      auditAction,
      'order',
      orderId,
      metadata,
      manager,
    );
  }

  private async requireTenant(
    manager: EntityManager,
    userId: string,
    tenantId: string | undefined,
    permission: CommercialPermission,
  ) {
    await this.authorization.requirePermission(
      userId,
      tenantId,
      permission,
      manager,
    );
    const tenant = await manager.getRepository(Tenant).findOne({
      where: { id: tenantId },
    });
    if (!tenant || tenant.status !== TenantStatus.ACTIVE) {
      throw new ForbiddenException('Empresa activa no disponible');
    }
    return tenant;
  }
}
