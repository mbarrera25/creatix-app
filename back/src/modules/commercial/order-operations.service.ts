import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import {
  CancellationReturnReason,
  CancellationReturnReasonType,
} from '../catalogs/cancellation-return-reason.entity';
import { Currency } from '../catalogs/currency.entity';
import { ExchangeRatesService } from '../catalogs/exchange-rates/exchange-rates.service';
import {
  CaptureMethod,
  Provider,
} from '../catalogs/exchange-rates/exchange-rate.types';
import { TenantCurrency } from '../catalogs/tenant-currency.entity';
import { AuditService } from '../tenants/audit.service';
import { TenantMembership } from '../tenants/tenant-membership.entity';
import { Tenant, TenantStatus } from '../tenants/tenant.entity';
import { User } from '../tenants/user.entity';
import {
  CommercialAuthorizationService,
  CommercialPermission,
} from './commercial-authorization.service';
import {
  normalizeMultilineOptionalText,
  normalizeTextKey,
} from './commercial-normalization';
import {
  convertMoneyByRate,
  formatMoney,
  parseNonNegativeMoney,
  parsePositiveExchangeRate,
  parsePositiveQuantity,
} from './order-decimal';
import {
  ALLOWED_DELIVERY_EVIDENCE_MIMES,
  CancelOrderDto,
  MAX_DELIVERY_EVIDENCE_BYTES,
  OrderDeliveryResponseDto,
  OrderPaymentResponseDto,
  RecordOrderDeliveryDto,
  RecordOrderPaymentDto,
  ReverseOrderPaymentDto,
  UpdateOrderDeliveryStatusDto,
  UpdateOrderProductionStatusDto,
} from './order-operations.dto';
import {
  OrderDelivery,
  OrderDeliveryLine,
  OrderDeliveryStatus,
  OrderPayment,
  OrderPaymentRecordStatus,
} from './order-operations.entity';
import {
  Order,
  OrderEvent,
  OrderEventType,
  OrderLine,
  OrderPaymentStatus,
  OrderStatus,
} from './order.entity';

function roundDecimalString(value: string, maxDecimals: number): string {
  const [intPart, fracPart = ''] = value.split('.');
  if (fracPart.length <= maxDecimals) {
    return `${intPart}.${fracPart.padEnd(maxDecimals, '0')}`;
  }
  const kept = fracPart.slice(0, maxDecimals);
  const nextDigit = Number(fracPart[maxDecimals] ?? '0');
  let units = BigInt(intPart + kept);
  if (nextDigit >= 5) units += 1n;
  const factor = 10n ** BigInt(maxDecimals);
  return `${(units / factor).toString()}.${(units % factor)
    .toString()
    .padStart(maxDecimals, '0')}`;
}

function trimQuantity(value: string): string {
  const num = String(value ?? '0').trim();
  if (!num.includes('.')) return num;
  return num.replace(/\.?0+$/, '') || '0';
}

function parseQtyScaled(raw: string): bigint {
  const text = String(raw ?? '0')
    .trim()
    .replace(',', '.');
  const [intPart, fracPart = ''] = text.split('.');
  return BigInt(intPart + fracPart.padEnd(4, '0').slice(0, 4));
}

function formatQtyScaled(scaled: bigint): string {
  const factor = 10000n;
  const intPart = scaled / factor;
  const fracPart = (scaled % factor).toString().padStart(4, '0');
  return `${intPart.toString()}.${fracPart}`;
}

@Injectable()
export class OrderOperationsService {
  constructor(
    private readonly database: DataSource,
    private readonly authorization: CommercialAuthorizationService,
    private readonly audit: AuditService,
    private readonly exchangeRates: ExchangeRatesService,
  ) {}

  // ===== PAGOS Y ABONOS (CREAT-47) =====

