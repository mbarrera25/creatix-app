import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import { UnitOfMeasure } from '../catalogs/unit-of-measure.entity';
import { Client } from '../commercial/client.entity';
import {
  normalizeMultilineOptionalText,
  normalizeOptionalText,
} from '../commercial/commercial-normalization';
import {
  convertMoneyByRate,
  formatMoney,
  formatScaledBigInt,
  parseNonNegativeMoney,
  parsePositiveQuantity,
} from '../commercial/order-decimal';
import { Order, OrderLine, OrderStatus } from '../commercial/order.entity';
import {
  formatScaledDecimal,
  isZeroDecimal,
  parseScaledDecimal,
} from '../inventory/inventory-decimal';
import {
  InventoryMovementDirection,
  InventoryMovementPrecision,
  InventoryMovementSource,
  InventoryMovementType,
} from '../inventory/inventory-movement.entity';
import {
  InventoryMovementsService,
  SystemMovementLineSpec,
} from '../inventory/inventory-movements.service';
import { WarehouseLocation } from '../inventory/warehouse-location.entity';
import { Warehouse, WarehouseType } from '../inventory/warehouse.entity';
import { ProductUnitEquivalence } from '../products/product-configuration.entity';
import { InventoryControl, Product } from '../products/product.entity';
import { AuditService } from '../tenants/audit.service';
import {
  TenantAuthorizationService,
  TenantPermission,
} from '../tenants/tenant-authorization.service';
import { Tenant, TenantStatus } from '../tenants/tenant.entity';
import { User } from '../tenants/user.entity';
import {
  CreatePurchaseReceptionDto,
  PurchaseOrderAllocationResponseDto,
  PurchaseOrderOptionDto,
  PurchaseOrderOptionsQueryDto,
  PurchaseReceptionResponseDto,
  PurchaseReceptionWarehouseOptionDto,
  ReversePurchaseReceptionDto,
  SetPurchaseLineAllocationsDto,
} from './purchase-operations.dto';
import {
  PurchaseOrderAllocation,
  PurchaseReception,
  PurchaseReceptionLine,
  PurchaseReceptionRecordStatus,
} from './purchase-operations.entity';
import { PurchaseActorDto } from './purchase.dto';
import {
  Purchase,
  PurchaseDestination,
  PurchaseEvent,
  PurchaseEventType,
  PurchaseLine,
  PurchaseLineItemType,
  PurchaseLineKind,
  PurchaseReceptionStatus,
  PurchaseStatus,
} from './purchase.entity';

const QTY_SCALE = 4;
const FACTOR_SCALE = 12;

@Injectable()
export class PurchaseOperationsService {
  constructor(
    private readonly database: DataSource,
    private readonly authorization: TenantAuthorizationService,
    private readonly audit: AuditService,
    private readonly inventoryMovements: InventoryMovementsService,
  ) {}

