import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In, SelectQueryBuilder } from 'typeorm';
import { AuditService } from '../tenants/audit.service';
import { TenantPermission } from '../tenants/tenant-authorization.service';
import { Tenant } from '../tenants/tenant.entity';
import { CatalogAccessService } from './catalog-access.service';
import { catalogPage } from './catalog-page.dto';
import {
  currencyResponse,
  GlobalCurrencyListDto,
  TenantCurrencyListDto,
  UpdateCurrencySettingsDto,
} from './currency.dto';
import { CurrencyFinancialRestrictions } from './currency-financial-restrictions';
import { Currency } from './currency.entity';
import { TenantCurrency } from './tenant-currency.entity';

const enabledExpression = 'COALESCE(assignment.enabled, false)';

@Injectable()
export class CurrenciesService {
  constructor(
    private readonly database: DataSource,
    private readonly access: CatalogAccessService,
    private readonly audit: AuditService,
    private readonly financial: CurrencyFinancialRestrictions,
  ) {}

  listGlobal(
    userId: string,
    tenantId: string | undefined,
    query: GlobalCurrencyListDto,
  ) {
    return this.database.transaction('REPEATABLE READ', async (manager) => {
      await this.access.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.CATALOGS_VIEW,
      );
      const currencies = manager
        .createQueryBuilder(Currency, 'currency')
        .where('currency."isActive"');
      const pagination = await this.paginate(currencies, query);
      return {
        items: (await currencies.getMany()).map(currencyResponse),
        ...pagination,
      };
    });
  }

  list(
    userId: string,
    tenantId: string | undefined,
    query: TenantCurrencyListDto,
  ) {
    return this.database.transaction('REPEATABLE READ', async (manager) => {
      const tenant = await this.access.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.CATALOGS_VIEW,
      );
      const currencies = manager
        .createQueryBuilder(Currency, 'currency')
        .leftJoin(
          TenantCurrency,
          'assignment',
          'assignment."currencyId" = currency.id AND assignment."tenantId" = :tenantId',
          { tenantId: tenant.id },
        )
        .where('(currency."isActive" OR assignment.id IS NOT NULL)');

      if (query.enabled !== undefined) {
        currencies.andWhere(`${enabledExpression} = :enabled`, {
          enabled: query.enabled === 'true',
        });
      }
      const pagination = await this.paginate(currencies, query);
      const rows = await currencies
        .select('currency.id', 'id')
        .addSelect('currency.code', 'code')
        .addSelect('currency.name', 'name')
        .addSelect('currency.symbol', 'symbol')
        .addSelect('currency.precision', 'precision')
        .addSelect('currency."isActive"', 'isActive')
        .addSelect(enabledExpression, 'enabled')
        .getRawMany<Currency & { enabled: boolean }>();
      const restrictions = await this.financial.inspect(
        manager,
        tenant,
        rows.filter(({ enabled }) => enabled).map(({ id }) => id),
      );

      return {
        items: rows.map((row) => ({
          ...currencyResponse(row),
          enabled: row.enabled,
          disableReason:
            this.assignmentReason(tenant, row.id) ??
            restrictions.disableReasons.get(row.id) ??
            null,
        })),
        ...pagination,
        stats: await this.stats(manager, tenant, restrictions),
      };
    });
  }

  async setStatus(
    userId: string,
    tenantId: string | undefined,
    currencyId: string,
    enabled: boolean,
  ) {
    await this.database.transaction(async (manager) => {
      const tenant = await this.access.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.CATALOGS_MANAGE,
        true,
      );
      const assignments = manager.getRepository(TenantCurrency);
      const previous = await assignments.findOneBy({
        tenantId: tenant.id,
        currencyId,
      });
      const currency = await manager.findOne(Currency, {
        where: { id: currencyId },
        lock: { mode: 'pessimistic_read' },
      });
      if (!currency || (!currency.isActive && !previous)) {
        throw new NotFoundException('Moneda no disponible en el catálogo.');
      }

      const wasEnabled = previous?.enabled ?? false;
      if (enabled === wasEnabled) return;
      if (enabled && !currency.isActive) {
        throw new ConflictException(
          'La moneda ya no está disponible en el catálogo global.',
        );
      }

      if (!enabled) {
        const assigned = this.assignmentReason(tenant, currencyId);
        if (assigned) throw new ConflictException(assigned);
        const { disableReasons } = await this.financial.inspect(
          manager,
          tenant,
          [currencyId],
        );
        const reason = disableReasons.get(currencyId);
        if (reason) throw new ConflictException(reason);
      }

      const saved = await assignments.save({
        ...previous,
        tenantId: tenant.id,
        currencyId,
        enabled,
      });
      await this.audit.log(
        tenant.id,
        userId,
        enabled ? 'CURRENCY_ENABLED' : 'CURRENCY_DISABLED',
        'TenantCurrency',
        saved.id,
        { currencyId, code: currency.code, before: wasEnabled, after: enabled },
        manager,
      );
    });
  }

  async updateSettings(
    userId: string,
    tenantId: string | undefined,
    changes: UpdateCurrencySettingsDto,
  ) {
    if (
      changes.baseCurrencyId === undefined &&
      changes.defaultCurrencyId === undefined
    ) {
      throw new BadRequestException(
        'Indica al menos una preferencia monetaria.',
      );
    }
    await this.database.transaction(async (manager) => {
      const tenant = await this.access.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.CATALOGS_MANAGE,
        true,
      );
      const baseCurrencyId =
        changes.baseCurrencyId?.toLowerCase() ?? tenant.baseCurrencyId;
      const defaultCurrencyId =
        changes.defaultCurrencyId?.toLowerCase() ?? tenant.defaultCurrencyId;
      if (!baseCurrencyId || !defaultCurrencyId) {
        throw new ConflictException(
          'Selecciona la moneda base y la predeterminada para completar la configuración inicial.',
        );
      }

      const baseChanged = baseCurrencyId !== tenant.baseCurrencyId;
      const defaultChanged = defaultCurrencyId !== tenant.defaultCurrencyId;
      if (!baseChanged && !defaultChanged) return;
      if (baseChanged) {
        const { baseChangeReason } = await this.financial.inspect(
          manager,
          tenant,
        );
        if (baseChangeReason) throw new ConflictException(baseChangeReason);
      }

      const changedIds = new Set<string>();
      if (baseChanged) changedIds.add(baseCurrencyId);
      if (defaultChanged) changedIds.add(defaultCurrencyId);
      for (const currencyId of [...changedIds].sort()) {
        const assignment = await manager.findOneBy(TenantCurrency, {
          tenantId: tenant.id,
          currencyId,
          enabled: true,
        });
        if (!assignment)
          throw new ConflictException(
            'Selecciona una moneda habilitada para esta empresa.',
          );
        const currency = await manager.findOne(Currency, {
          where: { id: currencyId },
          lock: { mode: 'pessimistic_read' },
        });
        if (!currency?.isActive)
          throw new ConflictException(
            'Selecciona una moneda disponible en el catálogo global.',
          );
      }

      await manager.update(Tenant, tenant.id, {
        baseCurrencyId,
        defaultCurrencyId,
      });
      if (baseChanged) {
        await this.audit.log(
          tenant.id,
          userId,
          'BASE_CURRENCY_CHANGED',
          'Tenant',
          tenant.id,
          { before: tenant.baseCurrencyId, after: baseCurrencyId },
          manager,
        );
      }
      if (defaultChanged) {
        await this.audit.log(
          tenant.id,
          userId,
          'DEFAULT_CURRENCY_CHANGED',
          'Tenant',
          tenant.id,
          { before: tenant.defaultCurrencyId, after: defaultCurrencyId },
          manager,
        );
      }
    });
  }

  private async paginate(
    currencies: SelectQueryBuilder<Currency>,
    query: GlobalCurrencyListDto,
  ) {
    if (query.search) {
      currencies.andWhere(
        `(
        strpos(lower(currency.code), lower(:search)) > 0
        OR strpos(lower(currency.name), lower(:search)) > 0
        OR strpos(lower(currency.symbol), lower(:search)) > 0
      )`,
        { search: query.search },
      );
    }
    const page = catalogPage(query, await currencies.getCount());
    const sort = query.sort ?? 'code';
    const field = sort.endsWith('name')
      ? 'lower(currency.name)'
      : 'currency.code';
    currencies.orderBy(field, sort.startsWith('-') ? 'DESC' : 'ASC');
    if (field !== 'currency.code')
      currencies.addOrderBy('currency.code', 'ASC');
    currencies.offset((page.page - 1) * page.pageSize).limit(page.pageSize);
    return page;
  }

  private assignmentReason(tenant: Tenant, currencyId: string) {
    if (tenant.baseCurrencyId === currencyId)
      return 'Asigna otra moneda base antes de deshabilitarla.';
    if (tenant.defaultCurrencyId === currencyId)
      return 'Asigna otra moneda predeterminada antes de deshabilitarla.';
    return null;
  }

  private async stats(
    manager: EntityManager,
    tenant: Tenant,
    {
      baseChangeReason,
      financialCheck,
    }: Awaited<ReturnType<CurrencyFinancialRestrictions['inspect']>>,
  ) {
    const ids = [tenant.baseCurrencyId, tenant.defaultCurrencyId].filter(
      (id): id is string => id !== null,
    );
    const selected = ids.length
      ? await manager.findBy(Currency, { id: In(ids) })
      : [];
    const currency = (id: string | null) => {
      const match = selected.find((item) => item.id === id);
      return match ? currencyResponse(match) : null;
    };
    return {
      enabled: await manager.countBy(TenantCurrency, {
        tenantId: tenant.id,
        enabled: true,
      }),
      baseCurrency: currency(tenant.baseCurrencyId),
      defaultCurrency: currency(tenant.defaultCurrencyId),
      baseChangeReason,
      financialCheck,
    };
  }
}
