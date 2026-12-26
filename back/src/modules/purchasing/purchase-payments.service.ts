import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import { Currency } from '../catalogs/currency.entity';
import {
  CaptureMethod,
  Provider,
} from '../catalogs/exchange-rates/exchange-rate.types';
import { ExchangeRatesService } from '../catalogs/exchange-rates/exchange-rates.service';
import { TenantCurrency } from '../catalogs/tenant-currency.entity';
import {
  normalizeMultilineOptionalText,
  normalizeOptionalText,
} from '../commercial/commercial-normalization';
import {
  convertMoneyByRate,
  formatMoney,
  parseNonNegativeMoney,
  parsePositiveExchangeRate,
  sumMoneyScaled,
} from '../commercial/order-decimal';
import { AuditService } from '../tenants/audit.service';
import {
  TenantAuthorizationService,
  TenantPermission,
} from '../tenants/tenant-authorization.service';
import { Tenant, TenantStatus } from '../tenants/tenant.entity';
import { User } from '../tenants/user.entity';
import {
  CreatePurchasePaymentDto,
  PayableCurrencySummaryDto,
  PayableItemDto,
  PayablesListQueryDto,
  PayablesPageDto,
  PurchasePaymentResponseDto,
  ResolvedPaymentRateDto,
  ResolvePaymentRateQueryDto,
  ReversePurchasePaymentDto,
  SupplierPaymentsPageDto,
  SupplierPaymentsQueryDto,
} from './expense-payment.dto';
import {
  PaymentRateDirection,
  PurchasePayment,
  PurchasePaymentRecordStatus,
} from './expense-payment.entity';
import { PurchaseActorDto } from './purchase.dto';
import {
  Purchase,
  PurchaseEvent,
  PurchaseEventType,
  PurchasePaymentStatus,
  PurchaseStatus,
} from './purchase.entity';
import { Supplier } from './supplier.entity';

const RATE_FACTOR = 10n ** 8n;

@Injectable()
export class PurchasePaymentsService {
  constructor(
    private readonly database: DataSource,
    private readonly authorization: TenantAuthorizationService,
    private readonly audit: AuditService,
    private readonly exchangeRates: ExchangeRatesService,
  ) {}