  async getOrderOptions(
    userId: string,
    tenantId: string | undefined,
    query: PurchaseOrderOptionsQueryDto,
  ): Promise<PurchaseOrderOptionDto[]> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_VIEW,
      );

      const rawSearch = query.search?.trim() ?? '';
      const qb = manager
        .createQueryBuilder(Order, 'o')
        .leftJoin(
          Client,
          'c',
          'c.id = o."clientId" AND c."tenantId" = o."tenantId"',
        )
        .select('o.id', 'id')
        .addSelect('o."orderNumber"', 'orderNumber')
        .addSelect('COALESCE(c."fullName", \'Cliente\')', 'clientName')
        .addSelect('o."orderDate"', 'orderDate')
        .addSelect('o.status', 'status')
        .addSelect('o."currencyCode"', 'currencyCode')
        .addSelect('o."totalAmount"', 'totalAmount')
        .where('o."tenantId" = :tenantId AND o.status <> :cancelled', {
          tenantId: tenant.id,
          cancelled: OrderStatus.CANCELLED,
        });

      if (rawSearch.length > 0) {
        const pattern = `%${rawSearch.toLowerCase()}%`;
        qb.andWhere(
          `(LOWER(o."orderNumber") LIKE :pattern OR LOWER(COALESCE(c."fullName", '')) LIKE :pattern)`,
          { pattern },
        );
      }

      const orders = await qb
        .orderBy('o."orderDate"', 'DESC')
        .addOrderBy('o."createdAt"', 'DESC')
        .limit(40)
        .getRawMany<{
          id: string;
          orderNumber: string;
          clientName: string;
          orderDate: string;
          status: string;
          currencyCode: string;
          totalAmount: string;
        }>();

      if (!orders.length) return [];

      const orderIds = orders.map((o) => o.id);
      const orderLines = await manager.getRepository(OrderLine).find({
        where: { tenantId: tenant.id, orderId: In(orderIds) },
        order: { lineNumber: 'ASC' },
      });

      const linesByOrder = new Map<string, OrderLine[]>();
      for (const l of orderLines) {
        const arr = linesByOrder.get(l.orderId) ?? [];
        arr.push(l);
        linesByOrder.set(l.orderId, arr);
      }

      return orders.map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        clientName: o.clientName,
        orderDate: o.orderDate,
        status: o.status,
        currencyCode: o.currencyCode,
        totalAmount: o.totalAmount,
        lines: (linesByOrder.get(o.id) ?? []).map((l) => ({
          id: l.id,
          lineNumber: l.lineNumber,
          productName: l.productNameSnapshot,
          variantLabel: l.variantLabelSnapshot,
          quantity: this.trimQuantity(l.quantity),
        })),
      }));
    });
  }

  async getReceptionOptions(
    userId: string,
    tenantId: string | undefined,
  ): Promise<PurchaseReceptionWarehouseOptionDto[]> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_VIEW,
      );

      const warehouses = await manager.getRepository(Warehouse).find({
        where: {
          tenantId: tenant.id,
          isActive: true,
          type: WarehouseType.PHYSICAL,
          isTransit: false,
        },
        order: { name: 'ASC' },
      });
      if (!warehouses.length) return [];

      const locations = await manager.getRepository(WarehouseLocation).find({
        where: {
          tenantId: tenant.id,
          warehouseId: In(warehouses.map((w) => w.id)),
          isActive: true,
        },
        order: { isDefault: 'DESC', name: 'ASC' },
      });

      const locsByWh = new Map<string, WarehouseLocation[]>();
      for (const loc of locations) {
        const list = locsByWh.get(loc.warehouseId) ?? [];
        list.push(loc);
        locsByWh.set(loc.warehouseId, list);
      }

      return warehouses.map((wh) => ({
        id: wh.id,
        code: wh.code,
        name: wh.name,
        branchId: wh.branchId,
        locations: (locsByWh.get(wh.id) ?? []).map((loc) => ({
          id: loc.id,
          code: loc.code,
          name: loc.name,
          isDefault: loc.isDefault,
        })),
      }));
    });
  }

  async setLineAllocations(
    userId: string,
    tenantId: string | undefined,
    purchaseId: string,
    purchaseLineId: string,
    dto: SetPurchaseLineAllocationsDto,
  ): Promise<void> {
    await this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_MANAGE,
      );

      const purchase = await manager
        .createQueryBuilder(Purchase, 'p')
        .setLock('pessimistic_write')
        .where('p.id = :purchaseId AND p."tenantId" = :tenantId', {
          purchaseId,
          tenantId: tenant.id,
        })
        .getOne();
      if (!purchase) {
        throw new NotFoundException(
          'Compra no encontrada en la empresa activa',
        );
      }
      if (purchase.status === PurchaseStatus.CANCELLED) {
        throw new BadRequestException(
          'No se pueden asignar pedidos a una compra anulada',
        );
      }

      const line = await manager.getRepository(PurchaseLine).findOne({
        where: {
          id: purchaseLineId,
          purchaseId: purchase.id,
          tenantId: tenant.id,
        },
      });
      if (!line) {
        throw new NotFoundException(
          'Línea de compra no encontrada en la empresa activa',
        );
      }

      const lineQtyScaled = parsePositiveQuantity(line.quantity).scaled;
      const lineSubtotalScaled = parseNonNegativeMoney(
        line.lineSubtotal,
        'Subtotal de línea',
      ).scaled;
      const lineBaseSubtotalScaled = line.baseLineSubtotal
        ? parseNonNegativeMoney(line.baseLineSubtotal, 'Subtotal base de línea')
            .scaled
        : null;

      const unitConv = await this.resolveLineBaseConversion(
        manager,
        tenant.id,
        line,
      );
      const useBaseMode =
        (dto.allocations?.length ?? 0) > 0 &&
        (dto.allocations ?? []).every((i) => i.unitMode === 'BASE') &&
        unitConv !== null;

      const totalDenomScaled = useBaseMode
        ? unitConv.baseQuantityScaled
        : lineQtyScaled;

      const items = dto.allocations ?? [];
      const orderIds = Array.from(new Set(items.map((i) => i.orderId)));
      const orderLineIds = Array.from(
        new Set(
          items.map((i) => i.orderLineId).filter((v): v is string => !!v),
        ),
      );

      const [orders, orderLines] = await Promise.all([
        orderIds.length
          ? manager.getRepository(Order).find({
              where: { tenantId: tenant.id, id: In(orderIds) },
            })
          : Promise.resolve([]),
        orderLineIds.length
          ? manager.getRepository(OrderLine).find({
              where: { tenantId: tenant.id, id: In(orderLineIds) },
            })
          : Promise.resolve([]),
      ]);

      const orderMap = new Map(orders.map((o) => [o.id, o]));
      const orderLineMap = new Map(orderLines.map((ol) => [ol.id, ol]));
      const seenKeys = new Set<string>();

      let totalAssignedQtyScaled = 0n;
      const parsedItems: {
        orderId: string;
        orderNumber: string;
        orderLineId: string | null;
        qtyScaled: bigint;
        qtyFormatted: string;
        baseQtyFormatted: string | null;
        notes: string | null;
      }[] = [];

      for (let i = 0; i < items.length; i++) {
        const entry = items[i];
        const order = orderMap.get(entry.orderId);
        if (!order) {
          throw new BadRequestException(
            `Asignación ${i + 1}: el pedido seleccionado no pertenece a la empresa activa`,
          );
        }
        if (order.status === OrderStatus.CANCELLED) {
          throw new BadRequestException(
            `Asignación ${i + 1}: el pedido ${order.orderNumber} está cancelado y no admite asignaciones`,
          );
        }
        let validOrderLineId: string | null = null;
        if (entry.orderLineId) {
          const ol = orderLineMap.get(entry.orderLineId);
          if (!ol || ol.orderId !== order.id) {
            throw new BadRequestException(
              `Asignación ${i + 1}: la línea de pedido no pertenece al pedido ${order.orderNumber}`,
            );
          }
          validOrderLineId = ol.id;
        }

        const dedupKey = `${order.id}|${validOrderLineId ?? ''}`;
        if (seenKeys.has(dedupKey)) {
          throw new BadRequestException(
            `Asignación ${i + 1}: el pedido ${order.orderNumber} está duplicado en la misma línea de compra`,
          );
        }
        seenKeys.add(dedupKey);

        const qty = parsePositiveQuantity(entry.quantity);
        totalAssignedQtyScaled += qty.scaled;
        const storedQtyScaled = useBaseMode
          ? (qty.scaled * 10n ** BigInt(FACTOR_SCALE) +
              unitConv.factorScaled / 2n) /
            unitConv.factorScaled
          : qty.scaled;
        let storedBaseQtyFormatted: string | null = null;
        if (useBaseMode) {
          storedBaseQtyFormatted = formatScaledBigInt(qty.scaled, QTY_SCALE);
        } else if (unitConv) {
          const bScaled =
            (qty.scaled * unitConv.factorScaled +
              10n ** BigInt(FACTOR_SCALE) / 2n) /
            10n ** BigInt(FACTOR_SCALE);
          storedBaseQtyFormatted = formatScaledBigInt(bScaled, QTY_SCALE);
        }
        parsedItems.push({
          orderId: order.id,
          orderNumber: order.orderNumber,
          orderLineId: validOrderLineId,
          qtyScaled: qty.scaled,
          qtyFormatted: formatScaledBigInt(
            storedQtyScaled > 0n ? storedQtyScaled : 1n,
            QTY_SCALE,
          ),
          baseQtyFormatted: storedBaseQtyFormatted,
          notes: normalizeMultilineOptionalText(entry.notes),
        });
      }

      if (totalAssignedQtyScaled > totalDenomScaled) {
        const unitLabel = useBaseMode
          ? unitConv.baseUnitSymbol
          : line.unitSymbolSnapshot;
        throw new BadRequestException(
          `La cantidad asignada (${this.trimQuantity(formatScaledBigInt(totalAssignedQtyScaled, QTY_SCALE))} ${unitLabel}) supera la cantidad comprada (${this.trimQuantity(formatScaledBigInt(totalDenomScaled, QTY_SCALE))} ${unitLabel})`,
        );
      }

      // Compute exact proportional monetary allocations without rounding drift or cost duplication
      const isFullAllocation =
        parsedItems.length > 0 && totalAssignedQtyScaled === totalDenomScaled;
      let runningAmountScaled = 0n;
      let runningBaseScaled = 0n;

      const repo = manager.getRepository(PurchaseOrderAllocation);
      await repo.delete({
        tenantId: tenant.id,
        purchaseId: purchase.id,
        purchaseLineId: line.id,
      });

      const entities = parsedItems.map((item, idx) => {
        const isLast = idx === parsedItems.length - 1;
        let amountScaled: bigint;
        if (isFullAllocation && isLast) {
          amountScaled =
            lineSubtotalScaled > runningAmountScaled
              ? lineSubtotalScaled - runningAmountScaled
              : 0n;
        } else {
          amountScaled =
            (lineSubtotalScaled * item.qtyScaled + totalDenomScaled / 2n) /
            totalDenomScaled;
          if (runningAmountScaled + amountScaled > lineSubtotalScaled) {
            amountScaled = lineSubtotalScaled - runningAmountScaled;
          }
        }
        runningAmountScaled += amountScaled;

        let baseAmountFormatted: string | null = null;
        if (lineBaseSubtotalScaled !== null) {
          let baseScaled: bigint;
          if (isFullAllocation && isLast) {
            baseScaled =
              lineBaseSubtotalScaled > runningBaseScaled
                ? lineBaseSubtotalScaled - runningBaseScaled
                : 0n;
          } else {
            baseScaled =
              (lineBaseSubtotalScaled * item.qtyScaled +
                totalDenomScaled / 2n) /
              totalDenomScaled;
            if (runningBaseScaled + baseScaled > lineBaseSubtotalScaled) {
              baseScaled = lineBaseSubtotalScaled - runningBaseScaled;
            }
          }
          runningBaseScaled += baseScaled;
          baseAmountFormatted = formatMoney(baseScaled);
        } else if (purchase.exchangeRateValue) {
          baseAmountFormatted = convertMoneyByRate(
            amountScaled,
            purchase.exchangeRateValue,
          );
        }

        return repo.create({
          tenantId: tenant.id,
          purchaseId: purchase.id,
          purchaseLineId: line.id,
          orderId: item.orderId,
          orderLineId: item.orderLineId,
          quantity: item.qtyFormatted,
          baseQuantity: item.baseQtyFormatted,
          allocatedAmount: formatMoney(amountScaled),
          baseAllocatedAmount: baseAmountFormatted,
          currencyCode: purchase.currencyCode,
          baseCurrencyCode: purchase.baseCurrencyCode,
          notes: item.notes,
          createdByUserId: userId,
          updatedByUserId: userId,
        });
      });

      if (entities.length > 0) {
        await repo.save(entities);
      }

      const assignedInPurchaseUnits = useBaseMode
        ? isFullAllocation
          ? lineQtyScaled
          : (totalAssignedQtyScaled * 10n ** BigInt(FACTOR_SCALE) +
              unitConv.factorScaled / 2n) /
            unitConv.factorScaled
        : totalAssignedQtyScaled;
      const clampedAssigned =
        assignedInPurchaseUnits > lineQtyScaled
          ? lineQtyScaled
          : assignedInPurchaseUnits;

      line.assignedQuantity = formatScaledBigInt(clampedAssigned, QTY_SCALE);
      await manager.getRepository(PurchaseLine).save(line);

      const unassignedDisplayScaled = totalDenomScaled - totalAssignedQtyScaled;
      const displayUnit = useBaseMode
        ? unitConv.baseUnitSymbol
        : line.unitSymbolSnapshot;
      const summary =
        parsedItems.length === 0
          ? `Asignaciones a pedidos removidas de línea #${line.lineNumber} (${line.descriptionSnapshot}).`
          : `Línea #${line.lineNumber} (${line.descriptionSnapshot}) asignada a ${parsedItems.map((p) => p.orderNumber).join(', ')} (${this.trimQuantity(formatScaledBigInt(totalAssignedQtyScaled, QTY_SCALE))} ${displayUnit} asignadas, ${this.trimQuantity(formatScaledBigInt(unassignedDisplayScaled, QTY_SCALE))} ${displayUnit} sin asignar).`;

      await this.recordEvent(
        manager,
        tenant.id,
        purchase.id,
        PurchaseEventType.PURCHASE_ALLOCATIONS_UPDATED,
        userId,
        summary,
        {
          purchaseLineId: line.id,
          lineNumber: line.lineNumber,
          assignedQuantity: line.assignedQuantity,
          unassignedQuantity: formatScaledBigInt(
            unassignedDisplayScaled,
            QTY_SCALE,
          ),
          orders: parsedItems.map((p) => ({
            orderId: p.orderId,
            orderNumber: p.orderNumber,
            quantity: p.qtyFormatted,
          })),
        },
      );
    });
  }

  async createReception(
    userId: string,
    tenantId: string | undefined,
    purchaseId: string,
    dto: CreatePurchaseReceptionDto,
    headerIdempotencyKey?: string,
  ): Promise<{ receptionId: string; idempotentReplay: boolean }> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_MANAGE,
      );

      const key =
        normalizeOptionalText(dto.idempotencyKey) ??
        normalizeOptionalText(headerIdempotencyKey);

      if (key) {
        await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
          `purchase-reception:${tenant.id}:${key}`,
        ]);
        const existing = await manager
          .getRepository(PurchaseReception)
          .findOne({
            where: { tenantId: tenant.id, idempotencyKey: key },
          });
        if (existing) {
          if (existing.purchaseId !== purchaseId) {
            throw new ConflictException(
              'La clave de idempotencia ya fue utilizada en otra compra',
            );
          }
          return { receptionId: existing.id, idempotentReplay: true };
        }
      }

      const purchase = await manager
        .createQueryBuilder(Purchase, 'p')
        .setLock('pessimistic_write')
        .where('p.id = :purchaseId AND p."tenantId" = :tenantId', {
          purchaseId,
          tenantId: tenant.id,
        })
        .getOne();
      if (!purchase) {
        throw new NotFoundException(
          'Compra no encontrada en la empresa activa',
        );
      }
      if (purchase.status !== PurchaseStatus.CONFIRMED) {
        throw new BadRequestException(
          'Solo las compras confirmadas admiten registro de recepción física',
        );
      }

      const receptionDate = this.normalizeDateOnly(
        dto.receptionDate,
        'La fecha de recepción',
      );

      const warehouse = await manager.getRepository(Warehouse).findOne({
        where: {
          id: dto.warehouseId,
          tenantId: tenant.id,
          isActive: true,
        },
      });
      if (
        !warehouse ||
        warehouse.type !== WarehouseType.PHYSICAL ||
        warehouse.isTransit
      ) {
        throw new BadRequestException(
          'Debes seleccionar un almacén físico activo para la recepción',
        );
      }

      let location: WarehouseLocation | null = null;
      if (dto.locationId) {
        location = await manager.getRepository(WarehouseLocation).findOne({
          where: {
            id: dto.locationId,
            tenantId: tenant.id,
            warehouseId: warehouse.id,
            isActive: true,
          },
        });
        if (!location) {
          throw new BadRequestException(
            'La ubicación seleccionada no pertenece al almacén o está inactiva',
          );
        }
      }

      const purchaseLines = await manager.getRepository(PurchaseLine).find({
        where: { tenantId: tenant.id, purchaseId: purchase.id },
        order: { lineNumber: 'ASC' },
      });
      const lineMap = new Map(purchaseLines.map((l) => [l.id, l]));

      const productIds = Array.from(
        new Set(
          purchaseLines.map((l) => l.productId).filter((v): v is string => !!v),
        ),
      );
      const products = productIds.length
        ? await manager.getRepository(Product).find({
            where: { tenantId: tenant.id, id: In(productIds) },
          })
        : [];
      const productMap = new Map(products.map((p) => [p.id, p]));

      const seenLineIds = new Set<string>();
      const preparedReceptionLines: {
        purchaseLine: PurchaseLine;
        qtyScaled: bigint;
        qtyFormatted: string;
        movementSpec: SystemMovementLineSpec;
      }[] = [];

      for (let i = 0; i < dto.lines.length; i++) {
        const input = dto.lines[i];
        if (seenLineIds.has(input.purchaseLineId)) {
          throw new BadRequestException(
            `Línea de recepción ${i + 1}: la línea de compra está duplicada`,
          );
        }
        seenLineIds.add(input.purchaseLineId);

        const pLine = lineMap.get(input.purchaseLineId);
        if (!pLine) {
          throw new BadRequestException(
            `Línea de recepción ${i + 1}: la línea no pertenece a esta compra`,
          );
        }
        if (!this.isStockReceivableLine(pLine)) {
          throw new BadRequestException(
            `La línea "${pLine.descriptionSnapshot}" es un artículo libre, servicio o sin control de inventario y no genera entrada de stock`,
          );
        }

        const qty = parsePositiveQuantity(input.quantity);
        const totalQtyScaled = parsePositiveQuantity(pLine.quantity).scaled;
        const alreadyReceivedScaled = this.parseNonNegativeQuantity(
          pLine.receivedQuantity,
        );
        const pendingScaled = totalQtyScaled - alreadyReceivedScaled;

        if (qty.scaled > pendingScaled) {
          throw new BadRequestException(
            `La cantidad a recibir de "${pLine.descriptionSnapshot}" (${this.trimQuantity(qty.formatted)}) supera el saldo pendiente (${this.trimQuantity(formatScaledBigInt(pendingScaled, QTY_SCALE))})`,
          );
        }

        const product = pLine.productId
          ? (productMap.get(pLine.productId) ?? null)
          : null;
        if (!product || !pLine.variantId) {
          throw new BadRequestException(
            `La línea "${pLine.descriptionSnapshot}" no tiene una variante válida de catálogo`,
          );
        }

        const movementSpec = await this.buildMovementLineSpec(
          manager,
          tenant.id,
          warehouse.id,
          location?.id ?? null,
          product,
          pLine,
          qty.formatted,
        );

        preparedReceptionLines.push({
          purchaseLine: pLine,
          qtyScaled: qty.scaled,
          qtyFormatted: qty.formatted,
          movementSpec,
        });
      }

      const receptionNumber = await this.nextReceptionNumber(
        manager,
        tenant.id,
      );
      const reference =
        normalizeOptionalText(dto.reference) ?? purchase.purchaseNumber;
      const notes = normalizeMultilineOptionalText(dto.notes);

      const reception = await manager.getRepository(PurchaseReception).save(
        manager.getRepository(PurchaseReception).create({
          tenantId: tenant.id,
          purchaseId: purchase.id,
          receptionNumber,
          warehouseId: warehouse.id,
          locationId: location?.id ?? null,
          warehouseNameSnapshot: warehouse.name,
          receptionDate,
          reference,
          notes,
          status: PurchaseReceptionRecordStatus.POSTED,
          inventoryMovementId: null,
          inventoryMovementNumber: null,
          reversalMovementId: null,
          reversalMovementNumber: null,
          idempotencyKey: key,
          reversedAt: null,
          reversedByUserId: null,
          reversalReason: null,
          createdByUserId: userId,
        }),
      );

      const movement = await this.inventoryMovements.postSystemMovement(
        manager,
        {
          tenant,
          userId,
          type: InventoryMovementType.ENTRY,
          sourceType: InventoryMovementSource.PURCHASE_RECEPTION,
          sourceId: reception.id,
          warehouseId: warehouse.id,
          locationId: location?.id ?? null,
          reference: reference.slice(0, 60),
          reason: `Recepción ${receptionNumber} de compra ${purchase.purchaseNumber}`,
          precision: InventoryMovementPrecision.REAL,
          idempotencyKey: `purchase-reception:${reception.id}`,
          lines: preparedReceptionLines.map((l) => l.movementSpec),
        },
      );

      reception.inventoryMovementId = movement.id;
      reception.inventoryMovementNumber = movement.number;
      await manager.getRepository(PurchaseReception).save(reception);

      const recLineRepo = manager.getRepository(PurchaseReceptionLine);
      await recLineRepo.save(
        preparedReceptionLines.map((entry) =>
          recLineRepo.create({
            tenantId: tenant.id,
            receptionId: reception.id,
            purchaseLineId: entry.purchaseLine.id,
            productId: entry.purchaseLine.productId,
            variantId: entry.purchaseLine.variantId,
            descriptionSnapshot: entry.purchaseLine.descriptionSnapshot,
            variantLabelSnapshot: entry.purchaseLine.variantLabelSnapshot,
            unitOfMeasureId: entry.purchaseLine.unitOfMeasureId,
            unitSymbolSnapshot: entry.purchaseLine.unitSymbolSnapshot,
            quantity: entry.qtyFormatted,
            generatedStock: true,
          }),
        ),
      );

      for (const entry of preparedReceptionLines) {
        const nextReceived =
          this.parseNonNegativeQuantity(entry.purchaseLine.receivedQuantity) +
          entry.qtyScaled;
        entry.purchaseLine.receivedQuantity = formatScaledBigInt(
          nextReceived,
          QTY_SCALE,
        );
      }
      await manager.getRepository(PurchaseLine).save(purchaseLines);

      purchase.receptionStatus = this.deriveReceptionStatus(purchaseLines);
      purchase.updatedByUserId = userId;
      await manager.getRepository(Purchase).save(purchase);

      await this.recordEvent(
        manager,
        tenant.id,
        purchase.id,
        PurchaseEventType.PURCHASE_RECEPTION_CREATED,
        userId,
        `Recepción ${receptionNumber} registrada en ${warehouse.name} (movimiento ${movement.number}).`,
        {
          receptionId: reception.id,
          receptionNumber,
          warehouseId: warehouse.id,
          warehouseName: warehouse.name,
          inventoryMovementId: movement.id,
          inventoryMovementNumber: movement.number,
          receptionStatus: purchase.receptionStatus,
          linesCount: preparedReceptionLines.length,
        },
      );

      return { receptionId: reception.id, idempotentReplay: false };
    });
  }

  async reverseReception(
    userId: string,
    tenantId: string | undefined,
    purchaseId: string,
    receptionId: string,
    dto: ReversePurchaseReceptionDto,
  ): Promise<void> {
    await this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_MANAGE,
      );

      const reason = normalizeMultilineOptionalText(dto.reason);
      if (!reason) {
        throw new BadRequestException(
          'El motivo de reversión de la recepción es obligatorio',
        );
      }

      const purchase = await manager
        .createQueryBuilder(Purchase, 'p')
        .setLock('pessimistic_write')
        .where('p.id = :purchaseId AND p."tenantId" = :tenantId', {
          purchaseId,
          tenantId: tenant.id,
        })
        .getOne();
      if (!purchase) {
        throw new NotFoundException(
          'Compra no encontrada en la empresa activa',
        );
      }

      const reception = await manager
        .createQueryBuilder(PurchaseReception, 'r')
        .setLock('pessimistic_write')
        .where(
          'r.id = :receptionId AND r."purchaseId" = :purchaseId AND r."tenantId" = :tenantId',
          { receptionId, purchaseId: purchase.id, tenantId: tenant.id },
        )
        .getOne();
      if (!reception) {
        throw new NotFoundException(
          'Recepción no encontrada en la empresa activa',
        );
      }
      if (reception.status === PurchaseReceptionRecordStatus.REVERSED) {
        throw new ConflictException(
          `La recepción ${reception.receptionNumber} ya fue revertida`,
        );
      }

      let reversalMovementId: string | null = null;
      let reversalMovementNumber: string | null = null;

      if (reception.inventoryMovementId) {
        const reversal =
          await this.inventoryMovements.reverseSystemMovementInTransaction(
            manager,
            tenant,
            userId,
            reception.inventoryMovementId,
            `Reversión de recepción ${reception.receptionNumber}: ${reason}`,
            dto.idempotencyKey ?? `purchase-reception-rev:${reception.id}`,
          );
        reversalMovementId = reversal.id;
        reversalMovementNumber = reversal.number;
      }

      const [purchaseLines, recLines] = await Promise.all([
        manager.getRepository(PurchaseLine).find({
          where: { tenantId: tenant.id, purchaseId: purchase.id },
          order: { lineNumber: 'ASC' },
        }),
        manager.getRepository(PurchaseReceptionLine).find({
          where: { tenantId: tenant.id, receptionId: reception.id },
        }),
      ]);

      const lineMap = new Map(purchaseLines.map((l) => [l.id, l]));
      for (const rl of recLines) {
        const pLine = lineMap.get(rl.purchaseLineId);
        if (!pLine) continue;
        const currentReceived = this.parseNonNegativeQuantity(
          pLine.receivedQuantity,
        );
        const recQty = parsePositiveQuantity(rl.quantity).scaled;
        const nextReceived =
          currentReceived > recQty ? currentReceived - recQty : 0n;
        pLine.receivedQuantity = formatScaledBigInt(nextReceived, QTY_SCALE);
      }
      await manager.getRepository(PurchaseLine).save(purchaseLines);

      reception.status = PurchaseReceptionRecordStatus.REVERSED;
      reception.reversalMovementId = reversalMovementId;
      reception.reversalMovementNumber = reversalMovementNumber;
      reception.reversedAt = new Date();
      reception.reversedByUserId = userId;
      reception.reversalReason = reason;
      await manager.getRepository(PurchaseReception).save(reception);

      purchase.receptionStatus = this.deriveReceptionStatus(purchaseLines);
      purchase.updatedByUserId = userId;
      await manager.getRepository(Purchase).save(purchase);

      await this.recordEvent(
        manager,
        tenant.id,
        purchase.id,
        PurchaseEventType.PURCHASE_RECEPTION_REVERSED,
        userId,
        `Recepción ${reception.receptionNumber} revertida${reversalMovementNumber ? ` (reversión ${reversalMovementNumber})` : ''}. Motivo: ${reason}`,
        {
          receptionId: reception.id,
          receptionNumber: reception.receptionNumber,
          reversalMovementId,
          reversalMovementNumber,
          reason,
          receptionStatus: purchase.receptionStatus,
        },
      );
    });
  }

  // ===== Hydrators reutilizados por PurchasesService =====

  async loadAllocationsForPurchase(
    manager: EntityManager,
    tenantId: string,
    purchaseId: string,
    purchaseLines: PurchaseLine[],
  ): Promise<PurchaseOrderAllocationResponseDto[]> {
    const rows = await manager.getRepository(PurchaseOrderAllocation).find({
      where: { tenantId, purchaseId },
      order: { createdAt: 'ASC' },
    });
    if (!rows.length) return [];

    const orderIds = Array.from(new Set(rows.map((r) => r.orderId)));
    const orderLineIds = Array.from(
      new Set(rows.map((r) => r.orderLineId).filter((v): v is string => !!v)),
    );

    const [orders, orderLines] = await Promise.all([
      manager
        .createQueryBuilder(Order, 'o')
        .leftJoin(
          Client,
          'c',
          'c.id = o."clientId" AND c."tenantId" = o."tenantId"',
        )
        .select('o.id', 'id')
        .addSelect('o."orderNumber"', 'orderNumber')
        .addSelect('COALESCE(c."fullName", \'Cliente\')', 'clientName')
        .where('o."tenantId" = :tenantId AND o.id IN (:...orderIds)', {
          tenantId,
          orderIds,
        })
        .getRawMany<{ id: string; orderNumber: string; clientName: string }>(),
      orderLineIds.length
        ? manager.getRepository(OrderLine).find({
            where: { tenantId, id: In(orderLineIds) },
          })
        : Promise.resolve([]),
    ]);

    const orderMap = new Map(orders.map((o) => [o.id, o]));
    const orderLineMap = new Map(orderLines.map((ol) => [ol.id, ol]));
    const pLineMap = new Map(purchaseLines.map((pl) => [pl.id, pl]));
    const convMap = await this.loadLineBaseConversionsMap(
      manager,
      tenantId,
      purchaseLines,
    );

    return rows
      .map((r) => {
        const order = orderMap.get(r.orderId);
        const oLine = r.orderLineId ? orderLineMap.get(r.orderLineId) : null;
        const pLine = pLineMap.get(r.purchaseLineId);
        const conv = convMap.get(r.purchaseLineId) ?? null;
        let baseQtyFormatted: string | null = null;
        if (r.baseQuantity !== null && r.baseQuantity !== undefined) {
          baseQtyFormatted = this.trimQuantity(r.baseQuantity);
        } else if (conv) {
          const qScaled = parsePositiveQuantity(r.quantity).scaled;
          let bScaled =
            (qScaled * conv.factorScaled + 10n ** BigInt(FACTOR_SCALE) / 2n) /
            10n ** BigInt(FACTOR_SCALE);
          // Snap legacy 4-decimal docena rounding artifacts (e.g. 0.0833 * 12 = 0.9996 -> 1)
          const unitStep = 10n ** BigInt(QTY_SCALE);
          const nearestInt = ((bScaled + unitStep / 2n) / unitStep) * unitStep;
          const diff =
            bScaled >= nearestInt ? bScaled - nearestInt : nearestInt - bScaled;
          if (nearestInt > 0n && diff <= 15n) {
            bScaled = nearestInt;
          }
          baseQtyFormatted = this.trimQuantity(
            formatScaledBigInt(bScaled, QTY_SCALE),
          );
        }
        return {
          id: r.id,
          purchaseId: r.purchaseId,
          purchaseLineId: r.purchaseLineId,
          purchaseLineNumber: pLine?.lineNumber ?? 0,
          purchaseLineDescription: pLine?.descriptionSnapshot ?? '—',
          purchaseLineUnitSymbol: pLine?.unitSymbolSnapshot ?? 'ud',
          purchaseLineBaseUnitSymbol: conv?.baseUnitSymbol ?? null,
          baseQuantity: baseQtyFormatted,
          orderId: r.orderId,
          orderNumber: order?.orderNumber ?? '—',
          clientName: order?.clientName ?? '—',
          orderLineId: r.orderLineId,
          orderLineLabel: oLine
            ? `${oLine.productNameSnapshot} (${oLine.variantLabelSnapshot})`
            : null,
          quantity: this.trimQuantity(r.quantity),
          allocatedAmount: r.allocatedAmount,
          baseAllocatedAmount: r.baseAllocatedAmount,
          currencyCode: r.currencyCode,
          baseCurrencyCode: r.baseCurrencyCode,
          notes: r.notes,
          createdAt: r.createdAt,
        };
      })
      .sort(
        (a, b) =>
          a.purchaseLineNumber - b.purchaseLineNumber ||
          a.orderNumber.localeCompare(b.orderNumber),
      );
  }

  async loadReceptionsForPurchase(
    manager: EntityManager,
    tenantId: string,
    purchaseId: string,
  ): Promise<PurchaseReceptionResponseDto[]> {
    const receptions = await manager.getRepository(PurchaseReception).find({
      where: { tenantId, purchaseId },
      order: { createdAt: 'DESC' },
    });
    if (!receptions.length) return [];

    const receptionIds = receptions.map((r) => r.id);
    const actorIds = Array.from(
      new Set(receptions.map((r) => r.createdByUserId)),
    );

    const [recLines, actorsMap] = await Promise.all([
      manager.getRepository(PurchaseReceptionLine).find({
        where: { tenantId, receptionId: In(receptionIds) },
        order: { createdAt: 'ASC' },
      }),
      this.loadActorsMap(manager, actorIds),
    ]);

    const linesByRec = new Map<string, PurchaseReceptionLine[]>();
    for (const l of recLines) {
      const arr = linesByRec.get(l.receptionId) ?? [];
      arr.push(l);
      linesByRec.set(l.receptionId, arr);
    }

    return receptions.map((r) => ({
      id: r.id,
      purchaseId: r.purchaseId,
      receptionNumber: r.receptionNumber,
      warehouseId: r.warehouseId,
      locationId: r.locationId,
      warehouseName: r.warehouseNameSnapshot,
      receptionDate: r.receptionDate,
      reference: r.reference,
      notes: r.notes,
      status: r.status,
      inventoryMovementId: r.inventoryMovementId,
      inventoryMovementNumber: r.inventoryMovementNumber,
      reversalMovementId: r.reversalMovementId,
      reversalMovementNumber: r.reversalMovementNumber,
      reversedAt: r.reversedAt,
      reversalReason: r.reversalReason,
      createdBy: actorsMap.get(r.createdByUserId) ?? {
        id: r.createdByUserId,
        fullName: 'Usuario histórico',
        initials: 'UH',
        email: '',
      },
      createdAt: r.createdAt,
      lines: (linesByRec.get(r.id) ?? []).map((l) => ({
        id: l.id,
        purchaseLineId: l.purchaseLineId,
        descriptionSnapshot: l.descriptionSnapshot,
        variantLabelSnapshot: l.variantLabelSnapshot,
        unitSymbolSnapshot: l.unitSymbolSnapshot,
        quantity: this.trimQuantity(l.quantity),
        generatedStock: l.generatedStock,
      })),
    }));
  }

  async loadAssociatedOrderNumbersMap(
    manager: EntityManager,
    tenantId: string,
    purchaseIds: string[],
  ): Promise<Map<string, string[]>> {
    const result = new Map<string, string[]>();
    if (!purchaseIds.length) return result;

    const rows = await manager
      .createQueryBuilder(PurchaseOrderAllocation, 'a')
      .innerJoin(
        Order,
        'o',
        'o.id = a."orderId" AND o."tenantId" = a."tenantId"',
      )
      .distinct(true)
      .select('a."purchaseId"', 'purchaseId')
      .addSelect('o."orderNumber"', 'orderNumber')
      .where(
        'a."tenantId" = :tenantId AND a."purchaseId" IN (:...purchaseIds)',
        { tenantId, purchaseIds },
      )
      .orderBy('o."orderNumber"', 'ASC')
      .getRawMany<{ purchaseId: string; orderNumber: string }>();

    for (const row of rows) {
      const list = result.get(row.purchaseId) ?? [];
      list.push(row.orderNumber);
      result.set(row.purchaseId, list);
    }
    return result;
  }

  // ===== Helpers internos =====

  async loadLineBaseConversionsMap(
    manager: EntityManager,
    tenantId: string,
    lines: PurchaseLine[],
  ): Promise<
    Map<
      string,
      {
        baseUnitSymbol: string;
        factorScaled: bigint;
        factorFormatted: string;
        baseQuantityScaled: bigint;
        baseQuantityFormatted: string;
      }
    >
  > {
    const out = new Map<
      string,
      {
        baseUnitSymbol: string;
        factorScaled: bigint;
        factorFormatted: string;
        baseQuantityScaled: bigint;
        baseQuantityFormatted: string;
      }
    >();
    for (const line of lines) {
      const conv = await this.resolveLineBaseConversion(
        manager,
        tenantId,
        line,
      );
      if (conv) out.set(line.id, conv);
    }
    return out;
  }

  async resolveLineBaseConversion(
    manager: EntityManager,
    tenantId: string,
    line: PurchaseLine,
  ): Promise<{
    baseUnitSymbol: string;
    factorScaled: bigint;
    factorFormatted: string;
    baseQuantityScaled: bigint;
    baseQuantityFormatted: string;
  } | null> {
    if (!line.unitOfMeasureId) return null;

    const lineUnit = await manager.getRepository(UnitOfMeasure).findOne({
      where: { id: line.unitOfMeasureId },
    });
    if (!lineUnit) return null;

    let targetBaseUnit: UnitOfMeasure | null = null;
    let factorScaled: bigint | null = null;

    if (line.productId) {
      const product = await manager.getRepository(Product).findOne({
        where: { id: line.productId, tenantId },
      });
      if (product && product.baseUnitId !== line.unitOfMeasureId) {
        const eq = await manager.getRepository(ProductUnitEquivalence).findOne({
          where: {
            tenantId,
            productId: product.id,
            baseUnitId: product.baseUnitId,
            unitId: line.unitOfMeasureId,
            isActive: true,
          },
        });
        targetBaseUnit = await manager.getRepository(UnitOfMeasure).findOne({
          where: { id: product.baseUnitId },
        });
        if (eq) {
          factorScaled = parseScaledDecimal(eq.factor, 'factor equivalencia');
        }
      }
    }

    if (!targetBaseUnit && !lineUnit.isBaseUnit) {
      targetBaseUnit = await manager
        .createQueryBuilder(UnitOfMeasure, 'u')
        .where('u.dimension = :dimension AND u."isBaseUnit" = true', {
          dimension: lineUnit.dimension,
        })
        .andWhere('(u."tenantId" IS NULL OR u."tenantId" = :tenantId)', {
          tenantId,
        })
        .orderBy('u."tenantId"', 'DESC')
        .getOne();
    }

    if (
      !targetBaseUnit ||
      targetBaseUnit.id === lineUnit.id ||
      targetBaseUnit.symbol === lineUnit.symbol
    ) {
      return null;
    }

    if (
      factorScaled === null &&
      lineUnit.dimension === targetBaseUnit.dimension
    ) {
      const lFactor = parseScaledDecimal(
        lineUnit.conversionFactor,
        'factor unidad compra',
      );
      const bFactor = parseScaledDecimal(
        targetBaseUnit.conversionFactor,
        'factor unidad base',
      );
      if (bFactor > 0n) {
        factorScaled =
          (lFactor * 10n ** BigInt(FACTOR_SCALE) + bFactor / 2n) / bFactor;
      }
    }

    if (
      factorScaled === null ||
      factorScaled <= 0n ||
      factorScaled === 10n ** BigInt(FACTOR_SCALE)
    ) {
      return null;
    }

    const lineQtyScaled = parsePositiveQuantity(line.quantity).scaled;
    const baseQtyScaled =
      (lineQtyScaled * factorScaled + 10n ** BigInt(FACTOR_SCALE) / 2n) /
      10n ** BigInt(FACTOR_SCALE);

    return {
      baseUnitSymbol: targetBaseUnit.symbol,
      factorScaled,
      factorFormatted: formatScaledDecimal(factorScaled),
      baseQuantityScaled: baseQtyScaled,
      baseQuantityFormatted: this.trimQuantity(
        formatScaledBigInt(baseQtyScaled, QTY_SCALE),
      ),
    };
  }

  isStockReceivableLine(
    line: Pick<
      PurchaseLine,
      'itemType' | 'lineKind' | 'inventoryControlSnapshot' | 'destination'
    >,
  ): boolean {
    return (
      line.itemType === PurchaseLineItemType.CATALOG &&
      line.lineKind === PurchaseLineKind.GOOD &&
      line.inventoryControlSnapshot !== String(InventoryControl.NONE) &&
      line.destination !== PurchaseDestination.INTERNAL_CONSUMPTION
    );
  }

  private deriveReceptionStatus(
    lines: PurchaseLine[],
  ): PurchaseReceptionStatus {
    const receivable = lines.filter((l) => this.isStockReceivableLine(l));
    if (!receivable.length) return PurchaseReceptionStatus.NOT_APPLICABLE;

    let anyReceived = false;
    let allReceived = true;
    for (const l of receivable) {
      const total = parsePositiveQuantity(l.quantity).scaled;
      const rec = this.parseNonNegativeQuantity(l.receivedQuantity);
      if (rec > 0n) anyReceived = true;
      if (rec < total) allReceived = false;
    }

    if (allReceived) return PurchaseReceptionStatus.RECEIVED;
    if (anyReceived) return PurchaseReceptionStatus.PARTIAL;
    return PurchaseReceptionStatus.PENDING;
  }

  private async buildMovementLineSpec(
    manager: EntityManager,
    tenantId: string,
    warehouseId: string,
    locationId: string | null,
    product: Product,
    pLine: PurchaseLine,
    quantityFormatted: string,
  ): Promise<SystemMovementLineSpec> {
    const lineUnitId = pLine.unitOfMeasureId ?? product.baseUnitId;

    // 1. Misma unidad base del producto
    if (lineUnitId === product.baseUnitId) {
      return {
        warehouseId,
        locationId,
        variantId: pLine.variantId!,
        direction: InventoryMovementDirection.IN,
        quantity: quantityFormatted,
        unitId: product.baseUnitId,
        notes: `Recepción línea #${pLine.lineNumber}`,
      };
    }

    // 2. Equivalencia específica configurada en el producto
    const eq = await manager.getRepository(ProductUnitEquivalence).findOne({
      where: {
        tenantId,
        productId: product.id,
        baseUnitId: product.baseUnitId,
        unitId: lineUnitId,
        isActive: true,
      },
    });
    if (eq) {
      return {
        warehouseId,
        locationId,
        variantId: pLine.variantId!,
        direction: InventoryMovementDirection.IN,
        quantity: quantityFormatted,
        unitId: lineUnitId,
        unitEquivalenceId: eq.id,
        notes: `Recepción línea #${pLine.lineNumber}`,
      };
    }

    // 3. Conversión exacta automática por misma magnitud en catálogo de unidades (ej. docena -> unidad)
    const [lineUnit, baseUnit] = await Promise.all([
      manager.getRepository(UnitOfMeasure).findOne({
        where: { id: lineUnitId },
      }),
      manager.getRepository(UnitOfMeasure).findOne({
        where: { id: product.baseUnitId },
      }),
    ]);

    if (lineUnit && baseUnit && lineUnit.dimension === baseUnit.dimension) {
      const qtyScaled = parseScaledDecimal(quantityFormatted, 'cantidad');
      const lineFactor = parseScaledDecimal(
        lineUnit.conversionFactor,
        'factor unidad compra',
      );
      const baseFactor = parseScaledDecimal(
        baseUnit.conversionFactor,
        'factor unidad base',
      );
      if (baseFactor > 0n) {
        const convertedScaled =
          (qtyScaled * lineFactor + baseFactor / 2n) / baseFactor;
        const convertedStr = formatScaledDecimal(convertedScaled);
        if (!isZeroDecimal(convertedStr)) {
          return {
            warehouseId,
            locationId,
            variantId: pLine.variantId!,
            direction: InventoryMovementDirection.IN,
            quantity: convertedStr,
            unitId: product.baseUnitId,
            notes: `Recepción línea #${pLine.lineNumber} (${this.trimQuantity(quantityFormatted)} ${lineUnit.symbol} → ${this.trimQuantity(convertedStr)} ${baseUnit.symbol})`,
          };
        }
      }
    }

    throw new BadRequestException(
      `La unidad "${pLine.unitSymbolSnapshot}" de "${pLine.descriptionSnapshot}" no tiene una equivalencia compatible con la unidad base del producto en Inventario`,
    );
  }

  private async nextReceptionNumber(
    manager: EntityManager,
    tenantId: string,
  ): Promise<string> {
    const rows = await manager.query<{ prefix: string; lastNumber: number }[]>(
      `INSERT INTO "purchase_reception_sequences" ("tenantId", "prefix", "lastNumber", "updatedAt")
       VALUES ($1, 'REC', 1, now())
       ON CONFLICT ("tenantId")
       DO UPDATE SET
         "lastNumber" = "purchase_reception_sequences"."lastNumber" + 1,
         "updatedAt" = now()
       RETURNING "prefix", "lastNumber"`,
      [tenantId],
    );
    const seq = rows[0];
    return `${seq.prefix}-${String(seq.lastNumber).padStart(4, '0')}`;
  }

  private async recordEvent(
    manager: EntityManager,
    tenantId: string,
    purchaseId: string,
    eventType: PurchaseEventType,
    actorUserId: string,
    summary: string,
    metadata: Record<string, unknown>,
  ) {
    const repo = manager.getRepository(PurchaseEvent);
    await repo.save(
      repo.create({
        tenantId,
        purchaseId,
        eventType,
        actorUserId,
        summary,
        metadata,
      }),
    );

    await this.audit.log(
      tenantId,
      actorUserId,
      `PURCHASING_${eventType}`,
      'purchase',
      purchaseId,
      metadata,
      manager,
    );
  }

  private async loadActorsMap(
    manager: EntityManager,
    userIds: string[],
  ): Promise<Map<string, PurchaseActorDto>> {
    const map = new Map<string, PurchaseActorDto>();
    if (!userIds.length) return map;
    const users = await manager.getRepository(User).find({
      where: { id: In(userIds) },
    });
    for (const u of users) {
      const fullName =
        `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim() || u.email;
      const parts = fullName.split(/\s+/).filter(Boolean);
      const initials =
        parts.length >= 2
          ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
          : fullName.slice(0, 2).toUpperCase();
      map.set(u.id, {
        id: u.id,
        fullName,
        initials,
        email: u.email,
      });
    }
    return map;
  }

  private parseNonNegativeQuantity(raw: string): bigint {
    const clean = String(raw ?? '0')
      .trim()
      .replace(',', '.');
    const [intPart, fracPart = ''] = clean.split('.');
    const padded = fracPart.slice(0, QTY_SCALE).padEnd(QTY_SCALE, '0');
    const val = BigInt((intPart || '0') + padded);
    return val < 0n ? 0n : val;
  }

  private normalizeDateOnly(raw: string, label: string): string {
    const match = raw.trim().match(/^(\d{4}-\d{2}-\d{2})/);
    if (!match) {
      throw new BadRequestException(`${label} no tiene un formato válido`);
    }
    return match[1];
  }

  private trimQuantity(raw: string): string {
    const num = String(raw).trim();
    if (!num.includes('.')) return num;
    return num.replace(/\.?0+$/, '') || '0';
  }

  private async requireTenant(
    manager: EntityManager,
    userId: string,
    tenantId: string | undefined,
    permission: TenantPermission,
  ): Promise<Tenant> {
    await this.authorization.requirePermission(
      userId,
      tenantId,
      permission,
      manager,
    );
    const tenant = await manager
      .getRepository(Tenant)
      .findOne({ where: { id: tenantId } });
    if (!tenant || tenant.status !== TenantStatus.ACTIVE) {
      throw new ForbiddenException('La empresa seleccionada no está activa');
    }
    return tenant;
  }
}

export { FACTOR_SCALE };
