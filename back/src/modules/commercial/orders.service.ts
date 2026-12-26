import {
  BadRequestException,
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
import { CustomizationLocation } from '../catalogs/customization-location.entity';
import { DeliveryMethod } from '../catalogs/delivery-method.entity';
import { ExchangeRatesService } from '../catalogs/exchange-rates/exchange-rates.service';
import {
  CaptureMethod,
  Provider,
} from '../catalogs/exchange-rates/exchange-rate.types';
import { PersonalizationTechnique } from '../catalogs/personalization-technique.entity';
import { SalesChannel } from '../catalogs/sales-channel.entity';
import { TenantCurrency } from '../catalogs/tenant-currency.entity';
import { InventoryBalance } from '../inventory/inventory-balance.entity';
import { Warehouse } from '../inventory/warehouse.entity';
import {
  ProductIdentifierKind,
  ProductVariantIdentifier,
} from '../products/product-identifier.entity';
import {
  InventoryControl,
  Product,
  ProductVariant,
} from '../products/product.entity';
import { loadProductVariantLabels } from '../products/product-variant-queries';
import { AuditService } from '../tenants/audit.service';
import { Branch } from '../tenants/branch.entity';
import { TenantMembership } from '../tenants/tenant-membership.entity';
import { Tenant, TenantStatus } from '../tenants/tenant.entity';
import { User } from '../tenants/user.entity';
import { Campaign, CampaignStatus } from './campaign.entity';
import { Client, ClientAddressType } from './client.entity';
import { ClientDeliverySnapshotDto } from './client.dto';
import { ClientsService } from './clients.service';
import { CourierAgency } from './courier-agency.entity';
import {
  CommercialAuthorizationService,
  CommercialPermission,
} from './commercial-authorization.service';
import {
  formatDocumentDisplay,
  normalizeMultilineOptionalText,
  normalizeOptionalText,
  normalizeTextKey,
} from './commercial-normalization';
import {
  computeLineSubtotal,
  computeOrderPricing,
  convertMoneyByRate,
  parsePositiveExchangeRate,
} from './order-decimal';
import {
  CustomizationApprovalStatus,
  OrderLineCustomization,
} from './order-customization.entity';
import { OrderCustomizationsService } from './order-customizations.service';
import {
  OrderPayment,
  OrderPaymentRecordStatus,
} from './order-operations.entity';
import { OrderOperationsService } from './order-operations.service';
import {
  buildNonFiscalReceiptPdf,
  buildShippingLabelPdf,
  buildWhatsAppSummaryText,
} from './order-receipt-pdf';
import {
  CommercialDashboardQueryDto,
  CommercialDashboardResponseDto,
  CourierAgenciesResponseDto,
  CourierAgencyQueryDto,
  CreateOrderDto,
  OrderActorDto,
  OrderCatalogQueryDto,
  OrderCatalogVariantOptionDto,
  OrderDetailDto,
  OrderEventResponseDto,
  OrderFormOptionsResponseDto,
  OrderLineInputDto,
  OrderLineResponseDto,
  OrderListQueryDto,
  OrderOwnerOptionDto,
  OrderPageDto,
  OrderReceiptDto,
  OrderSummaryDto,
  ReassignOrderOwnerDto,
  ResolvedOrderRateDto,
  ResolveOrderRateQueryDto,
  UpdateOrderDto,
} from './order.dto';
import {
  Order,
  OrderDeliveryMethodSnapshot,
  OrderEvent,
  OrderEventType,
  OrderLine,
  OrderPaymentStatus,
  OrderProductionStatus,
  OrderStatus,
} from './order.entity';

type StockInfo = {
  availableQuantity: string | null;
  stockStatus: 'IN_STOCK' | 'OUT_OF_STOCK' | 'NOT_APPLICABLE';
};

@Injectable()
export class OrdersService {
  constructor(
    private readonly database: DataSource,
    private readonly authorization: CommercialAuthorizationService,
    private readonly audit: AuditService,
    private readonly clients: ClientsService,
    private readonly exchangeRates: ExchangeRatesService,
    private readonly customizations: OrderCustomizationsService,
    private readonly operations: OrderOperationsService,
  ) {}

  async getFormOptions(
    userId: string,
    tenantId: string | undefined,
  ): Promise<OrderFormOptionsResponseDto> {
    return this.database.transaction(async (manager) => {
      const { tenant, permissions } = await this.requireTenant(
        manager,
        userId,
        tenantId,
        CommercialPermission.ORDERS_VIEW,
      );

      const [
        branches,
        salesChannels,
        deliveryMethods,
        currencyRows,
        campaigns,
        techniques,
        locations,
        cancellationReasons,
        owners,
      ] = await Promise.all([
        manager.getRepository(Branch).find({
          where: { tenantId: tenant.id, isActive: true },
          order: { name: 'ASC' },
        }),
        manager.getRepository(SalesChannel).find({
          where: { tenantId: tenant.id, isActive: true },
          order: { name: 'ASC' },
        }),
        manager.getRepository(DeliveryMethod).find({
          where: { tenantId: tenant.id, isActive: true },
          order: { name: 'ASC' },
        }),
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
        manager.getRepository(Campaign).find({
          where: {
            tenantId: tenant.id,
            status: In([CampaignStatus.ACTIVE, CampaignStatus.PLANNED]),
          },
          order: { isPermanent: 'ASC', name: 'ASC' },
        }),
        manager.getRepository(PersonalizationTechnique).find({
          where: { tenantId: tenant.id, isActive: true },
          order: { name: 'ASC' },
        }),
        manager.getRepository(CustomizationLocation).find({
          where: { tenantId: tenant.id, isActive: true },
          order: { name: 'ASC' },
        }),
        manager.getRepository(CancellationReturnReason).find({
          where: {
            tenantId: tenant.id,
            type: CancellationReturnReasonType.CANCELLATION,
            isActive: true,
          },
          order: { name: 'ASC' },
        }),
        this.loadActiveOwners(manager, tenant.id),
      ]);

      const baseCurrency =
        currencyRows.find((c) => c.id === tenant.baseCurrencyId) ?? null;
      const todayIso = new Date().toISOString().slice(0, 10);
      const currencyOptions = await Promise.all(
        currencyRows.map(async (c) => {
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
            isDefault: tenant.defaultCurrencyId === c.id,
            isBase: tenant.baseCurrencyId === c.id,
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
        currentUserId: userId,
        permissions,
        branches: branches.map((b) => ({ id: b.id, name: b.name })),
        salesChannels: salesChannels.map((s) => ({
          id: s.id,
          name: s.name,
          code: s.code,
        })),
        deliveryMethods: deliveryMethods.map((d) => ({
          id: d.id,
          name: d.name,
          code: d.code,
          requiresAddress: d.requiresAddress,
          requiresDate: d.requiresDate,
          allowsAdditionalCost: d.allowsAdditionalCost,
          requiresTracking: d.requiresTracking,
        })),
        currencies: currencyOptions,
        defaultCurrencyId:
          tenant.defaultCurrencyId ?? currencyRows[0]?.id ?? null,
        baseCurrencyId: baseCurrency?.id ?? null,
        baseCurrencyCode: baseCurrency?.code ?? null,
        techniques: techniques.map((t) => ({
          id: t.id,
          name: t.name,
          code: t.code,
        })),
        locations: locations.map((l) => ({
          id: l.id,
          name: l.name,
          code: l.code,
        })),
        cancellationReasons: cancellationReasons.map((r) => ({
          id: r.id,
          name: r.name,
          code: r.code,
          requiresObservations: r.requiresObservations,
        })),
        campaigns: campaigns.map((cp) => ({
          id: cp.id,
          name: cp.name,
          status: cp.status,
          isPermanent: cp.isPermanent,
        })),
        owners,
      };
    });
  }

  async resolveRate(
    userId: string,
    tenantId: string | undefined,
    query: ResolveOrderRateQueryDto,
  ): Promise<ResolvedOrderRateDto> {
    return this.database.transaction(async (manager) => {
      const { tenant } = await this.requireTenant(
        manager,
        userId,
        tenantId,
        CommercialPermission.ORDERS_VIEW,
      );
      const currency = await manager.getRepository(Currency).findOne({
        where: { id: query.currencyId },
      });
      if (!currency) {
        throw new BadRequestException('Moneda no encontrada');
      }
      const orderDate =
        this.normalizeDateOnly(query.orderDate, 'La fecha del pedido') ??
        new Date().toISOString().slice(0, 10);
      const snap = await this.resolveExchangeRateSnapshot(
        manager,
        tenant,
        currency.id,
        orderDate,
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

  async listOwners(
    userId: string,
    tenantId: string | undefined,
  ): Promise<OrderOwnerOptionDto[]> {
    return this.database.transaction(async (manager) => {
      const { tenant } = await this.requireTenant(
        manager,
        userId,
        tenantId,
        CommercialPermission.ORDERS_VIEW,
      );
      return this.loadActiveOwners(manager, tenant.id);
    });
  }

  async searchCatalogVariants(
    userId: string,
    tenantId: string | undefined,
    query: OrderCatalogQueryDto,
  ): Promise<OrderCatalogVariantOptionDto[]> {
    return this.database.transaction(async (manager) => {
      const { tenant } = await this.requireTenant(
        manager,
        userId,
        tenantId,
        CommercialPermission.ORDERS_VIEW,
      );

      const limit = query.limit ?? 30;
      const rawSearch = query.search?.trim() ?? '';

      const qb = manager
        .createQueryBuilder(ProductVariant, 'v')
        .innerJoin(
          Product,
          'p',
          'p.id = v."productId" AND p."tenantId" = v."tenantId"',
        )
        .leftJoin(
          ProductVariantIdentifier,
          'sku',
          'sku."tenantId" = v."tenantId" AND sku."variantId" = v.id AND sku.kind = :skuKind AND sku."retiredAt" IS NULL',
          { skuKind: ProductIdentifierKind.SKU },
        )
        .select('p.id', 'productId')
        .addSelect('p.code', 'productCode')
        .addSelect('p.name', 'productName')
        .addSelect('p.type', 'productType')
        .addSelect('p."inventoryControl"', 'inventoryControl')
        .addSelect('p.customizable', 'customizable')
        .addSelect('v.id', 'variantId')
        .addSelect('MIN(sku.value)', 'sku')
        .where(
          'v."tenantId" = :tenantId AND v."isActive" = true AND p."isActive" = true AND p.sellable = true',
          { tenantId: tenant.id },
        )
        .groupBy('p.id')
        .addGroupBy('v.id');

      if (rawSearch.length > 0) {
        const pattern = `%${rawSearch.toLowerCase()}%`;
        qb.andWhere(
          "(LOWER(p.name) LIKE :pattern OR LOWER(p.code) LIKE :pattern OR LOWER(COALESCE(sku.value, '')) LIKE :pattern)",
          { pattern },
        );
      }

      const rows = await qb
        .orderBy('LOWER(p.name)', 'ASC')
        .addOrderBy('v."combinationKey"', 'ASC')
        .limit(limit)
        .getRawMany<{
          productId: string;
          productCode: string;
          productName: string;
          productType: string;
          inventoryControl: string;
          customizable: boolean;
          variantId: string;
          sku: string | null;
        }>();

      if (!rows.length) return [];

      const variantIds = rows.map((r) => r.variantId);
      const [labels, stockMap] = await Promise.all([
        loadProductVariantLabels(manager, tenant.id, variantIds),
        this.loadVariantStockMap(manager, tenant.id, rows),
      ]);

      return rows.map((r) => {
        const stock = stockMap.get(r.variantId) ?? {
          availableQuantity: null,
          stockStatus: 'NOT_APPLICABLE' as const,
        };
        return {
          productId: r.productId,
          productCode: r.productCode,
          productName: r.productName,
          productType: r.productType,
          inventoryControl: r.inventoryControl,
          customizable: Boolean(r.customizable),
          variantId: r.variantId,
          variantLabel: labels.get(r.variantId) ?? 'Variante predeterminada',
          sku: r.sku ?? null,
          availableQuantity: stock.availableQuantity,
          stockStatus: stock.stockStatus,
        };
      });
    });
  }

  async list(
    userId: string,
    tenantId: string | undefined,
    query: OrderListQueryDto,
  ): Promise<OrderPageDto> {
    return this.database.transaction(async (manager) => {
      const { tenant } = await this.requireTenant(
        manager,
        userId,
        tenantId,
        CommercialPermission.ORDERS_VIEW,
      );

      const page = query.page ?? 1;
      const pageSize = query.pageSize ?? 10;

      const qb = manager
        .createQueryBuilder(Order, 'o')
        .innerJoin(
          Client,
          'cl',
          'cl.id = o."clientId" AND cl."tenantId" = o."tenantId"',
        )
        .where('o."tenantId" = :tenantId', { tenantId: tenant.id });

      if (query.scope === 'mine') {
        qb.andWhere('o."ownerUserId" = :currentUserId', {
          currentUserId: userId,
        });
      }
      if (query.ownerUserId) {
        qb.andWhere('o."ownerUserId" = :ownerUserId', {
          ownerUserId: query.ownerUserId,
        });
      }
      if (query.status && query.status !== 'all') {
        qb.andWhere('o.status = :status', { status: query.status });
      }
      if (query.paymentStatus && query.paymentStatus !== 'all') {
        qb.andWhere('o."paymentStatus" = :paymentStatus', {
          paymentStatus: query.paymentStatus,
        });
      }
      if (query.productionStatus && query.productionStatus !== 'all') {
        qb.andWhere('o."productionStatus" = :productionStatus', {
          productionStatus: query.productionStatus,
        });
      }
      if (query.salesChannelId) {
        qb.andWhere('o."salesChannelId" = :salesChannelId', {
          salesChannelId: query.salesChannelId,
        });
      }
      if (query.campaignId) {
        qb.andWhere('o."campaignId" = :campaignId', {
          campaignId: query.campaignId,
        });
      }
      if (query.clientId) {
        qb.andWhere('o."clientId" = :clientId', { clientId: query.clientId });
      }
      if (query.branchId) {
        qb.andWhere('o."branchId" = :branchId', { branchId: query.branchId });
      }
      if (query.currencyId) {
        qb.andWhere('o."currencyId" = :currencyId', {
          currencyId: query.currencyId,
        });
      }
      if (query.dateFrom) {
        const from = this.normalizeDateOnly(query.dateFrom, 'Fecha desde');
        if (from) qb.andWhere('o."orderDate" >= :dateFrom', { dateFrom: from });
      }
      if (query.dateTo) {
        const to = this.normalizeDateOnly(query.dateTo, 'Fecha hasta');
        if (to) qb.andWhere('o."orderDate" <= :dateTo', { dateTo: to });
      }

      const rawSearch = query.search?.trim() ?? '';
      if (rawSearch.length > 0) {
        const pattern = `%${normalizeTextKey(rawSearch)}%`;
        qb.andWhere(
          '(LOWER(o."orderNumber") LIKE :pattern OR cl."normalizedName" LIKE :pattern OR LOWER(COALESCE(cl.whatsapp, \'\')) LIKE :pattern)',
          { pattern },
        );
      }

      const total = await qb.getCount();
      switch (query.sort) {
        case 'oldest':
          qb.orderBy('o.orderDate', 'ASC')
            .addOrderBy('o.createdAt', 'ASC')
            .addOrderBy('o.id', 'ASC');
          break;
        case 'total_desc':
          qb.orderBy('o.totalAmount', 'DESC').addOrderBy('o.createdAt', 'DESC');
          break;
        case 'total_asc':
          qb.orderBy('o.totalAmount', 'ASC').addOrderBy('o.createdAt', 'DESC');
          break;
        case 'number':
          qb.orderBy('o.orderNumber', 'DESC');
          break;
        default:
          qb.orderBy('o.orderDate', 'DESC')
            .addOrderBy('o.createdAt', 'DESC')
            .addOrderBy('o.id', 'DESC');
          break;
      }

      const orders = await qb
        .skip((page - 1) * pageSize)
        .take(pageSize)
        .getMany();

      const items = await this.hydrateSummaries(manager, tenant.id, orders);

      const statsRow = await manager
        .createQueryBuilder(Order, 'o')
        .select('COUNT(*)::int', 'total')
        .addSelect(`COUNT(*) FILTER (WHERE o.status = 'DRAFT')::int`, 'draft')
        .addSelect(
          `COUNT(*) FILTER (WHERE o.status = 'CONFIRMED')::int`,
          'confirmed',
        )
        .addSelect(
          `COUNT(*) FILTER (WHERE o.status = 'DELIVERED')::int`,
          'delivered',
        )
        .addSelect(
          `COUNT(*) FILTER (WHERE o.status = 'CANCELLED')::int`,
          'cancelled',
        )
        .addSelect(
          `COUNT(*) FILTER (WHERE o.status IN ('CONFIRMED', 'DELIVERED') AND o."balanceAmount" > 0)::int`,
          'pendingBalance',
        )
        .where('o."tenantId" = :tenantId', { tenantId: tenant.id })
        .getRawOne<{
          total: number;
          draft: number;
          confirmed: number;
          delivered: number;
          cancelled: number;
          pendingBalance: number;
        }>();

      return {
        items,
        total,
        page,
        pageSize,
        totalPages: total > 0 ? Math.ceil(total / pageSize) : 1,
        stats: {
          total: Number(statsRow?.total ?? 0),
          draft: Number(statsRow?.draft ?? 0),
          confirmed: Number(statsRow?.confirmed ?? 0),
          delivered: Number(statsRow?.delivered ?? 0),
          cancelled: Number(statsRow?.cancelled ?? 0),
          pendingBalance: Number(statsRow?.pendingBalance ?? 0),
        },
      };
    });
  }

  async find(
    userId: string,
    tenantId: string | undefined,
    orderId: string,
  ): Promise<OrderDetailDto> {
    return this.database.transaction(async (manager) => {
      const { tenant } = await this.requireTenant(
        manager,
        userId,
        tenantId,
        CommercialPermission.ORDERS_VIEW,
      );
      const order = await this.requireOrder(manager, tenant.id, orderId);
      return this.hydrateDetail(manager, tenant.id, order);
    });
  }

  async getReceipt(
    userId: string,
    tenantId: string | undefined,
    orderId: string,
  ): Promise<OrderReceiptDto> {
    return this.database.transaction(async (manager) => {
      const { tenant } = await this.requireTenant(
        manager,
        userId,
        tenantId,
        CommercialPermission.ORDERS_VIEW,
      );
      const order = await this.requireOrder(manager, tenant.id, orderId);
      const detail = await this.hydrateDetail(manager, tenant.id, order);
      // Nunca exponer archivos privados en el comprobante
      const sanitized: OrderDetailDto = {
        ...detail,
        lines: detail.lines.map((l) => ({
          ...l,
          customizations: l.customizations.map((c) => ({
            ...c,
            attachments: [],
          })),
        })),
        deliveries: detail.deliveries.map((d) => ({
          ...d,
          hasEvidence: false,
          evidenceFileName: null,
          evidenceMimeType: null,
        })),
      };
      return {
        tenantName: tenant.name,
        orderNumber: sanitized.orderNumber,
        emittedAt: new Date().toISOString(),
        whatsappText: buildWhatsAppSummaryText(tenant.name, sanitized),
        order: sanitized,
      };
    });
  }

  async getReceiptPdf(
    userId: string,
    tenantId: string | undefined,
    orderId: string,
  ): Promise<{ buffer: Buffer; fileName: string }> {
    const receipt = await this.getReceipt(userId, tenantId, orderId);
    const buffer = buildNonFiscalReceiptPdf(receipt.tenantName, receipt.order);
    return {
      buffer,
      fileName: `comprobante-${receipt.orderNumber}.pdf`,
    };
  }

  async getShippingLabelPdf(
    userId: string,
    tenantId: string | undefined,
    orderId: string,
  ): Promise<{ buffer: Buffer; fileName: string }> {
    const receipt = await this.getReceipt(userId, tenantId, orderId);
    const buffer = buildShippingLabelPdf(receipt.tenantName, receipt.order);
    return {
      buffer,
      fileName: `etiqueta-envio-${receipt.orderNumber}.pdf`,
    };
  }

  async listCourierAgencies(
    userId: string,
    tenantId: string | undefined,
    query: CourierAgencyQueryDto,
  ): Promise<CourierAgenciesResponseDto> {
    return this.database.transaction(async (manager) => {
      const { tenant } = await this.requireTenant(
        manager,
        userId,
        tenantId,
        CommercialPermission.ORDERS_VIEW,
      );

      const courier = normalizeOptionalText(query.courier)?.toUpperCase();
      const stateFilter = normalizeOptionalText(query.state);
      const cityFilter = normalizeOptionalText(query.city);
      const searchFilter = normalizeOptionalText(query.search)?.toLowerCase();

      const baseQb = manager
        .createQueryBuilder(CourierAgency, 'a')
        .where('(a."tenantId" IS NULL OR a."tenantId" = :tenantId)', {
          tenantId: tenant.id,
        })
        .andWhere('a."isActive" = true');

      if (courier) {
        baseQb.andWhere('UPPER(a."courierCode") = :courier', { courier });
      }

      const allForCourier = await baseQb
        .orderBy('a.state', 'ASC')
        .addOrderBy('a.city', 'ASC')
        .addOrderBy('a.name', 'ASC')
        .getMany();

      const states = Array.from(new Set(allForCourier.map((a) => a.state)));
      const cityPool = stateFilter
        ? allForCourier.filter(
            (a) => a.state.toLowerCase() === stateFilter.toLowerCase(),
          )
        : allForCourier;
      const cities = Array.from(new Set(cityPool.map((a) => a.city)));

      const filtered = allForCourier.filter((a) => {
        if (
          stateFilter &&
          a.state.toLowerCase() !== stateFilter.toLowerCase()
        ) {
          return false;
        }
        if (cityFilter && a.city.toLowerCase() !== cityFilter.toLowerCase()) {
          return false;
        }
        if (searchFilter) {
          const hay =
            `${a.code} ${a.name} ${a.city} ${a.state} ${a.address}`.toLowerCase();
          if (!hay.includes(searchFilter)) return false;
        }
        return true;
      });

      return {
        states,
        cities,
        agencies: filtered.map((a) => ({
          id: a.id,
          courierCode: a.courierCode,
          code: a.code,
          name: a.name,
          state: a.state,
          city: a.city,
          address: a.address,
        })),
      };
    });
  }

  async create(
    userId: string,
    tenantId: string | undefined,
    dto: CreateOrderDto,
  ): Promise<OrderDetailDto> {
    return this.database.transaction(async (manager) => {
      const { tenant, permissions } = await this.requireTenant(
        manager,
        userId,
        tenantId,
        CommercialPermission.ORDERS_MANAGE,
      );

      // Resolver responsable inicial: por defecto el creador; seleccionar a otro requiere ORDERS_REASSIGN
      let ownerUserId = userId;
      if (dto.ownerUserId && dto.ownerUserId !== userId) {
        if (!permissions.includes(CommercialPermission.ORDERS_REASSIGN)) {
          throw new ForbiddenException(
            'No tienes permiso para asignar el pedido a otro responsable',
          );
        }
        await this.requireActiveTenantMember(
          manager,
          tenant.id,
          dto.ownerUserId,
        );
        ownerUserId = dto.ownerUserId;
      }

      const refs = await this.validateHeaderReferences(manager, tenant.id, {
        clientId: dto.clientId,
        branchId: dto.branchId,
        campaignId: dto.campaignId || null,
        salesChannelId: dto.salesChannelId || null,
        deliveryMethodId: dto.deliveryMethodId || null,
        currencyId: dto.currencyId,
      });

      const orderDate = this.normalizeDateOnly(
        dto.orderDate ?? new Date().toISOString().slice(0, 10),
        'La fecha del pedido',
      )!;
      const estimatedDeliveryDate = this.normalizeDateOnly(
        dto.estimatedDeliveryDate ?? null,
        'La fecha estimada de entrega',
      );
      if (estimatedDeliveryDate && estimatedDeliveryDate < orderDate) {
        throw new BadRequestException(
          'La fecha estimada de entrega no puede ser anterior a la fecha del pedido',
        );
      }

      const deliverySnapshot = await this.clients.buildDeliverySnapshot(
        manager,
        tenant.id,
        refs.client.id,
        dto.deliveryAddressId ?? null,
        dto.deliveryContactId ?? null,
      );
      await this.applyAgencyAndRecipientToSnapshot(
        manager,
        tenant.id,
        refs.client,
        deliverySnapshot,
        dto,
      );

      const preparedLines = await this.prepareOrderLines(
        manager,
        tenant.id,
        dto.lines ?? [],
      );

      const confirm = dto.confirm === true;
      if (confirm) {
        this.assertReadyForConfirmation(
          preparedLines.length,
          refs.salesChannel?.id ?? null,
          refs.deliveryMethodSnapshot,
          deliverySnapshot.addressLine,
          estimatedDeliveryDate,
        );
      }

      const pricing = computeOrderPricing(
        preparedLines,
        dto.orderDiscountAmount ?? '0.00',
        '0.00',
      );
      const rateSnapshot = await this.resolveExchangeRateSnapshot(
        manager,
        tenant,
        refs.currency.id,
        orderDate,
        dto.exchangeRateValue ?? null,
        dto.exchangeRateDate ?? null,
      );
      const baseTotalAmount = rateSnapshot.exchangeRateValue
        ? convertMoneyByRate(
            pricing.totalScaled,
            rateSnapshot.exchangeRateValue,
          )
        : null;
      const orderNumber = await this.nextOrderNumber(manager, tenant.id);

      const hasCustomizableWork = preparedLines.some(
        (l) => l.requiresCustomization,
      );
      const now = new Date();

      const orderRepo = manager.getRepository(Order);
      const savedOrder = await orderRepo.save(
        orderRepo.create({
          tenantId: tenant.id,
          orderNumber,
          clientId: refs.client.id,
          branchId: refs.branch.id,
          campaignId: refs.campaign?.id ?? null,
          salesChannelId: refs.salesChannel?.id ?? null,
          deliveryMethodId: refs.deliveryMethod?.id ?? null,
          currencyId: refs.currency.id,
          currencyCode: refs.currency.code,
          orderDate,
          estimatedDeliveryDate,
          status: confirm ? OrderStatus.CONFIRMED : OrderStatus.DRAFT,
          paymentStatus: OrderPaymentStatus.UNPAID,
          productionStatus: hasCustomizableWork
            ? OrderProductionStatus.PENDING
            : OrderProductionStatus.NOT_APPLICABLE,
          deliveryAddressId: deliverySnapshot.addressId,
          deliveryContactId: deliverySnapshot.contactId,
          deliveryMethodSnapshot: refs.deliveryMethodSnapshot,
          deliverySnapshot,
          notes: normalizeMultilineOptionalText(dto.notes),
          subtotalAmount: pricing.subtotalGrossFormatted,
          lineDiscountsTotal: pricing.lineDiscountsFormatted,
          orderDiscountAmount: pricing.orderDiscountFormatted,
          discountAmount: pricing.totalDiscountFormatted,
          totalAmount: pricing.totalFormatted,
          paidAmount: '0.00',
          balanceAmount: pricing.balanceFormatted,
          baseCurrencyId: rateSnapshot.baseCurrencyId,
          baseCurrencyCode: rateSnapshot.baseCurrencyCode,
          exchangeRateId: rateSnapshot.exchangeRateId,
          exchangeRateValue: rateSnapshot.exchangeRateValue,
          exchangeRateDate: rateSnapshot.exchangeRateDate,
          exchangeRateSource: rateSnapshot.exchangeRateSource,
          baseTotalAmount,
          createdByUserId: userId,
          ownerUserId,
          updatedByUserId: userId,
          confirmedAt: confirm ? now : null,
          confirmedByUserId: confirm ? userId : null,
        }),
      );

      if (preparedLines.length > 0) {
        const lineRepo = manager.getRepository(OrderLine);
        await lineRepo.save(
          preparedLines.map((line, index) =>
            lineRepo.create({
              tenantId: tenant.id,
              orderId: savedOrder.id,
              lineNumber: index + 1,
              productId: line.productId,
              variantId: line.variantId,
              productCodeSnapshot: line.productCodeSnapshot,
              productNameSnapshot: line.productNameSnapshot,
              variantLabelSnapshot: line.variantLabelSnapshot,
              skuSnapshot: line.skuSnapshot,
              productTypeSnapshot: line.productTypeSnapshot,
              inventoryControlSnapshot: line.inventoryControlSnapshot,
              isCustomizable: line.isCustomizable,
              requiresCustomization: line.requiresCustomization,
              quantity: line.quantityFormatted,
              unitPrice: line.unitPriceFormatted,
              lineDiscountAmount: line.discountFormatted,
              lineSubtotal: line.subtotalFormatted,
              deliveredQuantity: '0.0000',
              notes: line.notes,
            }),
          ),
        );
      }

      await this.recordOrderEvent(
        manager,
        tenant.id,
        savedOrder.id,
        OrderEventType.ORDER_CREATED,
        userId,
        `Pedido ${savedOrder.orderNumber} creado`,
        {
          orderNumber: savedOrder.orderNumber,
          status: savedOrder.status,
          ownerUserId,
          linesCount: preparedLines.length,
          totalAmount: savedOrder.totalAmount,
          currencyCode: savedOrder.currencyCode,
        },
        null,
        ownerUserId,
      );

      if (confirm) {
        await this.recordOrderEvent(
          manager,
          tenant.id,
          savedOrder.id,
          OrderEventType.ORDER_CONFIRMED,
          userId,
          `Pedido ${savedOrder.orderNumber} confirmado`,
          {
            linesCount: preparedLines.length,
            totalAmount: savedOrder.totalAmount,
            currencyCode: savedOrder.currencyCode,
          },
        );
      }

      return this.hydrateDetail(manager, tenant.id, savedOrder);
    });
  }

  async update(
    userId: string,
    tenantId: string | undefined,
    orderId: string,
    dto: UpdateOrderDto,
  ): Promise<OrderDetailDto> {
    return this.database.transaction(async (manager) => {
      const { tenant } = await this.requireTenant(
        manager,
        userId,
        tenantId,
        CommercialPermission.ORDERS_MANAGE,
      );

      const order = await this.requireOrder(manager, tenant.id, orderId, true);
      if (
        order.status === OrderStatus.CANCELLED ||
        order.status === OrderStatus.DELIVERED
      ) {
        throw new BadRequestException(
          'No se puede editar un pedido entregado o cancelado',
        );
      }

      const nextClientId = dto.clientId ?? order.clientId;
      const nextBranchId = dto.branchId ?? order.branchId;
      const nextCampaignId =
        dto.campaignId !== undefined
          ? dto.campaignId || null
          : order.campaignId;
      const nextChannelId =
        dto.salesChannelId !== undefined
          ? dto.salesChannelId || null
          : order.salesChannelId;
      const nextDeliveryMethodId =
        dto.deliveryMethodId !== undefined
          ? dto.deliveryMethodId || null
          : order.deliveryMethodId;
      const nextCurrencyId = dto.currencyId ?? order.currencyId;

      const refs = await this.validateHeaderReferences(
        manager,
        tenant.id,
        {
          clientId: nextClientId,
          branchId: nextBranchId,
          campaignId: nextCampaignId,
          salesChannelId: nextChannelId,
          deliveryMethodId: nextDeliveryMethodId,
          currencyId: nextCurrencyId,
        },
        order,
      );

      const nextOrderDate =
        dto.orderDate !== undefined
          ? this.normalizeDateOnly(dto.orderDate, 'La fecha del pedido')!
          : order.orderDate;
      const nextEstimatedDate =
        dto.estimatedDeliveryDate !== undefined
          ? this.normalizeDateOnly(
              dto.estimatedDeliveryDate,
              'La fecha estimada de entrega',
            )
          : order.estimatedDeliveryDate;

      if (nextEstimatedDate && nextEstimatedDate < nextOrderDate) {
        throw new BadRequestException(
          'La fecha estimada de entrega no puede ser anterior a la fecha del pedido',
        );
      }

      const hasAgencyOrRecipientInput =
        dto.courierAgencyId !== undefined ||
        dto.courierAgencyName !== undefined ||
        dto.courierAgencyCode !== undefined ||
        dto.courierAgencyBranch !== undefined ||
        dto.courierAgencyState !== undefined ||
        dto.courierAgencyCity !== undefined ||
        dto.courierAgencyAddress !== undefined ||
        dto.recipientName !== undefined ||
        dto.recipientDocument !== undefined ||
        dto.recipientPhone !== undefined;

      const shouldRefreshDelivery =
        dto.clientId !== undefined ||
        dto.deliveryAddressId !== undefined ||
        dto.deliveryContactId !== undefined ||
        hasAgencyOrRecipientInput;

      if (shouldRefreshDelivery) {
        const nextAddressId =
          dto.deliveryAddressId !== undefined
            ? dto.deliveryAddressId
            : dto.clientId && dto.clientId !== order.clientId
              ? null
              : order.deliveryAddressId;
        const nextContactId =
          dto.deliveryContactId !== undefined
            ? dto.deliveryContactId
            : dto.clientId && dto.clientId !== order.clientId
              ? null
              : order.deliveryContactId;
        const snapshot = await this.clients.buildDeliverySnapshot(
          manager,
          tenant.id,
          refs.client.id,
          nextAddressId,
          nextContactId,
        );
        // Preservar datos previos de agencia/destinatario si no vienen en este PATCH
        if (
          !hasAgencyOrRecipientInput &&
          (order.deliverySnapshot?.agencyId ||
            order.deliverySnapshot?.addressType === ClientAddressType.AGENCY ||
            order.deliverySnapshot?.recipientDocument ||
            order.deliverySnapshot?.recipientName)
        ) {
          snapshot.addressType = order.deliverySnapshot.addressType;
          snapshot.courierAgency = order.deliverySnapshot.courierAgency;
          snapshot.agencyId = order.deliverySnapshot.agencyId;
          snapshot.agencyCode = order.deliverySnapshot.agencyCode;
          snapshot.agencyBranch = order.deliverySnapshot.agencyBranch;
          snapshot.addressLabel = order.deliverySnapshot.addressLabel;
          snapshot.addressLine = order.deliverySnapshot.addressLine;
          snapshot.city = order.deliverySnapshot.city;
          snapshot.state = order.deliverySnapshot.state;
          snapshot.recipientName = order.deliverySnapshot.recipientName;
          snapshot.recipientDocument = order.deliverySnapshot.recipientDocument;
          snapshot.recipientPhone = order.deliverySnapshot.recipientPhone;
        } else {
          await this.applyAgencyAndRecipientToSnapshot(
            manager,
            tenant.id,
            refs.client,
            snapshot,
            dto,
          );
        }
        order.deliverySnapshot = snapshot;
        order.deliveryAddressId = snapshot.addressId;
        order.deliveryContactId = snapshot.contactId;
      }

      const currencyChanged = refs.currency.id !== order.currencyId;
      const rateInputsProvided =
        dto.exchangeRateValue !== undefined ||
        dto.exchangeRateDate !== undefined;

      order.clientId = refs.client.id;
      order.branchId = refs.branch.id;
      order.campaignId = refs.campaign?.id ?? null;
      order.salesChannelId = refs.salesChannel?.id ?? null;
      order.deliveryMethodId = refs.deliveryMethod?.id ?? null;
      order.deliveryMethodSnapshot = refs.deliveryMethodSnapshot;
      order.currencyId = refs.currency.id;
      order.currencyCode = refs.currency.code;
      order.orderDate = nextOrderDate;
      order.estimatedDeliveryDate = nextEstimatedDate;
      if (dto.notes !== undefined) {
        order.notes = normalizeMultilineOptionalText(dto.notes);
      }

      if (order.status === OrderStatus.CONFIRMED) {
        const currentLinesCount =
          dto.lines !== undefined
            ? dto.lines.length
            : await manager
                .getRepository(OrderLine)
                .count({ where: { tenantId: tenant.id, orderId: order.id } });
        this.assertReadyForConfirmation(
          currentLinesCount,
          order.salesChannelId,
          order.deliveryMethodSnapshot,
          order.deliverySnapshot?.addressLine ?? null,
          order.estimatedDeliveryDate,
        );
      }

      const lineRepo = manager.getRepository(OrderLine);
      let lineMetrics: {
        grossScaled: bigint;
        discountScaled: bigint;
        subtotalScaled: bigint;
      }[];

      if (dto.lines !== undefined) {
        const preparedLines = await this.prepareOrderLines(
          manager,
          tenant.id,
          dto.lines,
        );
        if (order.status === OrderStatus.CONFIRMED && !preparedLines.length) {
          throw new BadRequestException(
            'Un pedido confirmado debe conservar al menos una línea válida',
          );
        }

        // Preservar UUID de líneas existentes para no perder personalizaciones ni archivos adjuntos
        const existingLines = await lineRepo.find({
          where: { tenantId: tenant.id, orderId: order.id },
        });
        const existingMap = new Map(existingLines.map((l) => [l.id, l]));
        const keptIds = new Set<string>();

        for (let index = 0; index < preparedLines.length; index++) {
          const line = preparedLines[index];
          const prev = line.id ? existingMap.get(line.id) : undefined;
          if (prev) {
            keptIds.add(prev.id);
            Object.assign(prev, {
              lineNumber: index + 1,
              productId: line.productId,
              variantId: line.variantId,
              productCodeSnapshot: line.productCodeSnapshot,
              productNameSnapshot: line.productNameSnapshot,
              variantLabelSnapshot: line.variantLabelSnapshot,
              skuSnapshot: line.skuSnapshot,
              productTypeSnapshot: line.productTypeSnapshot,
              inventoryControlSnapshot: line.inventoryControlSnapshot,
              isCustomizable: line.isCustomizable,
              requiresCustomization: line.requiresCustomization,
              quantity: line.quantityFormatted,
              unitPrice: line.unitPriceFormatted,
              lineDiscountAmount: line.discountFormatted,
              lineSubtotal: line.subtotalFormatted,
              notes: line.notes,
            });
            await lineRepo.save(prev);
          } else {
            const created = await lineRepo.save(
              lineRepo.create({
                tenantId: tenant.id,
                orderId: order.id,
                lineNumber: index + 1,
                productId: line.productId,
                variantId: line.variantId,
                productCodeSnapshot: line.productCodeSnapshot,
                productNameSnapshot: line.productNameSnapshot,
                variantLabelSnapshot: line.variantLabelSnapshot,
                skuSnapshot: line.skuSnapshot,
                productTypeSnapshot: line.productTypeSnapshot,
                inventoryControlSnapshot: line.inventoryControlSnapshot,
                isCustomizable: line.isCustomizable,
                requiresCustomization: line.requiresCustomization,
                quantity: line.quantityFormatted,
                unitPrice: line.unitPriceFormatted,
                lineDiscountAmount: line.discountFormatted,
                lineSubtotal: line.subtotalFormatted,
                deliveredQuantity: '0.0000',
                notes: line.notes,
              }),
            );
            keptIds.add(created.id);
          }
        }

        const removedLines = existingLines.filter((l) => !keptIds.has(l.id));
        if (removedLines.length > 0) {
          await lineRepo.remove(removedLines);
        }

        lineMetrics = preparedLines;
        order.productionStatus = preparedLines.some(
          (l) => l.requiresCustomization,
        )
          ? OrderProductionStatus.PENDING
          : OrderProductionStatus.NOT_APPLICABLE;
      } else {
        const persistedLines = await lineRepo.find({
          where: { tenantId: tenant.id, orderId: order.id },
        });
        lineMetrics = persistedLines.map((l) =>
          computeLineSubtotal(l.quantity, l.unitPrice, l.lineDiscountAmount),
        );
      }

      const nextOrderDiscount =
        dto.orderDiscountAmount !== undefined
          ? dto.orderDiscountAmount
          : order.orderDiscountAmount;

      const pricing = computeOrderPricing(
        lineMetrics,
        nextOrderDiscount,
        order.paidAmount,
      );
      order.subtotalAmount = pricing.subtotalGrossFormatted;
      order.lineDiscountsTotal = pricing.lineDiscountsFormatted;
      order.orderDiscountAmount = pricing.orderDiscountFormatted;
      order.discountAmount = pricing.totalDiscountFormatted;
      order.totalAmount = pricing.totalFormatted;
      order.balanceAmount = pricing.balanceFormatted;

      if (currencyChanged || rateInputsProvided || !order.exchangeRateValue) {
        const rateSnapshot = await this.resolveExchangeRateSnapshot(
          manager,
          tenant,
          refs.currency.id,
          nextOrderDate,
          dto.exchangeRateValue ?? null,
          dto.exchangeRateDate ?? null,
        );
        order.baseCurrencyId = rateSnapshot.baseCurrencyId;
        order.baseCurrencyCode = rateSnapshot.baseCurrencyCode;
        order.exchangeRateId = rateSnapshot.exchangeRateId;
        order.exchangeRateValue = rateSnapshot.exchangeRateValue;
        order.exchangeRateDate = rateSnapshot.exchangeRateDate;
        order.exchangeRateSource = rateSnapshot.exchangeRateSource;
      }
      order.baseTotalAmount = order.exchangeRateValue
        ? convertMoneyByRate(pricing.totalScaled, order.exchangeRateValue)
        : null;

      // Nunca cambiar createdByUserId ni ownerUserId al editar
      order.updatedByUserId = userId;
      const saved = await manager.getRepository(Order).save(order);

      await this.recordOrderEvent(
        manager,
        tenant.id,
        saved.id,
        OrderEventType.ORDER_UPDATED,
        userId,
        `Pedido ${saved.orderNumber} actualizado`,
        {
          totalAmount: saved.totalAmount,
          currencyCode: saved.currencyCode,
        },
      );

      return this.hydrateDetail(manager, tenant.id, saved);
    });
  }

  async confirm(
    userId: string,
    tenantId: string | undefined,
    orderId: string,
  ): Promise<OrderDetailDto> {
    return this.database.transaction(async (manager) => {
      const { tenant } = await this.requireTenant(
        manager,
        userId,
        tenantId,
        CommercialPermission.ORDERS_MANAGE,
      );

      const order = await this.requireOrder(manager, tenant.id, orderId, true);
      if (order.status !== OrderStatus.DRAFT) {
        throw new BadRequestException(
          'Solo se pueden confirmar pedidos en estado borrador',
        );
      }

      const linesCount = await manager
        .getRepository(OrderLine)
        .count({ where: { tenantId: tenant.id, orderId: order.id } });

      this.assertReadyForConfirmation(
        linesCount,
        order.salesChannelId,
        order.deliveryMethodSnapshot,
        order.deliverySnapshot?.addressLine ?? null,
        order.estimatedDeliveryDate,
      );

      order.status = OrderStatus.CONFIRMED;
      order.confirmedAt = new Date();
      order.confirmedByUserId = userId;
      // Confirmar NO modifica ownerUserId ni createdByUserId
      order.updatedByUserId = userId;
      const saved = await manager.getRepository(Order).save(order);

      await this.recordOrderEvent(
        manager,
        tenant.id,
        saved.id,
        OrderEventType.ORDER_CONFIRMED,
        userId,
        `Pedido ${saved.orderNumber} confirmado`,
        {
          linesCount,
          totalAmount: saved.totalAmount,
          currencyCode: saved.currencyCode,
        },
      );

      return this.hydrateDetail(manager, tenant.id, saved);
    });
  }

  async reassignOwner(
    userId: string,
    tenantId: string | undefined,
    orderId: string,
    dto: ReassignOrderOwnerDto,
  ): Promise<OrderDetailDto> {
    return this.database.transaction(async (manager) => {
      const { tenant } = await this.requireTenant(
        manager,
        userId,
        tenantId,
        CommercialPermission.ORDERS_REASSIGN,
      );

      const order = await this.requireOrder(manager, tenant.id, orderId, true);
      await this.requireActiveTenantMember(manager, tenant.id, dto.ownerUserId);

      const previousOwnerUserId = order.ownerUserId;
      if (previousOwnerUserId === dto.ownerUserId) {
        return this.hydrateDetail(manager, tenant.id, order);
      }

      order.ownerUserId = dto.ownerUserId;
      order.updatedByUserId = userId;
      const saved = await manager.getRepository(Order).save(order);

      const reason = normalizeMultilineOptionalText(dto.reason);
      await this.recordOrderEvent(
        manager,
        tenant.id,
        saved.id,
        OrderEventType.ORDER_OWNER_REASSIGNED,
        userId,
        `Responsable del pedido ${saved.orderNumber} reasignado`,
        {
          previousOwnerUserId,
          newOwnerUserId: dto.ownerUserId,
          reason,
        },
        previousOwnerUserId,
        dto.ownerUserId,
      );

      return this.hydrateDetail(manager, tenant.id, saved);
    });
  }

  // ===== Helpers de validación, numeración e hidratación =====

  private assertReadyForConfirmation(
    linesCount: number,
    salesChannelId: string | null,
    deliveryMethod: OrderDeliveryMethodSnapshot | null,
    addressLine: string | null,
    estimatedDeliveryDate: string | null,
  ) {
    if (!salesChannelId) {
      throw new BadRequestException(
        'Para confirmar el pedido debes seleccionar un canal de venta',
      );
    }
    if (!deliveryMethod) {
      throw new BadRequestException(
        'Para confirmar el pedido debes seleccionar una modalidad de entrega',
      );
    }
    if (linesCount < 1) {
      throw new BadRequestException(
        'Para confirmar el pedido debes agregar al menos una línea de producto válida',
      );
    }
    if (deliveryMethod.requiresAddress && !addressLine?.trim()) {
      throw new BadRequestException(
        `La modalidad "${deliveryMethod.name}" requiere una dirección de entrega del cliente`,
      );
    }
    if (deliveryMethod.requiresDate && !estimatedDeliveryDate) {
      throw new BadRequestException(
        `La modalidad "${deliveryMethod.name}" requiere una fecha estimada de entrega`,
      );
    }
  }

  private async validateHeaderReferences(
    manager: EntityManager,
    tenantId: string,
    ids: {
      clientId: string;
      branchId: string;
      campaignId: string | null;
      salesChannelId: string | null;
      deliveryMethodId: string | null;
      currencyId: string;
    },
    existing?: Order,
  ) {
    const client = await manager.getRepository(Client).findOne({
      where: { id: ids.clientId, tenantId },
    });
    if (!client) {
      throw new BadRequestException(
        'El cliente seleccionado no pertenece a la empresa activa',
      );
    }
    if (!client.isActive && (!existing || existing.clientId !== client.id)) {
      throw new BadRequestException(
        'El cliente seleccionado se encuentra inactivo',
      );
    }

    const branch = await manager.getRepository(Branch).findOne({
      where: { id: ids.branchId, tenantId },
    });
    if (!branch) {
      throw new BadRequestException(
        'La sucursal seleccionada no pertenece a la empresa activa',
      );
    }
    if (!branch.isActive && (!existing || existing.branchId !== branch.id)) {
      throw new BadRequestException(
        'La sucursal seleccionada se encuentra inactiva',
      );
    }

    let campaign: Campaign | null = null;
    if (ids.campaignId) {
      campaign = await manager.getRepository(Campaign).findOne({
        where: { id: ids.campaignId, tenantId },
      });
      if (!campaign) {
        throw new BadRequestException(
          'La campaña seleccionada no pertenece a la empresa activa',
        );
      }
      const isSelectable =
        campaign.status === CampaignStatus.ACTIVE ||
        campaign.status === CampaignStatus.PLANNED;
      if (!isSelectable && (!existing || existing.campaignId !== campaign.id)) {
        throw new BadRequestException(
          'La campaña seleccionada no está activa ni planificada',
        );
      }
    }

    let salesChannel: SalesChannel | null = null;
    if (ids.salesChannelId) {
      salesChannel = await manager.getRepository(SalesChannel).findOne({
        where: { id: ids.salesChannelId, tenantId },
      });
      if (!salesChannel) {
        throw new BadRequestException(
          'El canal de venta seleccionado no pertenece a la empresa activa',
        );
      }
      if (
        !salesChannel.isActive &&
        (!existing || existing.salesChannelId !== salesChannel.id)
      ) {
        throw new BadRequestException(
          'El canal de venta seleccionado se encuentra inactivo',
        );
      }
    }

    let deliveryMethod: DeliveryMethod | null = null;
    let deliveryMethodSnapshot: OrderDeliveryMethodSnapshot | null = null;
    if (ids.deliveryMethodId) {
      deliveryMethod = await manager.getRepository(DeliveryMethod).findOne({
        where: { id: ids.deliveryMethodId, tenantId },
      });
      if (!deliveryMethod) {
        throw new BadRequestException(
          'La modalidad de entrega seleccionada no pertenece a la empresa activa',
        );
      }
      if (
        !deliveryMethod.isActive &&
        (!existing || existing.deliveryMethodId !== deliveryMethod.id)
      ) {
        throw new BadRequestException(
          'La modalidad de entrega seleccionada se encuentra inactiva',
        );
      }
      deliveryMethodSnapshot = {
        id: deliveryMethod.id,
        name: deliveryMethod.name,
        code: deliveryMethod.code,
        requiresAddress: deliveryMethod.requiresAddress,
        requiresDate: deliveryMethod.requiresDate,
        allowsAdditionalCost: deliveryMethod.allowsAdditionalCost,
        requiresTracking: deliveryMethod.requiresTracking,
      };
    }

    const enabledCurrency = await manager
      .getRepository(TenantCurrency)
      .findOne({
        where: { tenantId, currencyId: ids.currencyId, enabled: true },
      });
    const currency = await manager.getRepository(Currency).findOne({
      where: { id: ids.currencyId },
    });
    if (
      !currency ||
      (!enabledCurrency && (!existing || existing.currencyId !== currency.id))
    ) {
      throw new BadRequestException(
        'La moneda seleccionada no está habilitada para la empresa activa',
      );
    }

    return {
      client,
      branch,
      campaign,
      salesChannel,
      deliveryMethod,
      deliveryMethodSnapshot,
      currency,
    };
  }

  private async prepareOrderLines(
    manager: EntityManager,
    tenantId: string,
    inputs: OrderLineInputDto[],
  ) {
    if (!inputs.length) return [];

    const productIds = Array.from(new Set(inputs.map((i) => i.productId)));
    const variantIds = Array.from(new Set(inputs.map((i) => i.variantId)));

    const [products, variants, skus, variantLabels] = await Promise.all([
      manager.getRepository(Product).find({
        where: { tenantId, id: In(productIds) },
      }),
      manager.getRepository(ProductVariant).find({
        where: { tenantId, id: In(variantIds) },
      }),
      manager.getRepository(ProductVariantIdentifier).find({
        where: {
          tenantId,
          variantId: In(variantIds),
          kind: ProductIdentifierKind.SKU,
        },
      }),
      loadProductVariantLabels(manager, tenantId, variantIds),
    ]);

    const productMap = new Map(products.map((p) => [p.id, p]));
    const variantMap = new Map(variants.map((v) => [v.id, v]));
    const skuMap = new Map<string, string>();
    for (const identifier of skus) {
      if (!identifier.retiredAt && !skuMap.has(identifier.variantId)) {
        skuMap.set(identifier.variantId, identifier.value);
      }
    }

    return inputs.map((input, idx) => {
      const product = productMap.get(input.productId);
      if (!product || !product.isActive) {
        throw new BadRequestException(
          `Línea ${idx + 1}: el producto no existe o está inactivo en la empresa activa`,
        );
      }
      if (!product.sellable) {
        throw new BadRequestException(
          `Línea ${idx + 1}: el producto "${product.name}" no está habilitado para venta`,
        );
      }

      const variant = variantMap.get(input.variantId);
      if (!variant || !variant.isActive || variant.productId !== product.id) {
        throw new BadRequestException(
          `Línea ${idx + 1}: la variante seleccionada no pertenece al producto o está inactiva`,
        );
      }

      const requiresCustomization = input.requiresCustomization === true;
      if (requiresCustomization && !product.customizable) {
        throw new BadRequestException(
          `Línea ${idx + 1}: "${product.name}" es un producto listo para venta y no admite personalización`,
        );
      }

      const math = computeLineSubtotal(
        input.quantity,
        input.unitPrice,
        input.lineDiscountAmount ?? '0.00',
      );

      return {
        id: input.id ?? null,
        productId: product.id,
        variantId: variant.id,
        productCodeSnapshot: product.code,
        productNameSnapshot: product.name,
        variantLabelSnapshot:
          variantLabels.get(variant.id) ?? 'Variante predeterminada',
        skuSnapshot: skuMap.get(variant.id) ?? null,
        productTypeSnapshot: product.type,
        inventoryControlSnapshot: product.inventoryControl,
        isCustomizable: product.customizable,
        requiresCustomization,
        quantityFormatted: math.quantityFormatted,
        unitPriceFormatted: math.unitPriceFormatted,
        grossScaled: math.grossScaled,
        discountScaled: math.discountScaled,
        discountFormatted: math.discountFormatted,
        subtotalScaled: math.subtotalScaled,
        subtotalFormatted: math.subtotalFormatted,
        notes: normalizeMultilineOptionalText(input.notes),
      };
    });
  }

  private async nextOrderNumber(
    manager: EntityManager,
    tenantId: string,
  ): Promise<string> {
    const rows = await manager.query<{ prefix: string; lastNumber: number }[]>(
      `INSERT INTO "order_document_sequences" ("tenantId", "prefix", "lastNumber", "updatedAt")
       VALUES ($1, 'PED', 1, now())
       ON CONFLICT ("tenantId")
       DO UPDATE SET
         "lastNumber" = "order_document_sequences"."lastNumber" + 1,
         "updatedAt" = now()
       RETURNING "prefix", "lastNumber"`,
      [tenantId],
    );
    const seq = rows[0];
    return `${seq.prefix}-${String(seq.lastNumber).padStart(4, '0')}`;
  }

  private async recordOrderEvent(
    manager: EntityManager,
    tenantId: string,
    orderId: string,
    eventType: OrderEventType,
    actorUserId: string,
    summary: string,
    metadata: Record<string, unknown>,
    previousOwnerUserId: string | null = null,
    newOwnerUserId: string | null = null,
  ) {
    const repo = manager.getRepository(OrderEvent);
    await repo.save(
      repo.create({
        tenantId,
        orderId,
        eventType,
        actorUserId,
        previousOwnerUserId,
        newOwnerUserId,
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

  private async hydrateSummaries(
    manager: EntityManager,
    tenantId: string,
    orders: Order[],
  ): Promise<OrderSummaryDto[]> {
    if (!orders.length) return [];

    const orderIds = orders.map((o) => o.id);
    const clientIds = Array.from(new Set(orders.map((o) => o.clientId)));
    const branchIds = Array.from(new Set(orders.map((o) => o.branchId)));
    const campaignIds = Array.from(
      new Set(orders.map((o) => o.campaignId).filter((v): v is string => !!v)),
    );
    const channelIds = Array.from(
      new Set(
        orders.map((o) => o.salesChannelId).filter((v): v is string => !!v),
      ),
    );
    const deliveryIds = Array.from(
      new Set(
        orders.map((o) => o.deliveryMethodId).filter((v): v is string => !!v),
      ),
    );
    const userIds = Array.from(
      new Set(
        orders.flatMap((o) => [
          o.ownerUserId,
          o.createdByUserId,
          o.updatedByUserId,
        ]),
      ),
    );

    const [
      clients,
      branches,
      campaigns,
      channels,
      deliveryMethods,
      actorsMap,
      lineAggs,
    ] = await Promise.all([
      manager
        .getRepository(Client)
        .find({ where: { tenantId, id: In(clientIds) } }),
      manager
        .getRepository(Branch)
        .find({ where: { tenantId, id: In(branchIds) } }),
      campaignIds.length
        ? manager
            .getRepository(Campaign)
            .find({ where: { tenantId, id: In(campaignIds) } })
        : Promise.resolve([]),
      channelIds.length
        ? manager
            .getRepository(SalesChannel)
            .find({ where: { tenantId, id: In(channelIds) } })
        : Promise.resolve([]),
      deliveryIds.length
        ? manager
            .getRepository(DeliveryMethod)
            .find({ where: { tenantId, id: In(deliveryIds) } })
        : Promise.resolve([]),
      this.loadActorsMap(manager, tenantId, userIds),
      manager
        .createQueryBuilder(OrderLine, 'l')
        .select('l."orderId"', 'orderId')
        .addSelect('COUNT(*)::int', 'linesCount')
        .addSelect('COALESCE(SUM(l.quantity), 0)::text', 'totalUnits')
        .where('l."tenantId" = :tenantId AND l."orderId" IN (:...orderIds)', {
          tenantId,
          orderIds,
        })
        .groupBy('l."orderId"')
        .getRawMany<{
          orderId: string;
          linesCount: number;
          totalUnits: string;
        }>(),
    ]);

    const clientMap = new Map(clients.map((c) => [c.id, c]));
    const branchMap = new Map(branches.map((b) => [b.id, b]));
    const campaignMap = new Map(campaigns.map((cp) => [cp.id, cp]));
    const channelMap = new Map(channels.map((s) => [s.id, s]));
    const deliveryMap = new Map(deliveryMethods.map((d) => [d.id, d]));
    const aggMap = new Map(lineAggs.map((a) => [a.orderId, a]));

    return orders.map((o) => {
      const client = clientMap.get(o.clientId);
      const branch = branchMap.get(o.branchId);
      const campaign = o.campaignId ? campaignMap.get(o.campaignId) : null;
      const channel = o.salesChannelId
        ? channelMap.get(o.salesChannelId)
        : null;
      const delivery = o.deliveryMethodId
        ? deliveryMap.get(o.deliveryMethodId)
        : null;
      const agg = aggMap.get(o.id);

      return {
        id: o.id,
        tenantId: o.tenantId,
        orderNumber: o.orderNumber,
        clientId: o.clientId,
        clientName: client?.fullName ?? o.deliverySnapshot?.clientName ?? '—',
        clientWhatsapp:
          client?.whatsapp ?? o.deliverySnapshot?.clientWhatsapp ?? null,
        branchId: o.branchId,
        branchName: branch?.name ?? '—',
        campaignId: o.campaignId,
        campaignName: campaign?.name ?? null,
        salesChannelId: o.salesChannelId,
        salesChannelName: o.salesChannelId ? (channel?.name ?? '—') : null,
        deliveryMethodId: o.deliveryMethodId,
        deliveryMethodName: o.deliveryMethodId
          ? (delivery?.name ?? o.deliveryMethodSnapshot?.name ?? '—')
          : null,
        currencyId: o.currencyId,
        currencyCode: o.currencyCode,
        orderDate: o.orderDate,
        estimatedDeliveryDate: o.estimatedDeliveryDate,
        status: o.status,
        paymentStatus: o.paymentStatus,
        productionStatus: o.productionStatus,
        linesCount: Number(agg?.linesCount ?? 0),
        totalUnits: this.trimQuantity(agg?.totalUnits ?? '0'),
        subtotalAmount: o.subtotalAmount,
        lineDiscountsTotal: o.lineDiscountsTotal,
        orderDiscountAmount: o.orderDiscountAmount,
        discountAmount: o.discountAmount,
        totalAmount: o.totalAmount,
        paidAmount: o.paidAmount,
        balanceAmount: o.balanceAmount,
        baseCurrencyId: o.baseCurrencyId,
        baseCurrencyCode: o.baseCurrencyCode,
        exchangeRateId: o.exchangeRateId,
        exchangeRateValue: o.exchangeRateValue,
        exchangeRateDate: o.exchangeRateDate,
        exchangeRateSource: o.exchangeRateSource,
        baseTotalAmount: o.baseTotalAmount,
        owner: this.actorOrFallback(actorsMap, o.ownerUserId),
        createdBy: this.actorOrFallback(actorsMap, o.createdByUserId),
        updatedBy: this.actorOrFallback(actorsMap, o.updatedByUserId),
        confirmedAt: o.confirmedAt,
        createdAt: o.createdAt,
        updatedAt: o.updatedAt,
      };
    });
  }

  private async hydrateDetail(
    manager: EntityManager,
    tenantId: string,
    order: Order,
  ): Promise<OrderDetailDto> {
    const [summary] = await this.hydrateSummaries(manager, tenantId, [order]);
    const [lines, events] = await Promise.all([
      manager.getRepository(OrderLine).find({
        where: { tenantId, orderId: order.id },
        order: { lineNumber: 'ASC' },
      }),
      manager.getRepository(OrderEvent).find({
        where: { tenantId, orderId: order.id },
        order: { createdAt: 'DESC', id: 'DESC' },
      }),
    ]);

    const eventUserIds = Array.from(
      new Set(
        events.flatMap((e) =>
          [e.actorUserId, e.previousOwnerUserId, e.newOwnerUserId].filter(
            (v): v is string => !!v,
          ),
        ),
      ),
    );

    const [stockMap, eventActorsMap, customizationsMap, payments, deliveries] =
      await Promise.all([
        this.loadVariantStockMap(
          manager,
          tenantId,
          lines.map((l) => ({
            variantId: l.variantId,
            inventoryControl: l.inventoryControlSnapshot,
          })),
        ),
        this.loadActorsMap(manager, tenantId, eventUserIds),
        this.customizations.loadCustomizationsForLines(
          manager,
          tenantId,
          lines.map((l) => l.id),
        ),
        this.operations.loadPaymentsForOrder(manager, tenantId, order.id),
        this.operations.loadDeliveriesForOrder(manager, tenantId, order.id),
      ]);

    const lineDtos: OrderLineResponseDto[] = lines.map((l) => {
      const stock = stockMap.get(l.variantId) ?? {
        availableQuantity: null,
        stockStatus: 'NOT_APPLICABLE' as const,
      };
      return {
        id: l.id,
        lineNumber: l.lineNumber,
        productId: l.productId,
        variantId: l.variantId,
        productCodeSnapshot: l.productCodeSnapshot,
        productNameSnapshot: l.productNameSnapshot,
        variantLabelSnapshot: l.variantLabelSnapshot,
        skuSnapshot: l.skuSnapshot,
        productTypeSnapshot: l.productTypeSnapshot,
        inventoryControlSnapshot: l.inventoryControlSnapshot,
        isCustomizable: l.isCustomizable,
        requiresCustomization: l.requiresCustomization,
        quantity: this.trimQuantity(l.quantity),
        unitPrice: l.unitPrice,
        lineDiscountAmount: l.lineDiscountAmount,
        lineSubtotal: l.lineSubtotal,
        deliveredQuantity: this.trimQuantity(l.deliveredQuantity),
        notes: l.notes,
        availableQuantity: stock.availableQuantity,
        stockStatus: stock.stockStatus,
        customizations: customizationsMap.get(l.id) ?? [],
      };
    });

    const eventDtos: OrderEventResponseDto[] = events.map((e) => ({
      id: e.id,
      eventType: e.eventType,
      actor: this.actorOrFallback(eventActorsMap, e.actorUserId),
      previousOwner: e.previousOwnerUserId
        ? this.actorOrFallback(eventActorsMap, e.previousOwnerUserId)
        : null,
      newOwner: e.newOwnerUserId
        ? this.actorOrFallback(eventActorsMap, e.newOwnerUserId)
        : null,
      summary: e.summary,
      metadata: e.metadata,
      createdAt: e.createdAt,
    }));

    return {
      ...summary,
      deliveryAddressId: order.deliveryAddressId,
      deliveryContactId: order.deliveryContactId,
      deliveryMethodSnapshot: order.deliveryMethodSnapshot,
      deliverySnapshot: order.deliverySnapshot,
      notes: order.notes,
      cancelledAt: order.cancelledAt,
      cancellationReasonId: order.cancellationReasonId,
      cancellationReasonNameSnapshot: order.cancellationReasonNameSnapshot,
      cancellationObservations: order.cancellationObservations,
      deliveredAt: order.deliveredAt,
      lines: lineDtos,
      payments,
      deliveries,
      events: eventDtos,
    };
  }

  private async loadVariantStockMap(
    manager: EntityManager,
    tenantId: string,
    entries: { variantId: string; inventoryControl: string }[],
  ): Promise<Map<string, StockInfo>> {
    const result = new Map<string, StockInfo>();
    const trackedIds = Array.from(
      new Set(
        entries
          .filter((e) => e.inventoryControl !== String(InventoryControl.NONE))
          .map((e) => e.variantId),
      ),
    );

    for (const e of entries) {
      if (e.inventoryControl === String(InventoryControl.NONE)) {
        result.set(e.variantId, {
          availableQuantity: null,
          stockStatus: 'NOT_APPLICABLE',
        });
      }
    }

    if (!trackedIds.length) return result;

    const rows = await manager
      .createQueryBuilder(InventoryBalance, 'ib')
      .innerJoin(
        Warehouse,
        'w',
        'w.id = ib."warehouseId" AND w."tenantId" = ib."tenantId"',
      )
      .select('ib."variantId"', 'variantId')
      .addSelect(
        'COALESCE(SUM(ib."physicalQuantity" - ib."reservedQuantity"), 0)::text',
        'available',
      )
      .where(
        'ib."tenantId" = :tenantId AND ib."variantId" IN (:...variantIds) AND w."isActive" = true AND w."isTransit" = false',
        { tenantId, variantIds: trackedIds },
      )
      .groupBy('ib."variantId"')
      .getRawMany<{ variantId: string; available: string }>();

    const availableMap = new Map(rows.map((r) => [r.variantId, r.available]));
    for (const variantId of trackedIds) {
      const raw = availableMap.get(variantId) ?? '0';
      const trimmed = this.trimQuantity(raw);
      const numeric = Number(trimmed);
      result.set(variantId, {
        availableQuantity: trimmed,
        stockStatus: numeric > 0 ? 'IN_STOCK' : 'OUT_OF_STOCK',
      });
    }

    return result;
  }

  private async loadActiveOwners(
    manager: EntityManager,
    tenantId: string,
  ): Promise<OrderOwnerOptionDto[]> {
    const rows = await manager
      .createQueryBuilder(TenantMembership, 'm')
      .innerJoin(User, 'u', 'u.id = m."userId"')
      .select('u.id', 'id')
      .addSelect('u."firstName"', 'firstName')
      .addSelect('u."lastName"', 'lastName')
      .addSelect('u.email', 'email')
      .addSelect('m.role', 'role')
      .where('m."tenantId" = :tenantId AND m."isActive" = true', { tenantId })
      .orderBy('u."firstName"', 'ASC')
      .addOrderBy('u.email', 'ASC')
      .getRawMany<{
        id: string;
        firstName: string | null;
        lastName: string | null;
        email: string;
        role: string;
      }>();

    return rows.map((r) => {
      const fullName = this.buildUserFullName(r.firstName, r.lastName, r.email);
      return {
        id: r.id,
        fullName,
        initials: this.buildInitials(fullName),
        email: r.email,
        isActiveMember: true,
        role: r.role,
      };
    });
  }

  private async loadActorsMap(
    manager: EntityManager,
    tenantId: string,
    userIds: string[],
  ): Promise<Map<string, OrderActorDto>> {
    const map = new Map<string, OrderActorDto>();
    if (!userIds.length) return map;

    const rows = await manager
      .createQueryBuilder(User, 'u')
      .leftJoin(
        TenantMembership,
        'm',
        'm."userId" = u.id AND m."tenantId" = :tenantId',
        { tenantId },
      )
      .select('u.id', 'id')
      .addSelect('u."firstName"', 'firstName')
      .addSelect('u."lastName"', 'lastName')
      .addSelect('u.email', 'email')
      .addSelect('COALESCE(m."isActive", false)', 'isActiveMember')
      .where('u.id IN (:...userIds)', { userIds })
      .getRawMany<{
        id: string;
        firstName: string | null;
        lastName: string | null;
        email: string;
        isActiveMember: boolean;
      }>();

    for (const r of rows) {
      const fullName = this.buildUserFullName(r.firstName, r.lastName, r.email);
      map.set(r.id, {
        id: r.id,
        fullName,
        initials: this.buildInitials(fullName),
        email: r.email,
        isActiveMember: Boolean(r.isActiveMember),
      });
    }
    return map;
  }

  private actorOrFallback(
    map: Map<string, OrderActorDto>,
    userId: string,
  ): OrderActorDto {
    return (
      map.get(userId) ?? {
        id: userId,
        fullName: 'Usuario histórico',
        initials: 'UH',
        email: '',
        isActiveMember: false,
      }
    );
  }

  private buildUserFullName(
    firstName: string | null,
    lastName: string | null,
    email: string,
  ): string {
    const combined = `${firstName ?? ''} ${lastName ?? ''}`.trim();
    return combined || email;
  }

  private buildInitials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return 'U';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }

  private async resolveExchangeRateSnapshot(
    manager: EntityManager,
    tenant: Tenant,
    currencyId: string,
    orderDate: string,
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
        exchangeRateDate: new Date(`${orderDate}T12:00:00.000Z`),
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
        : new Date(`${orderDate}T12:00:00.000Z`);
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

    const asOfIso = `${orderDate}T23:59:59.999Z`;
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

    const trimmedRate = this.roundDecimalString(resolved.rate, 8);
    const ref = resolved.references[0];
    return {
      baseCurrencyId: baseCurrency.id,
      baseCurrencyCode: baseCurrency.code,
      exchangeRateId: ref?.id ?? null,
      exchangeRateValue: trimmedRate,
      exchangeRateDate: ref?.effectiveAt
        ? new Date(ref.effectiveAt)
        : new Date(asOfIso),
      exchangeRateSource: `${latest.provider}_${latest.captureMethod}`,
    };
  }

  async getDashboard(
    userId: string,
    tenantId: string | undefined,
    query: CommercialDashboardQueryDto,
  ): Promise<CommercialDashboardResponseDto> {
    return this.database.transaction(async (manager) => {
      const { tenant } = await this.requireTenant(
        manager,
        userId,
        tenantId,
        CommercialPermission.ORDERS_VIEW,
      );

      const dateFrom = this.normalizeDateOnly(query.dateFrom, 'Fecha desde');
      const dateTo = this.normalizeDateOnly(query.dateTo, 'Fecha hasta');
      const effectiveOwnerId =
        query.scope === 'mine' ? userId : query.ownerUserId || undefined;

      const applyOrderFilters = (
        qb: ReturnType<EntityManager['createQueryBuilder']>,
        alias = 'o',
      ) => {
        qb.where(`${alias}."tenantId" = :tenantId`, { tenantId: tenant.id });
        if (effectiveOwnerId) {
          qb.andWhere(`${alias}."ownerUserId" = :ownerUserId`, {
            ownerUserId: effectiveOwnerId,
          });
        }
        if (query.campaignId) {
          qb.andWhere(`${alias}."campaignId" = :campaignId`, {
            campaignId: query.campaignId,
          });
        }
        if (query.branchId) {
          qb.andWhere(`${alias}."branchId" = :branchId`, {
            branchId: query.branchId,
          });
        }
        if (dateFrom) {
          qb.andWhere(`${alias}."orderDate" >= :dateFrom`, { dateFrom });
        }
        if (dateTo) {
          qb.andWhere(`${alias}."orderDate" <= :dateTo`, { dateTo });
        }
      };

      // 1. KPIs de pedidos
      const kpiQb = manager
        .createQueryBuilder(Order, 'o')
        .select('COUNT(*)::int', 'totalOrders')
        .addSelect(
          `COUNT(*) FILTER (WHERE o.status IN ('DRAFT','CONFIRMED'))::int`,
          'activeOrders',
        )
        .addSelect(
          `COUNT(*) FILTER (WHERE o.status = 'DRAFT')::int`,
          'draftOrders',
        )
        .addSelect(
          `COUNT(*) FILTER (WHERE o.status = 'CONFIRMED')::int`,
          'confirmedOrders',
        )
        .addSelect(
          `COUNT(*) FILTER (WHERE o.status = 'DELIVERED')::int`,
          'deliveredOrders',
        )
        .addSelect(
          `COUNT(*) FILTER (WHERE o.status = 'CANCELLED')::int`,
          'cancelledOrders',
        )
        .addSelect(
          `COUNT(*) FILTER (WHERE o.status = 'CONFIRMED')::int`,
          'pendingDeliveryOrders',
        )
        .addSelect(
          `COUNT(*) FILTER (WHERE o.status <> 'CANCELLED' AND o."balanceAmount" > 0)::int`,
          'pendingPaymentOrders',
        );
      applyOrderFilters(kpiQb, 'o');

      // 2. Ventas y saldos por moneda (pedidos no cancelados, sin mezclar monedas)
      const salesQb = manager
        .createQueryBuilder(Order, 'o')
        .select('o."currencyCode"', 'currencyCode')
        .addSelect('COUNT(*)::int', 'ordersCount')
        .addSelect('COALESCE(SUM(o."totalAmount"), 0)', 'salesTotal')
        .addSelect('COALESCE(SUM(o."paidAmount"), 0)', 'appliedPaidTotal')
        .addSelect(
          'COALESCE(SUM(CASE WHEN o."balanceAmount" > 0 THEN o."balanceAmount" ELSE 0 END), 0)',
          'pendingBalanceTotal',
        );
      applyOrderFilters(salesQb, 'o');
      salesQb
        .andWhere('o.status <> :cancelled', {
          cancelled: OrderStatus.CANCELLED,
        })
        .groupBy('o."currencyCode"')
        .orderBy('o."currencyCode"', 'ASC');

      // 3. Cobros recibidos por moneda del pago (pagos vigentes POSTED, separado de ventas)
      const collectionsQb = manager
        .createQueryBuilder(OrderPayment, 'p')
        .innerJoin(
          Order,
          'o',
          'o.id = p."orderId" AND o."tenantId" = p."tenantId"',
        )
        .select('p."currencyCode"', 'currencyCode')
        .addSelect('COUNT(*)::int', 'paymentsCount')
        .addSelect('COALESCE(SUM(p.amount), 0)', 'collectedTotal')
        .addSelect(
          'SUM(CASE WHEN p."vesEquivalentAmount" IS NOT NULL THEN p."vesEquivalentAmount" ELSE NULL END)',
          'vesEquivalentTotal',
        )
        .where('p."tenantId" = :tenantId AND p.status = :posted', {
          tenantId: tenant.id,
          posted: OrderPaymentRecordStatus.POSTED,
        });
      if (effectiveOwnerId) {
        collectionsQb.andWhere('o."ownerUserId" = :ownerUserId', {
          ownerUserId: effectiveOwnerId,
        });
      }
      if (query.campaignId) {
        collectionsQb.andWhere('o."campaignId" = :campaignId', {
          campaignId: query.campaignId,
        });
      }
      if (query.branchId) {
        collectionsQb.andWhere('o."branchId" = :branchId', {
          branchId: query.branchId,
        });
      }
      if (dateFrom) {
        collectionsQb.andWhere('p."paymentDate" >= :dateFrom', { dateFrom });
      }
      if (dateTo) {
        collectionsQb.andWhere('p."paymentDate" <= :dateTo', { dateTo });
      }
      collectionsQb
        .groupBy('p."currencyCode"')
        .orderBy('p."currencyCode"', 'ASC');

      // 4. Desglose por estado de producción (pedidos no cancelados)
      const prodQb = manager
        .createQueryBuilder(Order, 'o')
        .select('o."productionStatus"', 'status')
        .addSelect('COUNT(*)::int', 'count');
      applyOrderFilters(prodQb, 'o');
      prodQb
        .andWhere('o.status <> :cancelled', {
          cancelled: OrderStatus.CANCELLED,
        })
        .groupBy('o."productionStatus"');

      // 5. Personalizaciones pendientes de aprobación en pedidos activos
      const custQb = manager
        .createQueryBuilder(OrderLineCustomization, 'c')
        .innerJoin(
          Order,
          'o',
          'o.id = c."orderId" AND o."tenantId" = c."tenantId"',
        )
        .select('COUNT(*)::int', 'pending')
        .where(
          `c."tenantId" = :tenantId AND c."approvalStatus" <> :approved AND o.status IN ('DRAFT','CONFIRMED')`,
          {
            tenantId: tenant.id,
            approved: CustomizationApprovalStatus.APPROVED,
          },
        );
      if (effectiveOwnerId) {
        custQb.andWhere('o."ownerUserId" = :ownerUserId', {
          ownerUserId: effectiveOwnerId,
        });
      }
      if (query.campaignId) {
        custQb.andWhere('o."campaignId" = :campaignId', {
          campaignId: query.campaignId,
        });
      }
      if (query.branchId) {
        custQb.andWhere('o."branchId" = :branchId', {
          branchId: query.branchId,
        });
      }
      if (dateFrom) {
        custQb.andWhere('o."orderDate" >= :dateFrom', { dateFrom });
      }
      if (dateTo) {
        custQb.andWhere('o."orderDate" <= :dateTo', { dateTo });
      }

      // 6. Carga comercial por responsable
      const ownerQb = manager
        .createQueryBuilder(Order, 'o')
        .select('o."ownerUserId"', 'ownerUserId')
        .addSelect('COUNT(*)::int', 'ordersCount')
        .addSelect(
          `COUNT(*) FILTER (WHERE o.status IN ('DRAFT','CONFIRMED'))::int`,
          'activeOrdersCount',
        )
        .addSelect(
          `COUNT(*) FILTER (WHERE o.status = 'CONFIRMED')::int`,
          'pendingDeliveryCount',
        )
        .addSelect(
          `COUNT(*) FILTER (WHERE o.status <> 'CANCELLED' AND o."balanceAmount" > 0)::int`,
          'pendingPaymentCount',
        );
      applyOrderFilters(ownerQb, 'o');
      ownerQb
        .andWhere('o.status <> :cancelled', {
          cancelled: OrderStatus.CANCELLED,
        })
        .groupBy('o."ownerUserId"')
        .orderBy('COUNT(*)', 'DESC');

      // 7. Pedidos recientes
      const recentOrdersQb = manager.createQueryBuilder(Order, 'o');
      applyOrderFilters(recentOrdersQb, 'o');
      recentOrdersQb
        .orderBy('o."createdAt"', 'DESC')
        .addOrderBy('o.id', 'DESC')
        .take(8);

      // 8. Cobros recientes (con actor que registró el pago vs responsable actual del pedido)
      const recentPaymentsQb = manager
        .createQueryBuilder(OrderPayment, 'p')
        .innerJoin(
          Order,
          'o',
          'o.id = p."orderId" AND o."tenantId" = p."tenantId"',
        )
        .leftJoin(
          Client,
          'cl',
          'cl.id = o."clientId" AND cl."tenantId" = o."tenantId"',
        )
        .select('p.id', 'id')
        .addSelect('p."orderId"', 'orderId')
        .addSelect('o."orderNumber"', 'orderNumber')
        .addSelect('cl."fullName"', 'clientName')
        .addSelect('p."paymentMethod"', 'paymentMethod')
        .addSelect('p."currencyCode"', 'currencyCode')
        .addSelect('p.amount', 'amount')
        .addSelect('o."currencyCode"', 'orderCurrencyCode')
        .addSelect('p."orderCurrencyAmount"', 'orderCurrencyAmount')
        .addSelect('p."paymentDate"', 'paymentDate')
        .addSelect('p.reference', 'reference')
        .addSelect('p."recordedByUserId"', 'recordedByUserId')
        .addSelect('o."ownerUserId"', 'orderOwnerUserId')
        .where('p."tenantId" = :tenantId AND p.status = :posted', {
          tenantId: tenant.id,
          posted: OrderPaymentRecordStatus.POSTED,
        });
      if (effectiveOwnerId) {
        recentPaymentsQb.andWhere('o."ownerUserId" = :ownerUserId', {
          ownerUserId: effectiveOwnerId,
        });
      }
      if (query.campaignId) {
        recentPaymentsQb.andWhere('o."campaignId" = :campaignId', {
          campaignId: query.campaignId,
        });
      }
      if (query.branchId) {
        recentPaymentsQb.andWhere('o."branchId" = :branchId', {
          branchId: query.branchId,
        });
      }
      if (dateFrom) {
        recentPaymentsQb.andWhere('p."paymentDate" >= :dateFrom', { dateFrom });
      }
      if (dateTo) {
        recentPaymentsQb.andWhere('p."paymentDate" <= :dateTo', { dateTo });
      }
      recentPaymentsQb
        .orderBy('p."paymentDate"', 'DESC')
        .addOrderBy('p."createdAt"', 'DESC')
        .take(8);

      const [
        kpiRow,
        salesRows,
        collectionRows,
        prodRows,
        custRow,
        ownerRows,
        recentOrderEntities,
        recentPaymentRows,
      ] = await Promise.all([
        kpiQb.getRawOne<{
          totalOrders: number;
          activeOrders: number;
          draftOrders: number;
          confirmedOrders: number;
          deliveredOrders: number;
          cancelledOrders: number;
          pendingDeliveryOrders: number;
          pendingPaymentOrders: number;
        }>(),
        salesQb.getRawMany<{
          currencyCode: string;
          ordersCount: number;
          salesTotal: string;
          appliedPaidTotal: string;
          pendingBalanceTotal: string;
        }>(),
        collectionsQb.getRawMany<{
          currencyCode: string;
          paymentsCount: number;
          collectedTotal: string;
          vesEquivalentTotal: string | null;
        }>(),
        prodQb.getRawMany<{ status: OrderProductionStatus; count: number }>(),
        custQb.getRawOne<{ pending: number }>(),
        ownerQb.getRawMany<{
          ownerUserId: string;
          ordersCount: number;
          activeOrdersCount: number;
          pendingDeliveryCount: number;
          pendingPaymentCount: number;
        }>(),
        recentOrdersQb.getMany(),
        recentPaymentsQb.getRawMany<{
          id: string;
          orderId: string;
          orderNumber: string;
          clientName: string | null;
          paymentMethod: string;
          currencyCode: string;
          amount: string;
          orderCurrencyCode: string;
          orderCurrencyAmount: string;
          paymentDate: string;
          reference: string | null;
          recordedByUserId: string;
          orderOwnerUserId: string;
        }>(),
      ]);

      const actorIds = Array.from(
        new Set([
          ...ownerRows.map((r) => r.ownerUserId),
          ...recentPaymentRows.flatMap((r) => [
            r.recordedByUserId,
            r.orderOwnerUserId,
          ]),
        ]),
      );
      const [actorsMap, recentOrders] = await Promise.all([
        this.loadActorsMap(manager, tenant.id, actorIds),
        this.hydrateSummaries(manager, tenant.id, recentOrderEntities),
      ]);

      const prodMap = new Map(
        prodRows.map((r) => [r.status, Number(r.count ?? 0)]),
      );
      const productionBreakdown = [
        OrderProductionStatus.PENDING,
        OrderProductionStatus.IN_DESIGN,
        OrderProductionStatus.IN_PRODUCTION,
        OrderProductionStatus.READY,
        OrderProductionStatus.NOT_APPLICABLE,
      ].map((status) => ({
        status,
        count: prodMap.get(status) ?? 0,
      }));

      return {
        tenantName: tenant.name,
        generatedAt: new Date().toISOString(),
        kpis: {
          totalOrders: Number(kpiRow?.totalOrders ?? 0),
          activeOrders: Number(kpiRow?.activeOrders ?? 0),
          draftOrders: Number(kpiRow?.draftOrders ?? 0),
          confirmedOrders: Number(kpiRow?.confirmedOrders ?? 0),
          deliveredOrders: Number(kpiRow?.deliveredOrders ?? 0),
          cancelledOrders: Number(kpiRow?.cancelledOrders ?? 0),
          pendingDeliveryOrders: Number(kpiRow?.pendingDeliveryOrders ?? 0),
          pendingPaymentOrders: Number(kpiRow?.pendingPaymentOrders ?? 0),
          pendingCustomizationApprovals: Number(custRow?.pending ?? 0),
        },
        salesByCurrency: salesRows.map((r) => ({
          currencyCode: r.currencyCode,
          ordersCount: Number(r.ordersCount ?? 0),
          salesTotal: Number(r.salesTotal ?? 0).toFixed(2),
          appliedPaidTotal: Number(r.appliedPaidTotal ?? 0).toFixed(2),
          pendingBalanceTotal: Number(r.pendingBalanceTotal ?? 0).toFixed(2),
        })),
        collectionsByCurrency: collectionRows.map((r) => ({
          currencyCode: r.currencyCode,
          paymentsCount: Number(r.paymentsCount ?? 0),
          collectedTotal: Number(r.collectedTotal ?? 0).toFixed(2),
          vesEquivalentTotal:
            r.vesEquivalentTotal !== null && r.vesEquivalentTotal !== undefined
              ? Number(r.vesEquivalentTotal).toFixed(2)
              : null,
        })),
        productionBreakdown,
        byOwner: ownerRows.map((r) => ({
          owner: actorsMap.get(r.ownerUserId) ?? {
            id: r.ownerUserId,
            fullName: 'Usuario',
            initials: 'US',
            email: '',
            isActiveMember: false,
          },
          ordersCount: Number(r.ordersCount ?? 0),
          activeOrdersCount: Number(r.activeOrdersCount ?? 0),
          pendingDeliveryCount: Number(r.pendingDeliveryCount ?? 0),
          pendingPaymentCount: Number(r.pendingPaymentCount ?? 0),
        })),
        recentOrders,
        recentPayments: recentPaymentRows.map((r) => ({
          id: r.id,
          orderId: r.orderId,
          orderNumber: r.orderNumber,
          clientName: r.clientName ?? 'Cliente',
          paymentMethod: r.paymentMethod,
          currencyCode: r.currencyCode,
          amount: Number(r.amount ?? 0).toFixed(2),
          orderCurrencyCode: r.orderCurrencyCode,
          orderCurrencyAmount: Number(r.orderCurrencyAmount ?? 0).toFixed(2),
          paymentDate:
            typeof r.paymentDate === 'string'
              ? r.paymentDate.slice(0, 10)
              : new Date(r.paymentDate).toISOString().slice(0, 10),
          reference: r.reference,
          recordedByName:
            actorsMap.get(r.recordedByUserId)?.fullName ?? 'Usuario',
          orderOwnerName:
            actorsMap.get(r.orderOwnerUserId)?.fullName ?? 'Usuario',
        })),
      };
    });
  }

  private async applyAgencyAndRecipientToSnapshot(
    manager: EntityManager,
    tenantId: string,
    client: Client,
    snapshot: ClientDeliverySnapshotDto,
    dto: Pick<
      CreateOrderDto,
      | 'courierAgencyId'
      | 'courierAgencyName'
      | 'courierAgencyCode'
      | 'courierAgencyBranch'
      | 'courierAgencyState'
      | 'courierAgencyCity'
      | 'courierAgencyAddress'
      | 'recipientName'
      | 'recipientDocument'
      | 'recipientPhone'
    >,
  ): Promise<void> {
    if (dto.courierAgencyId) {
      const agency = await manager
        .createQueryBuilder(CourierAgency, 'a')
        .where(
          'a.id = :id AND (a."tenantId" IS NULL OR a."tenantId" = :tenantId)',
          {
            id: dto.courierAgencyId,
            tenantId,
          },
        )
        .getOne();
      if (!agency) {
        throw new BadRequestException(
          'La agencia de envíos seleccionada no existe o no está disponible',
        );
      }
      snapshot.addressId = null;
      snapshot.addressType = ClientAddressType.AGENCY;
      snapshot.courierAgency = agency.courierCode;
      snapshot.agencyId = agency.id;
      snapshot.agencyCode = agency.code;
      snapshot.agencyBranch = agency.name;
      snapshot.addressLabel = `${agency.courierCode} ${agency.code} · ${agency.name}`;
      snapshot.addressLine = agency.address;
      snapshot.city = agency.city;
      snapshot.state = agency.state;
    } else if (
      normalizeOptionalText(dto.courierAgencyAddress) ||
      normalizeOptionalText(dto.courierAgencyBranch)
    ) {
      const courierName =
        normalizeOptionalText(dto.courierAgencyName)?.toUpperCase() ?? 'MRW';
      const branch = normalizeOptionalText(dto.courierAgencyBranch);
      const code = normalizeOptionalText(dto.courierAgencyCode);
      const addr = normalizeOptionalText(dto.courierAgencyAddress);
      snapshot.addressId = null;
      snapshot.addressType = ClientAddressType.AGENCY;
      snapshot.courierAgency = courierName;
      snapshot.agencyId = null;
      snapshot.agencyCode = code;
      snapshot.agencyBranch = branch;
      snapshot.addressLabel = [courierName, code, branch]
        .filter(Boolean)
        .join(' · ');
      snapshot.addressLine = addr ?? branch ?? courierName;
      snapshot.city = normalizeOptionalText(dto.courierAgencyCity);
      snapshot.state = normalizeOptionalText(dto.courierAgencyState);
    }

    const rName = normalizeOptionalText(dto.recipientName);
    const rDoc = normalizeOptionalText(dto.recipientDocument);
    const rPhone = normalizeOptionalText(dto.recipientPhone);

    if (
      rName !== null ||
      rDoc !== null ||
      rPhone !== null ||
      snapshot.addressType === ClientAddressType.AGENCY
    ) {
      snapshot.recipientName = rName ?? snapshot.contactName ?? client.fullName;
      snapshot.recipientDocument =
        rDoc ??
        formatDocumentDisplay(client.documentType, client.documentNumber) ??
        null;
      snapshot.recipientPhone =
        rPhone ??
        snapshot.contactWhatsapp ??
        snapshot.contactPhone ??
        client.whatsapp ??
        client.phone ??
        null;
    }
  }

  private roundDecimalString(value: string, maxDecimals: number): string {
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

  private trimQuantity(value: string): string {
    const num = String(value ?? '0').trim();
    if (!num.includes('.')) return num;
    return num.replace(/\.?0+$/, '') || '0';
  }

  private normalizeDateOnly(
    value: string | null | undefined,
    label: string,
  ): string | null {
    if (!value) return null;
    const trimmed = value.trim();
    if (!trimmed) return null;
    const match = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
    if (!match) {
      throw new BadRequestException(`${label} debe tener formato YYYY-MM-DD`);
    }
    return match[1];
  }

  private async requireActiveTenantMember(
    manager: EntityManager,
    tenantId: string,
    targetUserId: string,
  ) {
    const membership = await manager.getRepository(TenantMembership).findOne({
      where: { tenantId, userId: targetUserId, isActive: true },
    });
    if (!membership) {
      throw new BadRequestException(
        'El responsable seleccionado no es un miembro activo de la empresa',
      );
    }
    return membership;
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
    const { role, permissions } = await this.authorization.getPermissions(
      userId,
      tenantId,
      manager,
    );
    const tenant = await manager.getRepository(Tenant).findOne({
      where: { id: tenantId },
    });
    if (!tenant || tenant.status !== TenantStatus.ACTIVE) {
      throw new ForbiddenException('Empresa activa no disponible');
    }
    return { tenant, role, permissions };
  }
}