  async resolvePaymentRate(
    userId: string,
    tenantId: string | undefined,
    query: ResolvePaymentRateQueryDto,
  ): Promise<ResolvedPaymentRateDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_VIEW,
      );
      const purchase = await this.requirePurchase(
        manager,
        tenant.id,
        query.purchaseId,
      );
      const paymentCurrency = await this.requireEnabledCurrency(
        manager,
        tenant.id,
        query.currencyId,
      );
      const paymentDate =
        this.normalizeDateOnly(query.paymentDate, 'La fecha de pago') ??
        new Date().toISOString().slice(0, 10);

      if (paymentCurrency.id === purchase.currencyId) {
        return {
          paymentCurrencyId: paymentCurrency.id,
          paymentCurrencyCode: paymentCurrency.code,
          purchaseCurrencyId: purchase.currencyId,
          purchaseCurrencyCode: purchase.currencyCode,
          sameCurrency: true,
          exchangeRateId: null,
          exchangeRateValue: '1.00000000',
          rateDirection: PaymentRateDirection.MULTIPLY,
          exchangeRateDate: new Date(`${paymentDate}T12:00:00.000Z`),
          exchangeRateSource: 'SAME_CURRENCY',
        };
      }

      const resolved = await this.lookupPairRate(
        manager,
        tenant,
        paymentCurrency.id,
        purchase.currencyId,
        paymentDate,
      );

      return {
        paymentCurrencyId: paymentCurrency.id,
        paymentCurrencyCode: paymentCurrency.code,
        purchaseCurrencyId: purchase.currencyId,
        purchaseCurrencyCode: purchase.currencyCode,
        sameCurrency: false,
        exchangeRateId: resolved.exchangeRateId,
        exchangeRateValue: resolved.exchangeRateValue,
        rateDirection: resolved.rateDirection,
        exchangeRateDate: resolved.exchangeRateDate,
        exchangeRateSource: resolved.exchangeRateSource,
      };
    });
  }

  async recordPayment(
    userId: string,
    tenantId: string | undefined,
    purchaseId: string,
    dto: CreatePurchasePaymentDto,
    headerIdempotencyKey?: string,
  ): Promise<void> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_MANAGE,
      );

      const idempotencyKey =
        normalizeOptionalText(headerIdempotencyKey ?? dto.idempotencyKey) ??
        null;

      if (idempotencyKey) {
        await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
          `purchase-payment:${tenant.id}:${purchaseId}:${idempotencyKey}`,
        ]);
        const existingIdem = await manager
          .getRepository(PurchasePayment)
          .findOne({
            where: {
              tenantId: tenant.id,
              purchaseId,
              idempotencyKey,
            },
          });
        if (existingIdem) {
          return;
        }
      }

      const purchase = await this.requirePurchase(
        manager,
        tenant.id,
        purchaseId,
        true,
      );
      if (purchase.status !== PurchaseStatus.CONFIRMED) {
        throw new BadRequestException(
          'Solo las compras confirmadas admiten registro de pagos',
        );
      }

      const paymentDate = this.normalizeDateOnly(
        dto.paymentDate,
        'La fecha del pago',
      );
      if (!paymentDate) {
        throw new BadRequestException('La fecha del pago es obligatoria');
      }

      const amountParsed = parseNonNegativeMoney(
        dto.amount,
        'El monto del pago',
      );
      if (amountParsed.scaled <= 0n) {
        throw new BadRequestException(
          'El monto del pago debe ser mayor a cero',
        );
      }

      const paymentCurrency = await this.requireEnabledCurrency(
        manager,
        tenant.id,
        dto.currencyId,
      );

      const reference = normalizeOptionalText(dto.reference);
      const normalizedReference = reference
        ? reference.replace(/\s+/g, '').toUpperCase()
        : null;

      if (normalizedReference) {
        const duplicateRef = await manager
          .getRepository(PurchasePayment)
          .findOne({
            where: {
              tenantId: tenant.id,
              purchaseId: purchase.id,
              normalizedReference,
              status: PurchasePaymentRecordStatus.POSTED,
            },
          });
        if (duplicateRef) {
          throw new ConflictException(
            `Ya existe un pago activo con la referencia ${reference} en esta compra`,
          );
        }
      }

      // Resolver conversión a moneda de la compra
      let exchangeRateId: string | null = null;
      let exchangeRateValue = '1.00000000';
      let rateDirection = PaymentRateDirection.MULTIPLY;
      let purchaseCurrencyAmountScaled = amountParsed.scaled;

      if (paymentCurrency.id !== purchase.currencyId) {
        if (
          dto.exchangeRateValue !== undefined &&
          dto.exchangeRateValue !== null &&
          dto.exchangeRateValue.trim() !== ''
        ) {
          const parsedRate = parsePositiveExchangeRate(dto.exchangeRateValue);
          exchangeRateValue = parsedRate.formatted;
          rateDirection =
            dto.rateDirection ??
            (paymentCurrency.id === tenant.baseCurrencyId
              ? PaymentRateDirection.DIVIDE
              : PaymentRateDirection.MULTIPLY);
          purchaseCurrencyAmountScaled = this.convertPaymentToPurchaseCurrency(
            amountParsed.scaled,
            parsedRate.scaled,
            rateDirection,
          );
        } else {
          const pair = await this.lookupPairRate(
            manager,
            tenant,
            paymentCurrency.id,
            purchase.currencyId,
            paymentDate,
          );
          if (!pair.exchangeRateValue) {
            throw new BadRequestException(
              `Debes indicar la tasa de cambio entre ${paymentCurrency.code} y ${purchase.currencyCode}`,
            );
          }
          const parsedRate = parsePositiveExchangeRate(pair.exchangeRateValue);
          exchangeRateId = pair.exchangeRateId;
          exchangeRateValue = parsedRate.formatted;
          rateDirection = dto.rateDirection ?? pair.rateDirection;
          purchaseCurrencyAmountScaled = this.convertPaymentToPurchaseCurrency(
            amountParsed.scaled,
            parsedRate.scaled,
            rateDirection,
          );
        }
      }

      if (purchaseCurrencyAmountScaled <= 0n) {
        throw new BadRequestException(
          'El equivalente del pago en la moneda de la compra debe ser mayor a cero',
        );
      }

      // Recalcular saldo actual desde pagos POSTED para validar sin sobrepago
      const postedPayments = await manager.getRepository(PurchasePayment).find({
        where: {
          tenantId: tenant.id,
          purchaseId: purchase.id,
          status: PurchasePaymentRecordStatus.POSTED,
        },
      });
      const totalScaled = parseNonNegativeMoney(
        purchase.totalAmount,
        'El total de la compra',
      ).scaled;
      const alreadyPaidScaled = sumMoneyScaled(
        postedPayments.map(
          (p) =>
            parseNonNegativeMoney(p.purchaseCurrencyAmount, 'Pago previo')
              .scaled,
        ),
      );
      const remainingScaled =
        totalScaled > alreadyPaidScaled ? totalScaled - alreadyPaidScaled : 0n;

      if (remainingScaled <= 0n) {
        throw new BadRequestException(
          'Esta compra ya se encuentra completamente pagada',
        );
      }
      if (purchaseCurrencyAmountScaled > remainingScaled) {
        throw new BadRequestException(
          `El pago equivalente (${formatMoney(purchaseCurrencyAmountScaled)} ${purchase.currencyCode}) supera el saldo pendiente (${formatMoney(remainingScaled)} ${purchase.currencyCode})`,
        );
      }

      // Calcular equivalente histórico en moneda base de la empresa (si aplica)
      const baseSnap = await this.computeBaseEquivalent(
        manager,
        tenant,
        paymentCurrency,
        amountParsed.scaled,
        paymentDate,
        purchase.currencyId === tenant.baseCurrencyId
          ? {
              rate: exchangeRateValue,
              amountFormatted: formatMoney(purchaseCurrencyAmountScaled),
            }
          : null,
      );

      const paymentEntity = manager.getRepository(PurchasePayment).create({
        tenantId: tenant.id,
        purchaseId: purchase.id,
        supplierId: purchase.supplierId,
        paymentMethod: dto.paymentMethod,
        currencyId: paymentCurrency.id,
        currencyCode: paymentCurrency.code,
        amount: amountParsed.formatted,
        purchaseCurrencyCode: purchase.currencyCode,
        exchangeRateId,
        exchangeRateValue,
        rateDirection,
        purchaseCurrencyAmount: formatMoney(purchaseCurrencyAmountScaled),
        baseCurrencyCode: baseSnap.baseCurrencyCode,
        baseExchangeRate: baseSnap.baseExchangeRate,
        baseEquivalentAmount: baseSnap.baseEquivalentAmount,
        reference,
        normalizedReference,
        paymentDate,
        notes: normalizeMultilineOptionalText(dto.notes),
        status: PurchasePaymentRecordStatus.POSTED,
        idempotencyKey,
        reversedAt: null,
        reversedByUserId: null,
        reversalReason: null,
        recordedByUserId: userId,
      });

      const savedPayment = await manager
        .getRepository(PurchasePayment)
        .save(paymentEntity);

      const newPaidScaled = alreadyPaidScaled + purchaseCurrencyAmountScaled;
      const newBalanceScaled =
        totalScaled > newPaidScaled ? totalScaled - newPaidScaled : 0n;
      const newPaymentStatus =
        newPaidScaled === 0n
          ? PurchasePaymentStatus.UNPAID
          : newBalanceScaled === 0n
            ? PurchasePaymentStatus.PAID
            : PurchasePaymentStatus.PARTIAL;

      purchase.paidAmount = formatMoney(newPaidScaled);
      purchase.balanceAmount = formatMoney(newBalanceScaled);
      purchase.paymentStatus = newPaymentStatus;
      purchase.updatedByUserId = userId;
      await manager.getRepository(Purchase).save(purchase);

      await this.recordEvent(
        manager,
        tenant.id,
        purchase.id,
        PurchaseEventType.PURCHASE_PAYMENT_RECORDED,
        userId,
        paymentCurrency.id === purchase.currencyId
          ? `Pago registrado: ${savedPayment.amount} ${savedPayment.currencyCode} (${dto.paymentMethod}). Saldo pendiente: ${purchase.balanceAmount} ${purchase.currencyCode}.`
          : `Pago registrado: ${savedPayment.amount} ${savedPayment.currencyCode} (equivalente a ${savedPayment.purchaseCurrencyAmount} ${purchase.currencyCode} @ ${savedPayment.exchangeRateValue}). Saldo pendiente: ${purchase.balanceAmount} ${purchase.currencyCode}.`,
        {
          paymentId: savedPayment.id,
          paymentMethod: savedPayment.paymentMethod,
          amount: savedPayment.amount,
          currencyCode: savedPayment.currencyCode,
          purchaseCurrencyAmount: savedPayment.purchaseCurrencyAmount,
          purchaseCurrencyCode: savedPayment.purchaseCurrencyCode,
          exchangeRateValue: savedPayment.exchangeRateValue,
          rateDirection: savedPayment.rateDirection,
          reference: savedPayment.reference,
          paymentStatus: purchase.paymentStatus,
          balanceAmount: purchase.balanceAmount,
        },
      );

      await this.audit.log(
        tenant.id,
        userId,
        'purchase.payment_recorded',
        'PurchasePayment',
        savedPayment.id,
        {
          purchaseId: purchase.id,
          purchaseNumber: purchase.purchaseNumber,
          supplierId: purchase.supplierId,
          amount: savedPayment.amount,
          currencyCode: savedPayment.currencyCode,
          purchaseCurrencyAmount: savedPayment.purchaseCurrencyAmount,
          purchaseCurrencyCode: savedPayment.purchaseCurrencyCode,
          paymentStatus: purchase.paymentStatus,
          balanceAmount: purchase.balanceAmount,
        },
        manager,
      );
    });
  }

  async reversePayment(
    userId: string,
    tenantId: string | undefined,
    purchaseId: string,
    paymentId: string,
    dto: ReversePurchasePaymentDto,
  ): Promise<void> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_MANAGE,
      );

      const purchase = await this.requirePurchase(
        manager,
        tenant.id,
        purchaseId,
        true,
      );

      const payment = await manager
        .createQueryBuilder(PurchasePayment, 'pp')
        .setLock('pessimistic_write')
        .where(
          'pp.id = :paymentId AND pp."purchaseId" = :purchaseId AND pp."tenantId" = :tenantId',
          { paymentId, purchaseId: purchase.id, tenantId: tenant.id },
        )
        .getOne();

      if (!payment) {
        throw new NotFoundException('Pago no encontrado en esta compra');
      }
      if (payment.status === PurchasePaymentRecordStatus.REVERSED) {
        throw new BadRequestException('Este pago ya fue revertido');
      }

      const reason = normalizeMultilineOptionalText(dto.reason);
      if (!reason) {
        throw new BadRequestException('El motivo de reversión es obligatorio');
      }

      payment.status = PurchasePaymentRecordStatus.REVERSED;
      payment.reversedAt = new Date();
      payment.reversedByUserId = userId;
      payment.reversalReason = reason;
      await manager.getRepository(PurchasePayment).save(payment);

      const remainingPosted = await manager
        .getRepository(PurchasePayment)
        .find({
          where: {
            tenantId: tenant.id,
            purchaseId: purchase.id,
            status: PurchasePaymentRecordStatus.POSTED,
          },
        });
      const totalScaled = parseNonNegativeMoney(
        purchase.totalAmount,
        'El total de la compra',
      ).scaled;
      const newPaidScaled = sumMoneyScaled(
        remainingPosted.map(
          (p) =>
            parseNonNegativeMoney(p.purchaseCurrencyAmount, 'Pago activo')
              .scaled,
        ),
      );
      const newBalanceScaled =
        totalScaled > newPaidScaled ? totalScaled - newPaidScaled : 0n;
      const newPaymentStatus =
        newPaidScaled === 0n
          ? PurchasePaymentStatus.UNPAID
          : newBalanceScaled === 0n
            ? PurchasePaymentStatus.PAID
            : PurchasePaymentStatus.PARTIAL;

      purchase.paidAmount = formatMoney(newPaidScaled);
      purchase.balanceAmount = formatMoney(newBalanceScaled);
      purchase.paymentStatus = newPaymentStatus;
      purchase.updatedByUserId = userId;
      await manager.getRepository(Purchase).save(purchase);

      await this.recordEvent(
        manager,
        tenant.id,
        purchase.id,
        PurchaseEventType.PURCHASE_PAYMENT_REVERSED,
        userId,
        `Pago revertido (${payment.amount} ${payment.currencyCode} / ${payment.purchaseCurrencyAmount} ${purchase.currencyCode}). Motivo: ${reason}. Saldo actualizado: ${purchase.balanceAmount} ${purchase.currencyCode}.`,
        {
          paymentId: payment.id,
          amount: payment.amount,
          currencyCode: payment.currencyCode,
          purchaseCurrencyAmount: payment.purchaseCurrencyAmount,
          reason,
          paymentStatus: purchase.paymentStatus,
          balanceAmount: purchase.balanceAmount,
        },
      );

      await this.audit.log(
        tenant.id,
        userId,
        'purchase.payment_reversed',
        'PurchasePayment',
        payment.id,
        {
          purchaseId: purchase.id,
          purchaseNumber: purchase.purchaseNumber,
          supplierId: purchase.supplierId,
          amount: payment.amount,
          currencyCode: payment.currencyCode,
          purchaseCurrencyAmount: payment.purchaseCurrencyAmount,
          reason,
          paymentStatus: purchase.paymentStatus,
          balanceAmount: purchase.balanceAmount,
        },
        manager,
      );
    });
  }

  async listPayables(
    userId: string,
    tenantId: string | undefined,
    query: PayablesListQueryDto,
  ): Promise<PayablesPageDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_VIEW,
      );

      const page = query.page ?? 1;
      const pageSize = query.pageSize ?? 10;
      const paymentStatusFilter = query.paymentStatus ?? 'pending';

      const baseQb = manager
        .createQueryBuilder(Purchase, 'p')
        .where('p."tenantId" = :tenantId AND p.status = :confirmed', {
          tenantId: tenant.id,
          confirmed: PurchaseStatus.CONFIRMED,
        });

      if (paymentStatusFilter === 'pending') {
        baseQb.andWhere('p."paymentStatus" IN (:...pendingStatuses)', {
          pendingStatuses: [
            PurchasePaymentStatus.UNPAID,
            PurchasePaymentStatus.PARTIAL,
          ],
        });
      } else if (paymentStatusFilter !== 'all') {
        baseQb.andWhere('p."paymentStatus" = :paymentStatus', {
          paymentStatus: paymentStatusFilter,
        });
      }

      if (query.supplierId) {
        baseQb.andWhere('p."supplierId" = :supplierId', {
          supplierId: query.supplierId,
        });
      }
      if (query.currencyId) {
        baseQb.andWhere('p."currencyId" = :currencyId', {
          currencyId: query.currencyId,
        });
      }
      const dateFrom = this.normalizeDateOnly(query.dateFrom, 'Fecha desde');
      const dateTo = this.normalizeDateOnly(query.dateTo, 'Fecha hasta');
      if (dateFrom) {
        baseQb.andWhere('p."purchaseDate" >= :dateFrom', { dateFrom });
      }
      if (dateTo) {
        baseQb.andWhere('p."purchaseDate" <= :dateTo', { dateTo });
      }
      if (query.search && query.search.trim()) {
        const pattern = `%${query.search.trim().toLowerCase()}%`;
        baseQb.andWhere(
          `(LOWER(p."purchaseNumber") LIKE :pattern
            OR LOWER(p."supplierNameSnapshot") LIKE :pattern
            OR LOWER(COALESCE(p."supplierReference", '')) LIKE :pattern)`,
          { pattern },
        );
      }

      const sortQb = baseQb.clone();
      switch (query.sort) {
        case '-recent':
          sortQb
            .orderBy('p."purchaseDate"', 'ASC')
            .addOrderBy('p."createdAt"', 'ASC');
          break;
        case 'balance':
          sortQb
            .orderBy('p."balanceAmount"', 'DESC')
            .addOrderBy('p."purchaseDate"', 'DESC');
          break;
        case '-balance':
          sortQb
            .orderBy('p."balanceAmount"', 'ASC')
            .addOrderBy('p."purchaseDate"', 'DESC');
          break;
        case 'supplier':
          sortQb
            .orderBy('p."supplierNameSnapshot"', 'ASC')
            .addOrderBy('p."purchaseDate"', 'DESC');
          break;
        case '-supplier':
          sortQb
            .orderBy('p."supplierNameSnapshot"', 'DESC')
            .addOrderBy('p."purchaseDate"', 'DESC');
          break;
        case 'recent':
        default:
          sortQb
            .orderBy('p."purchaseDate"', 'DESC')
            .addOrderBy('p."createdAt"', 'DESC');
          break;
      }

      const [rows, total] = await sortQb
        .skip((page - 1) * pageSize)
        .take(pageSize)
        .getManyAndCount();

      // Payment counts & last payment date for current page
      const purchaseIds = rows.map((r) => r.id);
      const paymentAggMap = new Map<
        string,
        { count: number; lastDate: string | null }
      >();
      if (purchaseIds.length) {
        const aggRows = await manager
          .createQueryBuilder(PurchasePayment, 'pp')
          .select('pp."purchaseId"', 'purchaseId')
          .addSelect('COUNT(*)', 'count')
          .addSelect('MAX(pp."paymentDate")', 'lastDate')
          .where(
            'pp."tenantId" = :tenantId AND pp."purchaseId" IN (:...purchaseIds) AND pp.status = :posted',
            {
              tenantId: tenant.id,
              purchaseIds,
              posted: PurchasePaymentRecordStatus.POSTED,
            },
          )
          .groupBy('pp."purchaseId"')
          .getRawMany<{
            purchaseId: string;
            count: string;
            lastDate: string | null;
          }>();
        for (const a of aggRows) {
          paymentAggMap.set(a.purchaseId, {
            count: Number(a.count ?? 0),
            lastDate: a.lastDate,
          });
        }
      }

      // Global summary of pending payables in the tenant (respecting supplierId filter when set)
      const summaryBaseQb = manager
        .createQueryBuilder(Purchase, 'p')
        .where(
          'p."tenantId" = :tenantId AND p.status = :confirmed AND p."paymentStatus" IN (:...pendingStatuses)',
          {
            tenantId: tenant.id,
            confirmed: PurchaseStatus.CONFIRMED,
            pendingStatuses: [
              PurchasePaymentStatus.UNPAID,
              PurchasePaymentStatus.PARTIAL,
            ],
          },
        );
      if (query.supplierId) {
        summaryBaseQb.andWhere('p."supplierId" = :supplierId', {
          supplierId: query.supplierId,
        });
      }

      const [countsRow, currencyRows] = await Promise.all([
        summaryBaseQb
          .clone()
          .select('COUNT(*)', 'pendingPurchasesCount')
          .addSelect(
            `COUNT(*) FILTER (WHERE p."paymentStatus" = '${PurchasePaymentStatus.UNPAID}')`,
            'unpaidCount',
          )
          .addSelect(
            `COUNT(*) FILTER (WHERE p."paymentStatus" = '${PurchasePaymentStatus.PARTIAL}')`,
            'partialCount',
          )
          .addSelect('COUNT(DISTINCT p."supplierId")', 'suppliersWithDebtCount')
          .getRawOne<{
            pendingPurchasesCount: string;
            unpaidCount: string;
            partialCount: string;
            suppliersWithDebtCount: string;
          }>(),
        summaryBaseQb
          .clone()
          .select('p."currencyCode"', 'currencyCode')
          .addSelect('COALESCE(SUM(p."totalAmount"), 0)', 'totalAmount')
          .addSelect('COALESCE(SUM(p."paidAmount"), 0)', 'paidAmount')
          .addSelect('COALESCE(SUM(p."balanceAmount"), 0)', 'balanceAmount')
          .addSelect('COUNT(*)', 'count')
          .groupBy('p."currencyCode"')
          .orderBy('p."currencyCode"', 'ASC')
          .getRawMany<{
            currencyCode: string;
            totalAmount: string;
            paidAmount: string;
            balanceAmount: string;
            count: string;
          }>(),
      ]);

      const balancesByCurrency: PayableCurrencySummaryDto[] = currencyRows.map(
        (r) => ({
          currencyCode: r.currencyCode,
          totalAmount: formatMoney(
            parseNonNegativeMoney(r.totalAmount, 'Total').scaled,
          ),
          paidAmount: formatMoney(
            parseNonNegativeMoney(r.paidAmount, 'Pagado').scaled,
          ),
          balanceAmount: formatMoney(
            parseNonNegativeMoney(r.balanceAmount, 'Saldo').scaled,
          ),
          count: Number(r.count ?? 0),
        }),
      );

      const items: PayableItemDto[] = rows.map((p) => {
        const agg = paymentAggMap.get(p.id);
        return {
          purchaseId: p.id,
          purchaseNumber: p.purchaseNumber,
          supplierId: p.supplierId,
          supplierName: p.supplierNameSnapshot,
          supplierDocument: p.supplierDocumentSnapshot,
          branchName: p.branchNameSnapshot,
          purchaseDate: p.purchaseDate,
          supplierReference: p.supplierReference,
          currencyId: p.currencyId,
          currencyCode: p.currencyCode,
          baseCurrencyCode: p.baseCurrencyCode,
          totalAmount: p.totalAmount,
          paidAmount: p.paidAmount,
          balanceAmount: p.balanceAmount,
          baseTotalAmount: p.baseTotalAmount,
          paymentStatus: p.paymentStatus,
          paymentsCount: agg?.count ?? 0,
          lastPaymentDate: agg?.lastDate ?? null,
        };
      });

      return {
        items,
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
        summary: {
          pendingPurchasesCount: Number(countsRow?.pendingPurchasesCount ?? 0),
          unpaidCount: Number(countsRow?.unpaidCount ?? 0),
          partialCount: Number(countsRow?.partialCount ?? 0),
          suppliersWithDebtCount: Number(
            countsRow?.suppliersWithDebtCount ?? 0,
          ),
          balancesByCurrency,
        },
      };
    });
  }

  async listSupplierPayments(
    userId: string,
    tenantId: string | undefined,
    supplierId: string,
    query: SupplierPaymentsQueryDto,
  ): Promise<SupplierPaymentsPageDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_VIEW,
      );

      const supplier = await manager.getRepository(Supplier).findOne({
        where: { id: supplierId, tenantId: tenant.id },
      });
      if (!supplier) {
        throw new NotFoundException(
          'Proveedor no encontrado en la empresa activa',
        );
      }

      const page = query.page ?? 1;
      const pageSize = query.pageSize ?? 10;

      const [rows, total] = await manager
        .createQueryBuilder(PurchasePayment, 'pp')
        .where('pp."tenantId" = :tenantId AND pp."supplierId" = :supplierId', {
          tenantId: tenant.id,
          supplierId: supplier.id,
        })
        .orderBy('pp."paymentDate"', 'DESC')
        .addOrderBy('pp."createdAt"', 'DESC')
        .skip((page - 1) * pageSize)
        .take(pageSize)
        .getManyAndCount();

      const items = await this.hydratePayments(manager, tenant.id, rows);
      return {
        items,
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      };
    });
  }

  async loadPaymentsForPurchase(
    manager: EntityManager,
    tenantId: string,
    purchaseId: string,
  ): Promise<PurchasePaymentResponseDto[]> {
    const rows = await manager.getRepository(PurchasePayment).find({
      where: { tenantId, purchaseId },
      order: { paymentDate: 'DESC', createdAt: 'DESC' },
    });
    return this.hydratePayments(manager, tenantId, rows);
  }

  // ===== Helpers internos =====

  private convertPaymentToPurchaseCurrency(
    amountScaled: bigint,
    rateScaled: bigint,
    direction: PaymentRateDirection,
  ): bigint {
    if (direction === PaymentRateDirection.DIVIDE) {
      return (amountScaled * RATE_FACTOR + rateScaled / 2n) / rateScaled;
    }
    return (amountScaled * rateScaled + RATE_FACTOR / 2n) / RATE_FACTOR;
  }

  private async lookupPairRate(
    manager: EntityManager,
    tenant: Tenant,
    paymentCurrencyId: string,
    purchaseCurrencyId: string,
    paymentDate: string,
  ): Promise<{
    exchangeRateId: string | null;
    exchangeRateValue: string | null;
    rateDirection: PaymentRateDirection;
    exchangeRateDate: Date | null;
    exchangeRateSource: string | null;
  }> {
    const asOfIso = `${paymentDate}T23:59:59.999Z`;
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
      [tenant.id, asOfIso, paymentCurrencyId, purchaseCurrencyId],
    );

    const defaultDirection =
      paymentCurrencyId === tenant.baseCurrencyId
        ? PaymentRateDirection.DIVIDE
        : PaymentRateDirection.MULTIPLY;

    if (!candidates.length) {
      return {
        exchangeRateId: null,
        exchangeRateValue: null,
        rateDirection: defaultDirection,
        exchangeRateDate: null,
        exchangeRateSource: null,
      };
    }

    const latest = candidates[0];
    // Si la tasa está almacenada como purchase -> payment (ej: USD -> VES = 52.40),
    // mantenemos la tasa legible (52.40) y dividimos pago en VES entre 52.40 para obtener USD.
    const storedAsPurchaseToPayment =
      latest.sourceCurrencyId.toLowerCase() ===
        purchaseCurrencyId.toLowerCase() &&
      latest.targetCurrencyId.toLowerCase() === paymentCurrencyId.toLowerCase();

    const resolved = await this.exchangeRates.resolve(
      tenant.id,
      {
        sourceCurrencyId: latest.sourceCurrencyId,
        targetCurrencyId: latest.targetCurrencyId,
        provider: latest.provider,
        captureMethod: latest.captureMethod,
        strategy: 'direct',
        at: asOfIso,
      },
      manager,
    );

    if (resolved.status !== 'available') {
      return {
        exchangeRateId: null,
        exchangeRateValue: null,
        rateDirection: defaultDirection,
        exchangeRateDate: null,
        exchangeRateSource: null,
      };
    }

    const ref = resolved.references[0];
    return {
      exchangeRateId: ref?.id ?? null,
      exchangeRateValue: this.roundDecimalString(resolved.rate, 8),
      rateDirection: storedAsPurchaseToPayment
        ? PaymentRateDirection.DIVIDE
        : PaymentRateDirection.MULTIPLY,
      exchangeRateDate: ref?.effectiveAt
        ? new Date(ref.effectiveAt)
        : new Date(asOfIso),
      exchangeRateSource: `${latest.provider}_${latest.captureMethod}`,
    };
  }

  private async computeBaseEquivalent(
    manager: EntityManager,
    tenant: Tenant,
    paymentCurrency: Currency,
    amountScaled: bigint,
    paymentDate: string,
    directBaseFallback: { rate: string; amountFormatted: string } | null,
  ): Promise<{
    baseCurrencyCode: string | null;
    baseExchangeRate: string | null;
    baseEquivalentAmount: string | null;
  }> {
    if (!tenant.baseCurrencyId) {
      return {
        baseCurrencyCode: null,
        baseExchangeRate: null,
        baseEquivalentAmount: null,
      };
    }
    const baseCurrency = await manager
      .getRepository(Currency)
      .findOne({ where: { id: tenant.baseCurrencyId } });
    if (!baseCurrency) {
      return {
        baseCurrencyCode: null,
        baseExchangeRate: null,
        baseEquivalentAmount: null,
      };
    }

    if (paymentCurrency.id === baseCurrency.id) {
      return {
        baseCurrencyCode: baseCurrency.code,
        baseExchangeRate: '1.00000000',
        baseEquivalentAmount: formatMoney(amountScaled),
      };
    }

    if (directBaseFallback) {
      return {
        baseCurrencyCode: baseCurrency.code,
        baseExchangeRate: directBaseFallback.rate,
        baseEquivalentAmount: directBaseFallback.amountFormatted,
      };
    }

    const asOfIso = `${paymentDate}T23:59:59.999Z`;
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
      [tenant.id, asOfIso, paymentCurrency.id, baseCurrency.id],
    );
    if (!candidates.length) {
      return {
        baseCurrencyCode: baseCurrency.code,
        baseExchangeRate: null,
        baseEquivalentAmount: null,
      };
    }

    const latest = candidates[0];
    const strategy =
      latest.sourceCurrencyId.toLowerCase() === paymentCurrency.id.toLowerCase()
        ? 'direct'
        : 'inverse';
    const resolved = await this.exchangeRates.resolve(
      tenant.id,
      {
        sourceCurrencyId: paymentCurrency.id,
        targetCurrencyId: baseCurrency.id,
        provider: latest.provider,
        captureMethod: latest.captureMethod,
        strategy,
        at: asOfIso,
      },
      manager,
    );
    if (resolved.status !== 'available') {
      return {
        baseCurrencyCode: baseCurrency.code,
        baseExchangeRate: null,
        baseEquivalentAmount: null,
      };
    }

    const rateStr = this.roundDecimalString(resolved.rate, 8);
    return {
      baseCurrencyCode: baseCurrency.code,
      baseExchangeRate: rateStr,
      baseEquivalentAmount: convertMoneyByRate(amountScaled, rateStr),
    };
  }

  private async hydratePayments(
    manager: EntityManager,
    tenantId: string,
    rows: PurchasePayment[],
  ): Promise<PurchasePaymentResponseDto[]> {
    if (!rows.length) return [];

    const purchaseIds = Array.from(new Set(rows.map((r) => r.purchaseId)));
    const actorIds = Array.from(new Set(rows.map((r) => r.recordedByUserId)));

    const [purchases, actorsMap] = await Promise.all([
      manager.getRepository(Purchase).find({
        where: { tenantId, id: In(purchaseIds) },
      }),
      this.loadActorsMap(manager, actorIds),
    ]);
    const purchaseMap = new Map(purchases.map((p) => [p.id, p]));

    return rows.map((pp) => {
      const purchase = purchaseMap.get(pp.purchaseId);
      return {
        id: pp.id,
        purchaseId: pp.purchaseId,
        purchaseNumber: purchase?.purchaseNumber ?? 'Compra',
        supplierId: pp.supplierId,
        supplierName: purchase?.supplierNameSnapshot ?? 'Proveedor',
        paymentMethod: pp.paymentMethod,
        currencyId: pp.currencyId,
        currencyCode: pp.currencyCode,
        amount: pp.amount,
        purchaseCurrencyCode: pp.purchaseCurrencyCode,
        exchangeRateId: pp.exchangeRateId,
        exchangeRateValue: pp.exchangeRateValue,
        rateDirection: pp.rateDirection,
        purchaseCurrencyAmount: pp.purchaseCurrencyAmount,
        baseCurrencyCode: pp.baseCurrencyCode,
        baseExchangeRate: pp.baseExchangeRate,
        baseEquivalentAmount: pp.baseEquivalentAmount,
        reference: pp.reference,
        paymentDate: pp.paymentDate,
        notes: pp.notes,
        status: pp.status,
        reversedAt: pp.reversedAt,
        reversalReason: pp.reversalReason,
        recordedBy: actorsMap.get(pp.recordedByUserId) ?? {
          id: pp.recordedByUserId,
          fullName: 'Usuario histórico',
          initials: 'UH',
          email: '',
        },
        createdAt: pp.createdAt,
      };
    });
  }

  private async recordEvent(
    manager: EntityManager,
    tenantId: string,
    purchaseId: string,
    eventType: PurchaseEventType,
    actorUserId: string,
    summary: string,
    metadata: Record<string, unknown>,
  ): Promise<void> {
    const event = manager.getRepository(PurchaseEvent).create({
      tenantId,
      purchaseId,
      eventType,
      actorUserId,
      summary,
      metadata,
    });
    await manager.getRepository(PurchaseEvent).save(event);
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

  private async requireEnabledCurrency(
    manager: EntityManager,
    tenantId: string,
    currencyId: string,
  ): Promise<Currency> {
    const tc = await manager.getRepository(TenantCurrency).findOne({
      where: { tenantId, currencyId, enabled: true },
    });
    if (!tc) {
      throw new BadRequestException(
        'La moneda seleccionada no está habilitada en la empresa activa',
      );
    }
    const currency = await manager
      .getRepository(Currency)
      .findOne({ where: { id: currencyId } });
    if (!currency) {
      throw new BadRequestException('Moneda no encontrada');
    }
    return currency;
  }

  private normalizeDateOnly(
    raw: string | null | undefined,
    label: string,
  ): string | null {
    if (!raw) return null;
    const trimmed = raw.trim();
    const match = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
    if (!match) {
      throw new BadRequestException(`${label} no tiene un formato válido`);
    }
    return match[1];
  }

  private roundDecimalString(raw: string, decimals: number): string {
    const clean = raw.trim().replace(',', '.');
    const [intPart, fracPart = ''] = clean.split('.');
    return `${intPart}.${fracPart.slice(0, decimals).padEnd(decimals, '0')}`;
  }

  private async requirePurchase(
    manager: EntityManager,
    tenantId: string,
    purchaseId: string,
    forUpdate = false,
  ): Promise<Purchase> {
    const qb = manager
      .createQueryBuilder(Purchase, 'p')
      .where('p.id = :purchaseId AND p."tenantId" = :tenantId', {
        purchaseId,
        tenantId,
      });
    if (forUpdate) {
      qb.setLock('pessimistic_write');
    }
    const found = await qb.getOne();
    if (!found) {
      throw new NotFoundException('Compra no encontrada en la empresa activa');
    }
    return found;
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