  async recordPayment(
    userId: string,
    tenantId: string | undefined,
    orderId: string,
    dto: RecordOrderPaymentDto,
  ): Promise<OrderPaymentResponseDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        CommercialPermission.ORDERS_PAYMENTS_MANAGE,
      );
      const order = await this.requireOrder(manager, tenant.id, orderId, true);

      if (order.status === OrderStatus.DRAFT) {
        throw new BadRequestException(
          'Debes confirmar el pedido antes de registrar pagos o abonos',
        );
      }
      if (order.status === OrderStatus.CANCELLED) {
        throw new BadRequestException(
          'No se pueden registrar pagos en un pedido cancelado',
        );
      }

      const amount = parseNonNegativeMoney(dto.amount, 'El monto del pago');
      if (amount.scaled <= 0n) {
        throw new BadRequestException(
          'El monto del pago debe ser mayor que cero',
        );
      }

      const enabledCurrency = await manager
        .getRepository(TenantCurrency)
        .findOne({
          where: {
            tenantId: tenant.id,
            currencyId: dto.currencyId,
            enabled: true,
          },
        });
      const paymentCurrency = await manager
        .getRepository(Currency)
        .findOne({ where: { id: dto.currencyId } });
      if (!paymentCurrency || !enabledCurrency) {
        throw new BadRequestException(
          'La moneda del pago no está habilitada para la empresa activa',
        );
      }

      const paymentDate = this.normalizeDateOnly(
        dto.paymentDate ?? new Date().toISOString().slice(0, 10),
        'La fecha del pago',
      );

      // Resolver tasa histórica paymentCurrency -> orderCurrency
      let exchangeRateId: string | null = null;
      let rateToOrderStr = '1.00000000';
      let orderCurrencyAmountStr = amount.formatted;

      if (paymentCurrency.id !== order.currencyId) {
        if (dto.exchangeRateToOrder && dto.exchangeRateToOrder.trim() !== '') {
          rateToOrderStr = parsePositiveExchangeRate(
            dto.exchangeRateToOrder,
            'La tasa hacia la moneda del pedido',
          ).formatted;
        } else {
          const resolved = await this.resolvePairRate(
            manager,
            tenant.id,
            paymentCurrency.id,
            order.currencyId,
            paymentDate,
          );
          if (!resolved.rate) {
            throw new BadRequestException(
              `No hay tasa vigente registrada para convertir ${paymentCurrency.code} a ${order.currencyCode} en la fecha ${paymentDate}. Ingresa la tasa histórica manualmente.`,
            );
          }
          exchangeRateId = resolved.rateId;
          rateToOrderStr = resolved.rate;
        }
        orderCurrencyAmountStr = convertMoneyByRate(
          amount.scaled,
          rateToOrderStr,
        );
      }

      const orderCredited = parseNonNegativeMoney(
        orderCurrencyAmountStr,
        'El equivalente en moneda del pedido',
      );
      if (orderCredited.scaled <= 0n) {
        throw new BadRequestException(
          'El monto equivalente en la moneda del pedido debe ser mayor que cero',
        );
      }

      const currentBalance = parseNonNegativeMoney(order.balanceAmount);
      if (orderCredited.scaled > currentBalance.scaled) {
        throw new BadRequestException(
          `El pago (${orderCredited.formatted} ${order.currencyCode}) supera el saldo pendiente del pedido (${currentBalance.formatted} ${order.currencyCode})`,
        );
      }

      // Equivalencia histórica en VES (si existe moneda VES)
      const vesCurrency = await manager
        .getRepository(Currency)
        .findOne({ where: { code: 'VES' } });
      let vesRateStr: string | null = null;
      let vesAmountStr: string | null = null;
      if (vesCurrency) {
        if (paymentCurrency.id === vesCurrency.id) {
          vesRateStr = '1.00000000';
          vesAmountStr = amount.formatted;
        } else if (dto.vesExchangeRate && dto.vesExchangeRate.trim() !== '') {
          vesRateStr = parsePositiveExchangeRate(
            dto.vesExchangeRate,
            'La tasa hacia VES',
          ).formatted;
          vesAmountStr = convertMoneyByRate(amount.scaled, vesRateStr);
        } else {
          const vesResolved = await this.resolvePairRate(
            manager,
            tenant.id,
            paymentCurrency.id,
            vesCurrency.id,
            paymentDate,
          );
          if (vesResolved.rate) {
            vesRateStr = vesResolved.rate;
            vesAmountStr = convertMoneyByRate(amount.scaled, vesRateStr);
          }
        }
      }

      const cleanRef = dto.reference?.trim() || null;
      const normalizedRef = cleanRef ? normalizeTextKey(cleanRef) : null;
      const paymentRepo = manager.getRepository(OrderPayment);

      if (normalizedRef) {
        const duplicate = await paymentRepo.findOne({
          where: {
            tenantId: tenant.id,
            orderId: order.id,
            paymentMethod: dto.paymentMethod,
            normalizedReference: normalizedRef,
            status: OrderPaymentRecordStatus.POSTED,
          },
        });
        if (duplicate) {
          throw new ConflictException(
            'Ya existe un pago activo con la misma referencia y método en este pedido',
          );
        }
      }

      const savedPayment = await paymentRepo.save(
        paymentRepo.create({
          tenantId: tenant.id,
          orderId: order.id,
          paymentMethod: dto.paymentMethod,
          currencyId: paymentCurrency.id,
          currencyCode: paymentCurrency.code,
          amount: amount.formatted,
          exchangeRateId,
          exchangeRateToOrder: rateToOrderStr,
          orderCurrencyAmount: orderCredited.formatted,
          vesExchangeRate: vesRateStr,
          vesEquivalentAmount: vesAmountStr,
          reference: cleanRef,
          normalizedReference: normalizedRef,
          paymentDate,
          notes: normalizeMultilineOptionalText(dto.notes),
          status: OrderPaymentRecordStatus.POSTED,
          recordedByUserId: userId,
          reversedAt: null,
          reversedByUserId: null,
          reversalReason: null,
        }),
      );

      // Recalcular saldo y paymentStatus derivados sin alterar ownerUserId
      await this.recalculateOrderPayments(manager, order, userId);

      await this.recordOrderEvent(
        manager,
        tenant.id,
        order.id,
        OrderEventType.ORDER_PAYMENT_RECORDED,
        userId,
        `Pago registrado: ${savedPayment.amount} ${savedPayment.currencyCode} (${savedPayment.orderCurrencyAmount} ${order.currencyCode})`,
        {
          paymentId: savedPayment.id,
          paymentMethod: savedPayment.paymentMethod,
          currencyCode: savedPayment.currencyCode,
          amount: savedPayment.amount,
          orderCurrencyAmount: savedPayment.orderCurrencyAmount,
          vesEquivalentAmount: savedPayment.vesEquivalentAmount,
          reference: savedPayment.reference,
          paymentStatus: order.paymentStatus,
          balanceAmount: order.balanceAmount,
        },
      );

      const list = await this.loadPaymentsForOrder(
        manager,
        tenant.id,
        order.id,
      );
      return list.find((p) => p.id === savedPayment.id)!;
    });
  }

  async reversePayment(
    userId: string,
    tenantId: string | undefined,
    orderId: string,
    paymentId: string,
    dto: ReverseOrderPaymentDto,
  ): Promise<OrderPaymentResponseDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        CommercialPermission.ORDERS_PAYMENTS_REVERSE,
      );
      const order = await this.requireOrder(manager, tenant.id, orderId, true);

      const paymentRepo = manager.getRepository(OrderPayment);
      const payment = await paymentRepo.findOne({
        where: { id: paymentId, tenantId: tenant.id, orderId: order.id },
      });
      if (!payment) {
        throw new NotFoundException('Pago no encontrado en este pedido');
      }
      if (payment.status === OrderPaymentRecordStatus.REVERSED) {
        throw new BadRequestException('Este pago ya fue revertido');
      }

      const reason = dto.reason.trim();
      if (reason.length < 3) {
        throw new BadRequestException(
          'Debes indicar un motivo para revertir el pago',
        );
      }

      payment.status = OrderPaymentRecordStatus.REVERSED;
      payment.reversedAt = new Date();
      payment.reversedByUserId = userId;
      payment.reversalReason = reason;
      await paymentRepo.save(payment);

      await this.recalculateOrderPayments(manager, order, userId);

      await this.recordOrderEvent(
        manager,
        tenant.id,
        order.id,
        OrderEventType.ORDER_PAYMENT_REVERSED,
        userId,
        `Pago revertido: ${payment.amount} ${payment.currencyCode} (${reason})`,
        {
          paymentId: payment.id,
          amount: payment.amount,
          currencyCode: payment.currencyCode,
          orderCurrencyAmount: payment.orderCurrencyAmount,
          reversalReason: reason,
          paymentStatus: order.paymentStatus,
          balanceAmount: order.balanceAmount,
        },
      );

      const list = await this.loadPaymentsForOrder(
        manager,
        tenant.id,
        order.id,
      );
      return list.find((p) => p.id === payment.id)!;
    });
  }

  // ===== ESTADOS DE PRODUCCIÓN Y CANCELACIÓN (CREAT-48) =====

  async updateProductionStatus(
    userId: string,
    tenantId: string | undefined,
    orderId: string,
    dto: UpdateOrderProductionStatusDto,
  ): Promise<void> {
    await this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        CommercialPermission.ORDERS_PRODUCTION_MANAGE,
      );
      const order = await this.requireOrder(manager, tenant.id, orderId, true);
      if (order.status === OrderStatus.CANCELLED) {
        throw new BadRequestException(
          'No se puede cambiar el estado de producción de un pedido cancelado',
        );
      }

      const previous = order.productionStatus;
      if (previous === dto.productionStatus) return;

      order.productionStatus = dto.productionStatus;
      order.updatedByUserId = userId;
      await manager.getRepository(Order).save(order);

      const notes = normalizeMultilineOptionalText(dto.notes);
      await this.recordOrderEvent(
        manager,
        tenant.id,
        order.id,
        OrderEventType.ORDER_STATUS_CHANGED,
        userId,
        `Producción actualizada: ${previous} → ${dto.productionStatus}`,
        {
          field: 'productionStatus',
          previousProductionStatus: previous,
          newProductionStatus: dto.productionStatus,
          notes,
        },
      );
    });
  }

  async cancelOrder(
    userId: string,
    tenantId: string | undefined,
    orderId: string,
    dto: CancelOrderDto,
  ): Promise<void> {
    await this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        CommercialPermission.ORDERS_CANCEL,
      );
      const order = await this.requireOrder(manager, tenant.id, orderId, true);

      if (order.status === OrderStatus.CANCELLED) {
        throw new BadRequestException('El pedido ya se encuentra cancelado');
      }
      if (order.status === OrderStatus.DELIVERED) {
        throw new BadRequestException(
          'No se puede cancelar un pedido que ya fue entregado',
        );
      }

      // Control de pagos activos antes de cancelar
      const activePaid = parseNonNegativeMoney(order.paidAmount);
      if (activePaid.scaled > 0n) {
        throw new BadRequestException(
          `El pedido tiene abonos activos por ${activePaid.formatted} ${order.currencyCode}. Revierte los pagos vigentes antes de cancelar.`,
        );
      }

      // ADR-0005: validar tenant, estado activo, tipo CANCELLATION y observaciones obligatorias
      const reason = await manager
        .getRepository(CancellationReturnReason)
        .findOne({
          where: { id: dto.reasonId, tenantId: tenant.id },
        });
      if (!reason) {
        throw new BadRequestException(
          'El motivo de cancelación no pertenece a la empresa activa',
        );
      }
      if (!reason.isActive) {
        throw new BadRequestException(
          'El motivo de cancelación seleccionado está inactivo',
        );
      }
      if (reason.type !== CancellationReturnReasonType.CANCELLATION) {
        throw new BadRequestException(
          'El motivo seleccionado no corresponde a cancelaciones',
        );
      }

      const observations = normalizeMultilineOptionalText(dto.observations);
      if (reason.requiresObservations && !observations) {
        throw new BadRequestException(
          `El motivo "${reason.name}" exige ingresar observaciones de cancelación`,
        );
      }

      // Registrar uso del motivo en la misma transacción (ADR-0005)
      await manager.query(
        `INSERT INTO "cancellation_return_reason_uses" ("tenantId", "reasonId", "type")
         VALUES ($1, $2, $3)
         ON CONFLICT DO NOTHING`,
        [tenant.id, reason.id, CancellationReturnReasonType.CANCELLATION],
      );

      const previousStatus = order.status;
      const reversedCount = await manager.getRepository(OrderPayment).count({
        where: {
          tenantId: tenant.id,
          orderId: order.id,
          status: OrderPaymentRecordStatus.REVERSED,
        },
      });

      order.status = OrderStatus.CANCELLED;
      order.cancelledAt = new Date();
      order.cancelledByUserId = userId;
      order.cancellationReasonId = reason.id;
      order.cancellationReasonNameSnapshot = reason.name;
      order.cancellationObservations = observations;
      if (reversedCount > 0) {
        order.paymentStatus = OrderPaymentStatus.REFUNDED;
      }
      order.updatedByUserId = userId;
      await manager.getRepository(Order).save(order);

      await this.recordOrderEvent(
        manager,
        tenant.id,
        order.id,
        OrderEventType.ORDER_CANCELLED,
        userId,
        `Pedido cancelado · Motivo: ${reason.name}`,
        {
          previousStatus,
          newStatus: OrderStatus.CANCELLED,
          reasonId: reason.id,
          reasonName: reason.name,
          observations,
        },
      );
    });
  }

  // ===== GESTIÓN DE ENTREGAS Y EVIDENCIA PRIVADA (CREAT-49) =====

  async recordDelivery(
    userId: string,
    tenantId: string | undefined,
    orderId: string,
    dto: RecordOrderDeliveryDto,
  ): Promise<OrderDeliveryResponseDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        CommercialPermission.ORDERS_DELIVERIES_MANAGE,
      );
      const order = await this.requireOrder(manager, tenant.id, orderId, true);

      if (order.status === OrderStatus.DRAFT) {
        throw new BadRequestException(
          'Debes confirmar el pedido antes de registrar entregas',
        );
      }
      if (order.status === OrderStatus.CANCELLED) {
        throw new BadRequestException(
          'No se pueden registrar entregas en un pedido cancelado',
        );
      }

      const deliveryRepo = manager.getRepository(OrderDelivery);
      const idempotencyKey = dto.idempotencyKey?.trim() || null;
      if (idempotencyKey) {
        const existing = await deliveryRepo.findOne({
          where: { tenantId: tenant.id, orderId: order.id, idempotencyKey },
        });
        if (existing) {
          const list = await this.loadDeliveriesForOrder(
            manager,
            tenant.id,
            order.id,
          );
          return list.find((d) => d.id === existing.id)!;
        }
      }

      let logisticsName: string | null = null;
      const logisticsUserId = dto.logisticsResponsibleUserId || null;
      if (logisticsUserId) {
        const membership = await manager
          .getRepository(TenantMembership)
          .findOne({
            where: {
              tenantId: tenant.id,
              userId: logisticsUserId,
              isActive: true,
            },
          });
        if (!membership) {
          throw new BadRequestException(
            'El responsable logístico seleccionado no es un miembro activo de la empresa',
          );
        }
        const u = await manager
          .getRepository(User)
          .findOne({ where: { id: logisticsUserId } });
        logisticsName = u
          ? `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim() || u.email
          : 'Miembro activo';
      }

      const orderLines = await manager.getRepository(OrderLine).find({
        where: { tenantId: tenant.id, orderId: order.id },
      });
      const lineMap = new Map(orderLines.map((l) => [l.id, l]));

      // Evitar líneas duplicadas en la misma solicitud
      const seenLines = new Set<string>();
      const preparedItems: {
        orderLine: OrderLine;
        qtyScaled: bigint;
        qtyFormatted: string;
      }[] = [];

      for (const item of dto.lines) {
        if (seenLines.has(item.orderLineId)) {
          throw new BadRequestException(
            'No puedes repetir la misma línea del pedido dentro de una misma entrega',
          );
        }
        seenLines.add(item.orderLineId);
        const orderLine = lineMap.get(item.orderLineId);
        if (!orderLine) {
          throw new BadRequestException(
            'Una de las líneas indicadas no pertenece a este pedido',
          );
        }
        const parsed = parsePositiveQuantity(item.quantity);
        const orderedScaled = parseQtyScaled(orderLine.quantity);
        const deliveredScaled = parseQtyScaled(orderLine.deliveredQuantity);
        if (deliveredScaled + parsed.scaled > orderedScaled) {
          throw new BadRequestException(
            `La cantidad a entregar de "${orderLine.productNameSnapshot}" supera el saldo pendiente de entrega`,
          );
        }
        preparedItems.push({
          orderLine,
          qtyScaled: parsed.scaled,
          qtyFormatted: parsed.formatted,
        });
      }

      const status = dto.status ?? OrderDeliveryStatus.DELIVERED;
      const scheduledDate = dto.scheduledDate
        ? this.normalizeDateOnly(dto.scheduledDate, 'La fecha prevista')
        : order.estimatedDeliveryDate;
      const actualDeliveryDate =
        status === OrderDeliveryStatus.DELIVERED
          ? this.normalizeDateOnly(
              dto.actualDeliveryDate ?? new Date().toISOString().slice(0, 10),
              'La fecha real de entrega',
            )
          : dto.actualDeliveryDate
            ? this.normalizeDateOnly(
                dto.actualDeliveryDate,
                'La fecha real de entrega',
              )
            : null;

      const existingCount = await deliveryRepo.count({
        where: { tenantId: tenant.id, orderId: order.id },
      });

      const savedDelivery = await deliveryRepo.save(
        deliveryRepo.create({
          tenantId: tenant.id,
          orderId: order.id,
          deliveryNumber: existingCount + 1,
          deliveryMethodId: order.deliveryMethodId,
          deliveryMethodNameSnapshot:
            order.deliveryMethodSnapshot?.name ?? null,
          deliverySnapshot: order.deliverySnapshot,
          scheduledDate,
          actualDeliveryDate,
          status,
          trackingNumber: dto.trackingNumber?.trim() || null,
          courierAgency:
            dto.courierAgency?.trim() ||
            order.deliverySnapshot?.courierAgency ||
            null,
          logisticsResponsibleUserId: logisticsUserId,
          logisticsResponsibleName: logisticsName,
          receivedByName: dto.receivedByName?.trim() || null,
          notes: normalizeMultilineOptionalText(dto.notes),
          idempotencyKey,
          evidenceFileName: null,
          evidenceMimeType: null,
          evidenceSizeBytes: null,
          evidenceContent: null,
          recordedByUserId: userId,
        }),
      );

      const delLineRepo = manager.getRepository(OrderDeliveryLine);
      await delLineRepo.save(
        preparedItems.map((p) =>
          delLineRepo.create({
            tenantId: tenant.id,
            deliveryId: savedDelivery.id,
            orderLineId: p.orderLine.id,
            productNameSnapshot: p.orderLine.productNameSnapshot,
            variantLabelSnapshot: p.orderLine.variantLabelSnapshot,
            quantity: p.qtyFormatted,
          }),
        ),
      );

      if (status === OrderDeliveryStatus.DELIVERED) {
        await this.applyDeliveredQuantities(
          manager,
          order,
          orderLines,
          preparedItems.map((p) => ({
            orderLineId: p.orderLine.id,
            qtyScaled: p.qtyScaled,
          })),
          userId,
        );
      }

      await this.recordOrderEvent(
        manager,
        tenant.id,
        order.id,
        OrderEventType.ORDER_DELIVERY_RECORDED,
        userId,
        `Entrega #${savedDelivery.deliveryNumber} registrada (${status})`,
        {
          deliveryId: savedDelivery.id,
          deliveryNumber: savedDelivery.deliveryNumber,
          status,
          trackingNumber: savedDelivery.trackingNumber,
          logisticsResponsibleUserId: logisticsUserId,
          linesCount: preparedItems.length,
          orderStatus: order.status,
        },
      );

      const list = await this.loadDeliveriesForOrder(
        manager,
        tenant.id,
        order.id,
      );
      return list.find((d) => d.id === savedDelivery.id)!;
    });
  }

  async updateDeliveryStatus(
    userId: string,
    tenantId: string | undefined,
    orderId: string,
    deliveryId: string,
    dto: UpdateOrderDeliveryStatusDto,
  ): Promise<OrderDeliveryResponseDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        CommercialPermission.ORDERS_DELIVERIES_MANAGE,
      );
      const order = await this.requireOrder(manager, tenant.id, orderId, true);
      if (order.status === OrderStatus.CANCELLED) {
        throw new BadRequestException(
          'No se puede actualizar una entrega de un pedido cancelado',
        );
      }

      const deliveryRepo = manager.getRepository(OrderDelivery);
      const delivery = await deliveryRepo.findOne({
        where: { id: deliveryId, tenantId: tenant.id, orderId: order.id },
      });
      if (!delivery) {
        throw new NotFoundException('Entrega no encontrada en este pedido');
      }

      const previousStatus = delivery.status;
      if (previousStatus === OrderDeliveryStatus.DELIVERED) {
        throw new BadRequestException(
          'Una entrega ya completada no puede cambiar de estado',
        );
      }

      delivery.status = dto.status;
      if (dto.trackingNumber !== undefined) {
        delivery.trackingNumber = dto.trackingNumber?.trim() || null;
      }
      if (dto.receivedByName !== undefined) {
        delivery.receivedByName = dto.receivedByName?.trim() || null;
      }
      if (dto.notes !== undefined) {
        delivery.notes = normalizeMultilineOptionalText(dto.notes);
      }
      if (dto.status === OrderDeliveryStatus.DELIVERED) {
        delivery.actualDeliveryDate = this.normalizeDateOnly(
          dto.actualDeliveryDate ?? new Date().toISOString().slice(0, 10),
          'La fecha real de entrega',
        );
      }
      await deliveryRepo.save(delivery);

      if (dto.status === OrderDeliveryStatus.DELIVERED) {
        const [orderLines, delLines] = await Promise.all([
          manager
            .getRepository(OrderLine)
            .find({ where: { tenantId: tenant.id, orderId: order.id } }),
          manager
            .getRepository(OrderDeliveryLine)
            .find({ where: { tenantId: tenant.id, deliveryId: delivery.id } }),
        ]);
        await this.applyDeliveredQuantities(
          manager,
          order,
          orderLines,
          delLines.map((dl) => ({
            orderLineId: dl.orderLineId,
            qtyScaled: parseQtyScaled(dl.quantity),
          })),
          userId,
        );
      }

      await this.recordOrderEvent(
        manager,
        tenant.id,
        order.id,
        OrderEventType.ORDER_DELIVERY_RECORDED,
        userId,
        `Entrega #${delivery.deliveryNumber}: ${previousStatus} → ${dto.status}`,
        {
          deliveryId: delivery.id,
          previousStatus,
          newStatus: dto.status,
          orderStatus: order.status,
        },
      );

      const list = await this.loadDeliveriesForOrder(
        manager,
        tenant.id,
        order.id,
      );
      return list.find((d) => d.id === delivery.id)!;
    });
  }

  async uploadDeliveryEvidence(
    userId: string,
    tenantId: string | undefined,
    orderId: string,
    deliveryId: string,
    file?: {
      originalname: string;
      mimetype: string;
      size: number;
      buffer: Buffer;
    },
  ): Promise<OrderDeliveryResponseDto> {
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException(
        'Debes adjuntar un archivo de evidencia válido',
      );
    }
    if (file.buffer.length > MAX_DELIVERY_EVIDENCE_BYTES) {
      throw new BadRequestException(
        'La evidencia supera el tamaño máximo permitido de 10 MB',
      );
    }
    if (!ALLOWED_DELIVERY_EVIDENCE_MIMES.has(file.mimetype)) {
      throw new BadRequestException(
        'Formato no permitido para evidencia. Usa PNG, JPG, WEBP o PDF.',
      );
    }

    const safeName = Array.from(file.originalname || 'evidencia')
      .map((ch) => (ch.charCodeAt(0) < 32 ? '_' : ch))
      .join('')
      .replace(/[/\\<>:"|?*]/g, '_')
      .trim()
      .slice(0, 200);

    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        CommercialPermission.ORDERS_DELIVERIES_MANAGE,
      );
      await this.requireOrder(manager, tenant.id, orderId, true);

      const deliveryRepo = manager.getRepository(OrderDelivery);
      const delivery = await deliveryRepo.findOne({
        where: { id: deliveryId, tenantId: tenant.id, orderId },
      });
      if (!delivery) {
        throw new NotFoundException('Entrega no encontrada en este pedido');
      }

      delivery.evidenceFileName = safeName || 'evidencia';
      delivery.evidenceMimeType = file.mimetype;
      delivery.evidenceSizeBytes = file.buffer.length;
      delivery.evidenceContent = file.buffer;
      await deliveryRepo.save(delivery);

      await this.recordOrderEvent(
        manager,
        tenant.id,
        orderId,
        OrderEventType.ORDER_DELIVERY_RECORDED,
        userId,
        `Evidencia "${delivery.evidenceFileName}" adjuntada a entrega #${delivery.deliveryNumber}`,
        {
          deliveryId: delivery.id,
          evidenceFileName: delivery.evidenceFileName,
          evidenceMimeType: delivery.evidenceMimeType,
        },
      );

      const list = await this.loadDeliveriesForOrder(
        manager,
        tenant.id,
        orderId,
      );
      return list.find((d) => d.id === delivery.id)!;
    });
  }

  async downloadDeliveryEvidence(
    userId: string,
    tenantId: string | undefined,
    orderId: string,
    deliveryId: string,
  ): Promise<{ buffer: Buffer; mimeType: string; fileName: string }> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        CommercialPermission.ORDERS_VIEW,
      );
      const delivery = await manager.getRepository(OrderDelivery).findOne({
        select: {
          id: true,
          evidenceFileName: true,
          evidenceMimeType: true,
          evidenceContent: true,
        },
        where: { id: deliveryId, tenantId: tenant.id, orderId },
      });
      if (!delivery || !delivery.evidenceContent) {
        throw new NotFoundException('Evidencia de entrega no encontrada');
      }
      return {
        buffer: delivery.evidenceContent,
        mimeType: delivery.evidenceMimeType || 'application/octet-stream',
        fileName: delivery.evidenceFileName || 'evidencia',
      };
    });
  }

  // ===== HIDRATACIÓN COMPARTIDA PARA OrdersService =====

  async loadPaymentsForOrder(
    manager: EntityManager,
    tenantId: string,
    orderId: string,
  ): Promise<OrderPaymentResponseDto[]> {
    const payments = await manager.getRepository(OrderPayment).find({
      where: { tenantId, orderId },
      order: { paymentDate: 'DESC', createdAt: 'DESC' },
    });
    if (!payments.length) return [];

    const userIds = Array.from(
      new Set(
        payments.flatMap((p) =>
          [p.recordedByUserId, p.reversedByUserId].filter(
            (v): v is string => !!v,
          ),
        ),
      ),
    );
    const namesMap = await this.loadUserNames(manager, userIds);

    return payments.map((p) => ({
      id: p.id,
      orderId: p.orderId,
      paymentMethod: p.paymentMethod,
      currencyId: p.currencyId,
      currencyCode: p.currencyCode,
      amount: p.amount,
      exchangeRateId: p.exchangeRateId,
      exchangeRateToOrder: p.exchangeRateToOrder,
      orderCurrencyAmount: p.orderCurrencyAmount,
      vesExchangeRate: p.vesExchangeRate,
      vesEquivalentAmount: p.vesEquivalentAmount,
      reference: p.reference,
      paymentDate: p.paymentDate,
      notes: p.notes,
      status: p.status,
      recordedByUserId: p.recordedByUserId,
      recordedByName: namesMap.get(p.recordedByUserId) ?? 'Usuario',
      reversedAt: p.reversedAt,
      reversedByUserId: p.reversedByUserId,
      reversedByName: p.reversedByUserId
        ? (namesMap.get(p.reversedByUserId) ?? 'Usuario')
        : null,
      reversalReason: p.reversalReason,
      createdAt: p.createdAt,
    }));
  }

  async loadDeliveriesForOrder(
    manager: EntityManager,
    tenantId: string,
    orderId: string,
  ): Promise<OrderDeliveryResponseDto[]> {
    const deliveries = await manager.getRepository(OrderDelivery).find({
      where: { tenantId, orderId },
      order: { deliveryNumber: 'DESC', createdAt: 'DESC' },
    });
    if (!deliveries.length) return [];

    const deliveryIds = deliveries.map((d) => d.id);
    const userIds = Array.from(
      new Set(deliveries.map((d) => d.recordedByUserId)),
    );

    const [lines, namesMap] = await Promise.all([
      manager.getRepository(OrderDeliveryLine).find({
        where: { tenantId, deliveryId: In(deliveryIds) },
      }),
      this.loadUserNames(manager, userIds),
    ]);

    const linesByDelivery = new Map<string, OrderDeliveryLine[]>();
    for (const l of lines) {
      const arr = linesByDelivery.get(l.deliveryId) ?? [];
      arr.push(l);
      linesByDelivery.set(l.deliveryId, arr);
    }

    return deliveries.map((d) => ({
      id: d.id,
      orderId: d.orderId,
      deliveryNumber: d.deliveryNumber,
      deliveryMethodId: d.deliveryMethodId,
      deliveryMethodNameSnapshot: d.deliveryMethodNameSnapshot,
      deliverySnapshot: d.deliverySnapshot,
      scheduledDate: d.scheduledDate,
      actualDeliveryDate: d.actualDeliveryDate,
      status: d.status,
      trackingNumber: d.trackingNumber,
      courierAgency: d.courierAgency,
      logisticsResponsibleUserId: d.logisticsResponsibleUserId,
      logisticsResponsibleName: d.logisticsResponsibleName,
      receivedByName: d.receivedByName,
      notes: d.notes,
      hasEvidence: Boolean(d.evidenceFileName),
      evidenceFileName: d.evidenceFileName,
      evidenceMimeType: d.evidenceMimeType,
      recordedByUserId: d.recordedByUserId,
      recordedByName: namesMap.get(d.recordedByUserId) ?? 'Usuario',
      lines: (linesByDelivery.get(d.id) ?? []).map((l) => ({
        id: l.id,
        orderLineId: l.orderLineId,
        productNameSnapshot: l.productNameSnapshot,
        variantLabelSnapshot: l.variantLabelSnapshot,
        quantity: trimQuantity(l.quantity),
      })),
      createdAt: d.createdAt,
    }));
  }

  // ===== Helpers internos =====

  private async recalculateOrderPayments(
    manager: EntityManager,
    order: Order,
    actorUserId: string,
  ) {
    const payments = await manager.getRepository(OrderPayment).find({
      where: { tenantId: order.tenantId, orderId: order.id },
    });

    let paidScaled = 0n;
    let hasReversed = false;
    for (const p of payments) {
      if (p.status === OrderPaymentRecordStatus.POSTED) {
        paidScaled += parseNonNegativeMoney(p.orderCurrencyAmount).scaled;
      } else {
        hasReversed = true;
      }
    }

    const totalScaled = parseNonNegativeMoney(order.totalAmount).scaled;
    const balanceScaled =
      totalScaled > paidScaled ? totalScaled - paidScaled : 0n;

    order.paidAmount = formatMoney(paidScaled);
    order.balanceAmount = formatMoney(balanceScaled);
    if (paidScaled === 0n) {
      order.paymentStatus =
        order.status === OrderStatus.CANCELLED && hasReversed
          ? OrderPaymentStatus.REFUNDED
          : OrderPaymentStatus.UNPAID;
    } else if (paidScaled < totalScaled) {
      order.paymentStatus = OrderPaymentStatus.PARTIAL;
    } else {
      order.paymentStatus = OrderPaymentStatus.PAID;
    }
    order.updatedByUserId = actorUserId;
    await manager.getRepository(Order).save(order);
  }

  private async applyDeliveredQuantities(
    manager: EntityManager,
    order: Order,
    orderLines: OrderLine[],
    items: { orderLineId: string; qtyScaled: bigint }[],
    actorUserId: string,
  ) {
    const lineMap = new Map(orderLines.map((l) => [l.id, l]));
    for (const item of items) {
      const line = lineMap.get(item.orderLineId);
      if (!line) continue;
      const orderedScaled = parseQtyScaled(line.quantity);
      const nextDelivered =
        parseQtyScaled(line.deliveredQuantity) + item.qtyScaled;
      if (nextDelivered > orderedScaled) {
        throw new BadRequestException(
          `La entrega excede la cantidad pedida de "${line.productNameSnapshot}"`,
        );
      }
      line.deliveredQuantity = formatQtyScaled(nextDelivered);
      await manager.getRepository(OrderLine).save(line);
    }

    const allDelivered =
      orderLines.length > 0 &&
      orderLines.every(
        (l) =>
          parseQtyScaled(l.deliveredQuantity) >= parseQtyScaled(l.quantity),
      );
    if (allDelivered && order.status !== OrderStatus.DELIVERED) {
      order.status = OrderStatus.DELIVERED;
      order.deliveredAt = new Date();
      order.deliveredByUserId = actorUserId;
      order.updatedByUserId = actorUserId;
      await manager.getRepository(Order).save(order);
    }
  }

  private async resolvePairRate(
    manager: EntityManager,
    tenantId: string,
    sourceCurrencyId: string,
    targetCurrencyId: string,
    dateOnly: string,
  ): Promise<{ rateId: string | null; rate: string | null }> {
    const asOfIso = `${dateOnly}T23:59:59.999Z`;
    const candidates = await manager.query<
      Array<{
        sourceCurrencyId: string;
        targetCurrencyId: string;
        provider: Provider;
        captureMethod: CaptureMethod;
      }>
    >(
      'SELECT "sourceCurrencyId", "targetCurrencyId", provider, "captureMethod" ' +
        'FROM tenant_exchange_rates ' +
        'WHERE "tenantId" = $1 AND "effectiveAt" <= $2 ' +
        'AND (("sourceCurrencyId" = $3 AND "targetCurrencyId" = $4) ' +
        '  OR ("sourceCurrencyId" = $4 AND "targetCurrencyId" = $3)) ' +
        'ORDER BY "effectiveAt" DESC, revision DESC LIMIT 1',
      [tenantId, asOfIso, sourceCurrencyId, targetCurrencyId],
    );

    if (!candidates.length) {
      return { rateId: null, rate: null };
    }
    const latest = candidates[0];
    const strategy =
      latest.sourceCurrencyId.toLowerCase() === sourceCurrencyId.toLowerCase()
        ? 'direct'
        : 'inverse';

    const resolved = await this.exchangeRates.resolve(
      tenantId,
      {
        sourceCurrencyId,
        targetCurrencyId,
        provider: latest.provider,
        captureMethod: latest.captureMethod,
        strategy,
        at: asOfIso,
      },
      manager,
    );
    if (resolved.status !== 'available') {
      return { rateId: null, rate: null };
    }
    return {
      rateId: resolved.references[0]?.id ?? null,
      rate: roundDecimalString(resolved.rate, 8),
    };
  }

  private async loadUserNames(
    manager: EntityManager,
    userIds: string[],
  ): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    if (!userIds.length) return map;
    const users = await manager
      .getRepository(User)
      .find({ where: { id: In(userIds) } });
    for (const u of users) {
      const full = `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim();
      map.set(u.id, full || u.email);
    }
    return map;
  }

  private normalizeDateOnly(value: string, label: string): string {
    const match = String(value)
      .trim()
      .match(/^(\d{4}-\d{2}-\d{2})/);
    if (!match) {
      throw new BadRequestException(`${label} debe tener formato YYYY-MM-DD`);
    }
    return match[1];
  }

  private async recordOrderEvent(
    manager: EntityManager,
    tenantId: string,
    orderId: string,
    eventType: OrderEventType,
    actorUserId: string,
    summary: string,
    metadata: Record<string, unknown>,
  ) {
    const repo = manager.getRepository(OrderEvent);
    await repo.save(
      repo.create({
        tenantId,
        orderId,
        eventType,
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
      `COMMERCIAL_${eventType}`,
      'order',
      orderId,
      metadata,
      manager,
    );
  }

  private async requireOrder(
    manager: EntityManager,
    tenantId: string,
    orderId: string,
    lock = false,
  ): Promise<Order> {
    const qb = manager
      .createQueryBuilder(Order, 'o')
      .where('o.id = :orderId AND o."tenantId" = :tenantId', {
        orderId,
        tenantId,
      });
    if (lock) qb.setLock('pessimistic_write');
    const order = await qb.getOne();
    if (!order) {
      throw new NotFoundException('Pedido no encontrado en la empresa activa');
    }
    return order;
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
    const tenant = await manager
      .getRepository(Tenant)
      .findOne({ where: { id: tenantId } });
    if (!tenant || tenant.status !== TenantStatus.ACTIVE) {
      throw new ForbiddenException('Empresa activa no disponible');
    }
    return tenant;
  }
}
