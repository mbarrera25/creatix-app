import {
  BadRequestException,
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
import { Client } from '../commercial/client.entity';
import {
  formatDocumentDisplay,
  normalizeMultilineOptionalText,
  normalizeOptionalText,
} from '../commercial/commercial-normalization';
import {
  convertMoneyByRate,
  formatMoney,
  parseNonNegativeMoney,
  parsePositiveExchangeRate,
} from '../commercial/order-decimal';
import { Order, OrderStatus } from '../commercial/order.entity';
import { AuditService } from '../tenants/audit.service';
import { Branch } from '../tenants/branch.entity';
import {
  TENANT_PERMISSION_MATRIX,
  TenantAuthorizationService,
  TenantPermission,
} from '../tenants/tenant-authorization.service';
import { Tenant, TenantStatus } from '../tenants/tenant.entity';
import { User } from '../tenants/user.entity';
import {
  CancelExpenseDto,
  CreateExpenseDto,
  ExpenseCurrencyTotalDto,
  ExpenseFormOptionsResponseDto,
  ExpenseListQueryDto,
  ExpensePageDto,
  ExpenseResponseDto,
  ResolveExpenseRateQueryDto,
  UpdateExpenseDto,
} from './expense-payment.dto';
import {
  Expense,
  ExpenseDocumentSequence,
  ExpenseScope,
  ExpenseStatus,
} from './expense-payment.entity';
import { PurchaseActorDto, ResolvedPurchaseRateDto } from './purchase.dto';
import { Purchase, PurchaseStatus } from './purchase.entity';
import { Supplier } from './supplier.entity';

@Injectable()
export class ExpensesService {
  constructor(
    private readonly database: DataSource,
    private readonly authorization: TenantAuthorizationService,
    private readonly audit: AuditService,
    private readonly exchangeRates: ExchangeRatesService,
  ) {}

  async getFormOptions(
    userId: string,
    tenantId: string | undefined,
  ): Promise<ExpenseFormOptionsResponseDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_VIEW,
      );
      const role = await this.authorization.getRole(userId, tenant.id, manager);
      const canManage = TENANT_PERMISSION_MATRIX[role].includes(
        TenantPermission.OPERATIONS_MANAGE,
      );

      const [branches, suppliers, ordersRaw, currencyRows] = await Promise.all([
        manager.getRepository(Branch).find({
          where: { tenantId: tenant.id, isActive: true },
          order: { name: 'ASC' },
        }),
        manager.getRepository(Supplier).find({
          where: { tenantId: tenant.id, isActive: true },
          order: { normalizedName: 'ASC' },
          take: 250,
        }),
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
          .addSelect('o."orderDate"', 'orderDate')
          .addSelect('o."currencyCode"', 'currencyCode')
          .addSelect('o."totalAmount"', 'totalAmount')
          .where('o."tenantId" = :tenantId AND o.status <> :cancelled', {
            tenantId: tenant.id,
            cancelled: OrderStatus.CANCELLED,
          })
          .orderBy('o."createdAt"', 'DESC')
          .take(150)
          .getRawMany<{
            id: string;
            orderNumber: string;
            clientName: string;
            orderDate: string;
            currencyCode: string;
            totalAmount: string;
          }>(),
        manager
          .createQueryBuilder(TenantCurrency, 'tc')
          .innerJoin(Currency, 'c', 'c.id = tc."currencyId"')
          .select('c.id', 'id')
          .addSelect('c.code', 'code')
          .addSelect('c.name', 'name')
          .addSelect('c.symbol', 'symbol')
          .where('tc."tenantId" = :tenantId AND tc.enabled = true', {
            tenantId: tenant.id,
          })
          .orderBy('c.code', 'ASC')
          .getRawMany<{
            id: string;
            code: string;
            name: string;
            symbol: string;
          }>(),
      ]);

      const todayIso = new Date().toISOString().slice(0, 10);
      const baseCurrency = tenant.baseCurrencyId
        ? await manager.getRepository(Currency).findOne({
            where: { id: tenant.baseCurrencyId },
          })
        : null;

      const currencies = await Promise.all(
        currencyRows.map(async (c) => {
          const isBase = tenant.baseCurrencyId === c.id;
          const isDefault = tenant.defaultCurrencyId === c.id;
          const snap = await this.resolveExchangeRateSnapshot(
            manager,
            tenant,
            c.id,
            todayIso,
          );
          return {
            id: c.id,
            code: c.code,
            name: c.name,
            symbol: c.symbol,
            isDefault,
            isBase,
            latestRateToBase: snap.exchangeRateValue,
            latestRateDate: snap.exchangeRateDate
              ? snap.exchangeRateDate.toISOString()
              : null,
            latestRateSource: snap.exchangeRateSource,
            latestRateId: snap.exchangeRateId,
          };
        }),
      );

      return {
        canManage,
        branches: branches.map((b) => ({ id: b.id, name: b.name })),
        suppliers: suppliers.map((s) => ({
          id: s.id,
          name: s.name,
          documentDisplay: formatDocumentDisplay(
            s.documentType,
            s.documentNumber,
          ),
        })),
        orders: ordersRaw,
        currencies,
        defaultCurrencyId: tenant.defaultCurrencyId ?? null,
        baseCurrencyId: baseCurrency?.id ?? null,
        baseCurrencyCode: baseCurrency?.code ?? null,
      };
    });
  }

  async resolveRate(
    userId: string,
    tenantId: string | undefined,
    query: ResolveExpenseRateQueryDto,
  ): Promise<ResolvedPurchaseRateDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_VIEW,
      );
      const currency = await this.requireEnabledCurrency(
        manager,
        tenant.id,
        query.currencyId,
      );
      const dateStr =
        this.normalizeDateOnly(query.expenseDate, 'La fecha del gasto') ??
        new Date().toISOString().slice(0, 10);
      const snap = await this.resolveExchangeRateSnapshot(
        manager,
        tenant,
        currency.id,
        dateStr,
      );
      return {
        currencyId: currency.id,
        currencyCode: currency.code,
        baseCurrencyId: snap.baseCurrencyId,
        baseCurrencyCode: snap.baseCurrencyCode,
        exchangeRateId: snap.exchangeRateId,
        exchangeRateValue: snap.exchangeRateValue,
        exchangeRateDate: snap.exchangeRateDate,
        exchangeRateSource: snap.exchangeRateSource,
      };
    });
  }

  async list(
    userId: string,
    tenantId: string | undefined,
    query: ExpenseListQueryDto,
  ): Promise<ExpensePageDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_VIEW,
      );

      const page = query.page ?? 1;
      const pageSize = query.pageSize ?? 10;

      const baseQb = manager
        .createQueryBuilder(Expense, 'e')
        .where('e."tenantId" = :tenantId', { tenantId: tenant.id });

      if (query.category && query.category !== 'all') {
        baseQb.andWhere('e.category = :category', { category: query.category });
      }
      if (query.scope && query.scope !== 'all') {
        baseQb.andWhere('e.scope = :scope', { scope: query.scope });
      }
      if (query.supplierId) {
        baseQb.andWhere('e."supplierId" = :supplierId', {
          supplierId: query.supplierId,
        });
      }
      if (query.orderId) {
        baseQb.andWhere('e."orderId" = :orderId', { orderId: query.orderId });
      }
      if (query.currencyId) {
        baseQb.andWhere('e."currencyId" = :currencyId', {
          currencyId: query.currencyId,
        });
      }
      if (query.status && query.status !== 'all') {
        baseQb.andWhere('e.status = :status', { status: query.status });
      }
      const dateFrom = this.normalizeDateOnly(query.dateFrom, 'Fecha desde');
      const dateTo = this.normalizeDateOnly(query.dateTo, 'Fecha hasta');
      if (dateFrom) {
        baseQb.andWhere('e."expenseDate" >= :dateFrom', { dateFrom });
      }
      if (dateTo) {
        baseQb.andWhere('e."expenseDate" <= :dateTo', { dateTo });
      }
      if (query.search && query.search.trim()) {
        const pattern = `%${query.search.trim().toLowerCase()}%`;
        baseQb.andWhere(
          `(LOWER(e."expenseNumber") LIKE :pattern
            OR LOWER(e.concept) LIKE :pattern
            OR LOWER(COALESCE(e."supplierNameSnapshot", '')) LIKE :pattern
            OR LOWER(COALESCE(e."orderNumberSnapshot", '')) LIKE :pattern
            OR LOWER(COALESCE(e."receiptReference", '')) LIKE :pattern)`,
          { pattern },
        );
      }

      const sortQb = baseQb.clone();
      switch (query.sort) {
        case '-recent':
          sortQb
            .orderBy('e."expenseDate"', 'ASC')
            .addOrderBy('e."createdAt"', 'ASC');
          break;
        case 'amount':
          sortQb
            .orderBy('e.amount', 'DESC')
            .addOrderBy('e."createdAt"', 'DESC');
          break;
        case '-amount':
          sortQb.orderBy('e.amount', 'ASC').addOrderBy('e."createdAt"', 'ASC');
          break;
        case 'number':
          sortQb.orderBy('e."expenseNumber"', 'ASC');
          break;
        case '-number':
          sortQb.orderBy('e."expenseNumber"', 'DESC');
          break;
        case 'recent':
        default:
          sortQb
            .orderBy('e."expenseDate"', 'DESC')
            .addOrderBy('e."createdAt"', 'DESC');
          break;
      }

      const [rows, total] = await sortQb
        .skip((page - 1) * pageSize)
        .take(pageSize)
        .getManyAndCount();

      // KPIs del tenant (sobre gastos publicados y anulados del tenant, o del rango si se filtró por fecha)
      const kpiQb = manager
        .createQueryBuilder(Expense, 'e')
        .where('e."tenantId" = :tenantId', { tenantId: tenant.id });
      if (dateFrom) {
        kpiQb.andWhere('e."expenseDate" >= :dateFrom', { dateFrom });
      }
      if (dateTo) {
        kpiQb.andWhere('e."expenseDate" <= :dateTo', { dateTo });
      }

      const [countsRow, currencyRows] = await Promise.all([
        kpiQb
          .clone()
          .select(
            `COUNT(*) FILTER (WHERE e.status = '${ExpenseStatus.POSTED}')`,
            'totalPosted',
          )
          .addSelect(
            `COUNT(*) FILTER (WHERE e.status = '${ExpenseStatus.CANCELLED}')`,
            'totalCancelled',
          )
          .addSelect(
            `COUNT(*) FILTER (WHERE e.status = '${ExpenseStatus.POSTED}' AND e.scope = '${ExpenseScope.GENERAL}')`,
            'generalCount',
          )
          .addSelect(
            `COUNT(*) FILTER (WHERE e.status = '${ExpenseStatus.POSTED}' AND e.scope = '${ExpenseScope.ORDER}')`,
            'orderCount',
          )
          .getRawOne<{
            totalPosted: string;
            totalCancelled: string;
            generalCount: string;
            orderCount: string;
          }>(),
        kpiQb
          .clone()
          .andWhere('e.status = :posted', { posted: ExpenseStatus.POSTED })
          .select('e."currencyCode"', 'currencyCode')
          .addSelect('COALESCE(SUM(e.amount), 0)', 'totalAmount')
          .addSelect('COUNT(*)', 'count')
          .groupBy('e."currencyCode"')
          .orderBy('e."currencyCode"', 'ASC')
          .getRawMany<{
            currencyCode: string;
            totalAmount: string;
            count: string;
          }>(),
      ]);

      const totalsByCurrency: ExpenseCurrencyTotalDto[] = currencyRows.map(
        (r) => ({
          currencyCode: r.currencyCode,
          totalAmount: formatMoney(
            parseNonNegativeMoney(r.totalAmount, 'El total').scaled,
          ),
          count: Number(r.count ?? 0),
        }),
      );

      const items = await this.hydrateExpenses(manager, rows);
      return {
        items,
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
        stats: {
          totalPosted: Number(countsRow?.totalPosted ?? 0),
          totalCancelled: Number(countsRow?.totalCancelled ?? 0),
          generalCount: Number(countsRow?.generalCount ?? 0),
          orderCount: Number(countsRow?.orderCount ?? 0),
          totalsByCurrency,
        },
      };
    });
  }

  async find(
    userId: string,
    tenantId: string | undefined,
    expenseId: string,
  ): Promise<ExpenseResponseDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_VIEW,
      );
      const expense = await this.requireExpense(manager, tenant.id, expenseId);
      const [dto] = await this.hydrateExpenses(manager, [expense]);
      return dto;
    });
  }

  async create(
    userId: string,
    tenantId: string | undefined,
    dto: CreateExpenseDto,
  ): Promise<ExpenseResponseDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_MANAGE,
      );

      const expenseDate = this.normalizeDateOnly(
        dto.expenseDate,
        'La fecha del gasto',
      );
      if (!expenseDate) {
        throw new BadRequestException('La fecha del gasto es obligatoria');
      }

      const concept = normalizeOptionalText(dto.concept);
      if (!concept) {
        throw new BadRequestException('El concepto del gasto es obligatorio');
      }

      const amountParsed = this.parsePositiveAmount(dto.amount);
      const refs = await this.validateExpenseReferences(manager, tenant.id, {
        scope: dto.scope,
        branchId: dto.branchId ?? null,
        supplierId: dto.supplierId ?? null,
        orderId: dto.orderId ?? null,
        currencyId: dto.currencyId,
        receiptReference: dto.receiptReference ?? null,
      });

      const rateSnap = await this.resolveExchangeRateSnapshot(
        manager,
        tenant,
        refs.currency.id,
        expenseDate,
        dto.exchangeRateValue ?? null,
        dto.exchangeRateDate ?? null,
      );
      const baseAmount = rateSnap.exchangeRateValue
        ? convertMoneyByRate(amountParsed.scaled, rateSnap.exchangeRateValue)
        : null;

      const expenseNumber = await this.nextExpenseNumber(manager, tenant.id);

      const entity = manager.getRepository(Expense).create({
        tenantId: tenant.id,
        expenseNumber,
        expenseDate,
        concept,
        category: dto.category,
        scope: dto.scope,
        branchId: refs.branch?.id ?? null,
        branchNameSnapshot: refs.branch?.name ?? null,
        supplierId: refs.supplier?.id ?? null,
        supplierNameSnapshot: refs.supplier?.name ?? null,
        orderId: refs.order?.id ?? null,
        orderNumberSnapshot: refs.order?.orderNumber ?? null,
        currencyId: refs.currency.id,
        currencyCode: refs.currency.code,
        baseCurrencyId: rateSnap.baseCurrencyId,
        baseCurrencyCode: rateSnap.baseCurrencyCode,
        exchangeRateId: rateSnap.exchangeRateId,
        exchangeRateValue: rateSnap.exchangeRateValue,
        exchangeRateDate: rateSnap.exchangeRateDate,
        exchangeRateSource: rateSnap.exchangeRateSource,
        amount: amountParsed.formatted,
        baseAmount,
        paymentMethod: dto.paymentMethod ?? null,
        receiptReference: refs.receiptReference,
        notes: normalizeMultilineOptionalText(dto.notes),
        status: ExpenseStatus.POSTED,
        cancelledAt: null,
        cancelledByUserId: null,
        cancellationReason: null,
        createdByUserId: userId,
        updatedByUserId: userId,
      });

      const saved = await manager.getRepository(Expense).save(entity);

      await this.audit.log(
        tenant.id,
        userId,
        'expense.created',
        'Expense',
        saved.id,
        {
          expenseNumber: saved.expenseNumber,
          category: saved.category,
          scope: saved.scope,
          orderId: saved.orderId,
          supplierId: saved.supplierId,
          amount: saved.amount,
          currencyCode: saved.currencyCode,
          baseAmount: saved.baseAmount,
        },
        manager,
      );

      const [hydrated] = await this.hydrateExpenses(manager, [saved]);
      return hydrated;
    });
  }

  async update(
    userId: string,
    tenantId: string | undefined,
    expenseId: string,
    dto: UpdateExpenseDto,
  ): Promise<ExpenseResponseDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_MANAGE,
      );
      const expense = await this.requireExpense(
        manager,
        tenant.id,
        expenseId,
        true,
      );
      if (expense.status === ExpenseStatus.CANCELLED) {
        throw new BadRequestException('No se puede editar un gasto anulado');
      }

      const nextDate =
        dto.expenseDate !== undefined
          ? (this.normalizeDateOnly(dto.expenseDate, 'La fecha del gasto') ??
            expense.expenseDate)
          : expense.expenseDate;

      const nextConcept =
        dto.concept !== undefined
          ? normalizeOptionalText(dto.concept)
          : expense.concept;
      if (!nextConcept) {
        throw new BadRequestException('El concepto del gasto es obligatorio');
      }

      const nextScope = dto.scope ?? expense.scope;
      const nextOrderId =
        dto.orderId !== undefined
          ? dto.orderId
          : nextScope === ExpenseScope.GENERAL
            ? null
            : expense.orderId;
      const nextBranchId =
        dto.branchId !== undefined ? dto.branchId : expense.branchId;
      const nextSupplierId =
        dto.supplierId !== undefined ? dto.supplierId : expense.supplierId;
      const nextCurrencyId = dto.currencyId ?? expense.currencyId;
      const nextReceiptRef =
        dto.receiptReference !== undefined
          ? dto.receiptReference
          : expense.receiptReference;

      const amountParsed =
        dto.amount !== undefined
          ? this.parsePositiveAmount(dto.amount)
          : this.parsePositiveAmount(expense.amount);

      const refs = await this.validateExpenseReferences(
        manager,
        tenant.id,
        {
          scope: nextScope,
          branchId: nextBranchId,
          supplierId: nextSupplierId,
          orderId: nextOrderId,
          currencyId: nextCurrencyId,
          receiptReference: nextReceiptRef,
        },
        expense,
      );

      const shouldRefreshRate =
        dto.currencyId !== undefined ||
        dto.expenseDate !== undefined ||
        dto.exchangeRateValue !== undefined ||
        dto.exchangeRateDate !== undefined;

      const rateSnap = shouldRefreshRate
        ? await this.resolveExchangeRateSnapshot(
            manager,
            tenant,
            refs.currency.id,
            nextDate,
            dto.exchangeRateValue !== undefined
              ? dto.exchangeRateValue
              : dto.currencyId !== undefined &&
                  dto.currencyId !== expense.currencyId
                ? null
                : expense.exchangeRateValue,
            dto.exchangeRateDate ?? null,
          )
        : {
            baseCurrencyId: expense.baseCurrencyId,
            baseCurrencyCode: expense.baseCurrencyCode,
            exchangeRateId: expense.exchangeRateId,
            exchangeRateValue: expense.exchangeRateValue,
            exchangeRateDate: expense.exchangeRateDate,
            exchangeRateSource: expense.exchangeRateSource,
          };

      const baseAmount = rateSnap.exchangeRateValue
        ? convertMoneyByRate(amountParsed.scaled, rateSnap.exchangeRateValue)
        : null;

      expense.expenseDate = nextDate;
      expense.concept = nextConcept;
      expense.category = dto.category ?? expense.category;
      expense.scope = nextScope;
      expense.branchId = refs.branch?.id ?? null;
      expense.branchNameSnapshot = refs.branch?.name ?? null;
      expense.supplierId = refs.supplier?.id ?? null;
      expense.supplierNameSnapshot = refs.supplier?.name ?? null;
      expense.orderId = refs.order?.id ?? null;
      expense.orderNumberSnapshot = refs.order?.orderNumber ?? null;
      expense.currencyId = refs.currency.id;
      expense.currencyCode = refs.currency.code;
      expense.baseCurrencyId = rateSnap.baseCurrencyId;
      expense.baseCurrencyCode = rateSnap.baseCurrencyCode;
      expense.exchangeRateId = rateSnap.exchangeRateId;
      expense.exchangeRateValue = rateSnap.exchangeRateValue;
      expense.exchangeRateDate = rateSnap.exchangeRateDate;
      expense.exchangeRateSource = rateSnap.exchangeRateSource;
      expense.amount = amountParsed.formatted;
      expense.baseAmount = baseAmount;
      if (dto.paymentMethod !== undefined) {
        expense.paymentMethod = dto.paymentMethod ?? null;
      }
      expense.receiptReference = refs.receiptReference;
      if (dto.notes !== undefined) {
        expense.notes = normalizeMultilineOptionalText(dto.notes);
      }
      expense.updatedByUserId = userId;

      const saved = await manager.getRepository(Expense).save(expense);

      await this.audit.log(
        tenant.id,
        userId,
        'expense.updated',
        'Expense',
        saved.id,
        {
          expenseNumber: saved.expenseNumber,
          category: saved.category,
          scope: saved.scope,
          orderId: saved.orderId,
          amount: saved.amount,
          currencyCode: saved.currencyCode,
          baseAmount: saved.baseAmount,
        },
        manager,
      );

      const [hydrated] = await this.hydrateExpenses(manager, [saved]);
      return hydrated;
    });
  }

  async cancel(
    userId: string,
    tenantId: string | undefined,
    expenseId: string,
    dto: CancelExpenseDto,
  ): Promise<ExpenseResponseDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.OPERATIONS_MANAGE,
      );
      const expense = await this.requireExpense(
        manager,
        tenant.id,
        expenseId,
        true,
      );
      if (expense.status === ExpenseStatus.CANCELLED) {
        throw new BadRequestException('El gasto ya se encuentra anulado');
      }

      const reason = normalizeMultilineOptionalText(dto.reason);
      if (!reason) {
        throw new BadRequestException('El motivo de anulación es obligatorio');
      }

      expense.status = ExpenseStatus.CANCELLED;
      expense.cancelledAt = new Date();
      expense.cancelledByUserId = userId;
      expense.cancellationReason = reason;
      expense.updatedByUserId = userId;

      const saved = await manager.getRepository(Expense).save(expense);

      await this.audit.log(
        tenant.id,
        userId,
        'expense.cancelled',
        'Expense',
        saved.id,
        {
          expenseNumber: saved.expenseNumber,
          amount: saved.amount,
          currencyCode: saved.currencyCode,
          reason,
        },
        manager,
      );

      const [hydrated] = await this.hydrateExpenses(manager, [saved]);
      return hydrated;
    });
  }

  // ===== Helpers internos =====

  private parsePositiveAmount(raw: string): {
    scaled: bigint;
    formatted: string;
  } {
    const parsed = parseNonNegativeMoney(raw, 'El monto del gasto');
    if (parsed.scaled <= 0n) {
      throw new BadRequestException('El monto del gasto debe ser mayor a cero');
    }
    return parsed;
  }

  private async validateExpenseReferences(
    manager: EntityManager,
    tenantId: string,
    input: {
      scope: ExpenseScope;
      branchId: string | null;
      supplierId: string | null;
      orderId: string | null;
      currencyId: string;
      receiptReference: string | null;
    },
    existing?: Expense,
  ): Promise<{
    branch: Branch | null;
    supplier: Supplier | null;
    order: Order | null;
    currency: Currency;
    receiptReference: string | null;
  }> {
    if (input.scope === ExpenseScope.ORDER && !input.orderId) {
      throw new BadRequestException(
        'Un gasto asociado a pedido debe seleccionar un pedido válido',
      );
    }
    if (input.scope === ExpenseScope.GENERAL && input.orderId) {
      throw new BadRequestException(
        'Un gasto general del negocio no puede asociarse a un pedido específico',
      );
    }

    let order: Order | null = null;
    if (input.orderId) {
      order = await manager.getRepository(Order).findOne({
        where: { id: input.orderId, tenantId },
      });
      if (!order) {
        throw new BadRequestException(
          'El pedido seleccionado no pertenece a la empresa activa',
        );
      }
      if (
        order.status === OrderStatus.CANCELLED &&
        existing?.orderId !== order.id
      ) {
        throw new BadRequestException(
          'No se puede asociar un gasto a un pedido anulado',
        );
      }
    }

    let branch: Branch | null = null;
    if (input.branchId) {
      branch = await manager.getRepository(Branch).findOne({
        where: { id: input.branchId, tenantId },
      });
      if (!branch) {
        throw new BadRequestException(
          'La sucursal seleccionada no pertenece a la empresa activa',
        );
      }
      if (!branch.isActive && existing?.branchId !== branch.id) {
        throw new BadRequestException('La sucursal seleccionada está inactiva');
      }
    }

    let supplier: Supplier | null = null;
    if (input.supplierId) {
      supplier = await manager.getRepository(Supplier).findOne({
        where: { id: input.supplierId, tenantId },
      });
      if (!supplier) {
        throw new BadRequestException(
          'El proveedor seleccionado no pertenece a la empresa activa',
        );
      }
      if (!supplier.isActive && existing?.supplierId !== supplier.id) {
        throw new BadRequestException(
          'El proveedor seleccionado está inactivo',
        );
      }
    }

    const currency = await this.requireEnabledCurrency(
      manager,
      tenantId,
      input.currencyId,
      existing?.currencyId,
    );

    const receiptReference = normalizeOptionalText(input.receiptReference);
    if (receiptReference) {
      const normalizedRef = receiptReference.replace(/\s+/g, '').toUpperCase();
      const matchingPurchase = await manager
        .createQueryBuilder(Purchase, 'p')
        .where(
          'p."tenantId" = :tenantId AND p.status <> :cancelled AND UPPER(REPLACE(p."purchaseNumber", \' \', \'\')) = :ref',
          {
            tenantId,
            cancelled: PurchaseStatus.CANCELLED,
            ref: normalizedRef,
          },
        )
        .getOne();
      if (matchingPurchase) {
        throw new BadRequestException(
          `La referencia ${matchingPurchase.purchaseNumber} corresponde a una compra ya registrada. No dupliques compras como gastos empresariales.`,
        );
      }
    }

    return { branch, supplier, order, currency, receiptReference };
  }

  private async requireEnabledCurrency(
    manager: EntityManager,
    tenantId: string,
    currencyId: string,
    allowExistingCurrencyId?: string,
  ): Promise<Currency> {
    const tc = await manager.getRepository(TenantCurrency).findOne({
      where: { tenantId, currencyId },
    });
    if (!tc) {
      throw new BadRequestException(
        'La moneda seleccionada no está configurada en la empresa activa',
      );
    }
    if (!tc.enabled && allowExistingCurrencyId !== currencyId) {
      throw new BadRequestException(
        'La moneda seleccionada está deshabilitada',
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

  private async nextExpenseNumber(
    manager: EntityManager,
    tenantId: string,
  ): Promise<string> {
    await manager
      .createQueryBuilder()
      .insert()
      .into(ExpenseDocumentSequence)
      .values({ tenantId, prefix: 'GST', lastNumber: 0 })
      .orIgnore()
      .execute();

    const seq = await manager
      .createQueryBuilder(ExpenseDocumentSequence, 's')
      .setLock('pessimistic_write')
      .where('s."tenantId" = :tenantId', { tenantId })
      .getOneOrFail();

    seq.lastNumber += 1;
    await manager.getRepository(ExpenseDocumentSequence).save(seq);
    return `${seq.prefix}-${String(seq.lastNumber).padStart(4, '0')}`;
  }

  private async resolveExchangeRateSnapshot(
    manager: EntityManager,
    tenant: Tenant,
    currencyId: string,
    expenseDate: string,
    manualRateRaw?: string | null,
    manualDateRaw?: string | null,
  ): Promise<{
    baseCurrencyId: string | null;
    baseCurrencyCode: string | null;
    exchangeRateId: string | null;
    exchangeRateValue: string | null;
    exchangeRateDate: Date | null;
    exchangeRateSource: string | null;
  }> {
    const baseCurrencyId = tenant.baseCurrencyId ?? null;
    const baseCurrency = baseCurrencyId
      ? await manager
          .getRepository(Currency)
          .findOne({ where: { id: baseCurrencyId } })
      : null;

    if (baseCurrency && baseCurrency.id === currencyId) {
      return {
        baseCurrencyId: baseCurrency.id,
        baseCurrencyCode: baseCurrency.code,
        exchangeRateId: null,
        exchangeRateValue: '1.00000000',
        exchangeRateDate: new Date(`${expenseDate}T12:00:00.000Z`),
        exchangeRateSource: 'BASE',
      };
    }

    if (
      manualRateRaw !== undefined &&
      manualRateRaw !== null &&
      manualRateRaw.trim() !== ''
    ) {
      const parsed = parsePositiveExchangeRate(manualRateRaw);
      const effectiveDate = manualDateRaw
        ? new Date(manualDateRaw)
        : new Date(`${expenseDate}T12:00:00.000Z`);
      if (!Number.isFinite(+effectiveDate)) {
        throw new BadRequestException(
          'La fecha de tasa de cambio no es válida',
        );
      }
      return {
        baseCurrencyId: baseCurrency?.id ?? null,
        baseCurrencyCode: baseCurrency?.code ?? null,
        exchangeRateId: null,
        exchangeRateValue: parsed.formatted,
        exchangeRateDate: effectiveDate,
        exchangeRateSource: 'MANUAL_OVERRIDE',
      };
    }

    if (!baseCurrency) {
      return {
        baseCurrencyId: null,
        baseCurrencyCode: null,
        exchangeRateId: null,
        exchangeRateValue: null,
        exchangeRateDate: null,
        exchangeRateSource: null,
      };
    }

    const asOfIso = `${expenseDate}T23:59:59.999Z`;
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
      [tenant.id, asOfIso, currencyId, baseCurrency.id],
    );

    if (!candidates.length) {
      return {
        baseCurrencyId: baseCurrency.id,
        baseCurrencyCode: baseCurrency.code,
        exchangeRateId: null,
        exchangeRateValue: null,
        exchangeRateDate: null,
        exchangeRateSource: null,
      };
    }

    const latest = candidates[0];
    const strategy =
      latest.sourceCurrencyId.toLowerCase() === currencyId.toLowerCase()
        ? 'direct'
        : 'inverse';

    const resolved = await this.exchangeRates.resolve(
      tenant.id,
      {
        sourceCurrencyId: currencyId,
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
        baseCurrencyId: baseCurrency.id,
        baseCurrencyCode: baseCurrency.code,
        exchangeRateId: null,
        exchangeRateValue: null,
        exchangeRateDate: null,
        exchangeRateSource: null,
      };
    }

    const ref = resolved.references[0];
    return {
      baseCurrencyId: baseCurrency.id,
      baseCurrencyCode: baseCurrency.code,
      exchangeRateId: ref?.id ?? null,
      exchangeRateValue: this.roundDecimalString(resolved.rate, 8),
      exchangeRateDate: ref?.effectiveAt
        ? new Date(ref.effectiveAt)
        : new Date(asOfIso),
      exchangeRateSource: `${latest.provider}_${latest.captureMethod}`,
    };
  }

  private async hydrateExpenses(
    manager: EntityManager,
    expenses: Expense[],
  ): Promise<ExpenseResponseDto[]> {
    if (!expenses.length) return [];
    const actorIds = Array.from(
      new Set(expenses.map((e) => e.createdByUserId)),
    );
    const actorsMap = await this.loadActorsMap(manager, actorIds);

    return expenses.map((e) => ({
      id: e.id,
      tenantId: e.tenantId,
      expenseNumber: e.expenseNumber,
      expenseDate: e.expenseDate,
      concept: e.concept,
      category: e.category,
      scope: e.scope,
      branchId: e.branchId,
      branchName: e.branchNameSnapshot,
      supplierId: e.supplierId,
      supplierName: e.supplierNameSnapshot,
      orderId: e.orderId,
      orderNumber: e.orderNumberSnapshot,
      currencyId: e.currencyId,
      currencyCode: e.currencyCode,
      baseCurrencyId: e.baseCurrencyId,
      baseCurrencyCode: e.baseCurrencyCode,
      exchangeRateId: e.exchangeRateId,
      exchangeRateValue: e.exchangeRateValue,
      exchangeRateDate: e.exchangeRateDate,
      exchangeRateSource: e.exchangeRateSource,
      amount: e.amount,
      baseAmount: e.baseAmount,
      paymentMethod: e.paymentMethod,
      receiptReference: e.receiptReference,
      notes: e.notes,
      status: e.status,
      cancelledAt: e.cancelledAt,
      cancellationReason: e.cancellationReason,
      createdBy: actorsMap.get(e.createdByUserId) ?? {
        id: e.createdByUserId,
        fullName: 'Usuario histórico',
        initials: 'UH',
        email: '',
      },
      createdAt: e.createdAt,
      updatedAt: e.updatedAt,
    }));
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

  private async requireExpense(
    manager: EntityManager,
    tenantId: string,
    expenseId: string,
    forUpdate = false,
  ): Promise<Expense> {
    const qb = manager
      .createQueryBuilder(Expense, 'e')
      .where('e.id = :expenseId AND e."tenantId" = :tenantId', {
        expenseId,
        tenantId,
      });
    if (forUpdate) {
      qb.setLock('pessimistic_write');
    }
    const found = await qb.getOne();
    if (!found) {
      throw new NotFoundException('Gasto no encontrado en la empresa activa');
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
