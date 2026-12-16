import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { Tenant } from '../tenants/tenant.entity';

export const CURRENCY_FINANCIAL_CHECKS = Symbol('CURRENCY_FINANCIAL_CHECKS');

export interface CurrencyFinancialCheck {
  inspect(
    manager: EntityManager,
    tenant: Tenant,
    currencyIds: readonly string[],
  ): Promise<{
    baseChangeReason: string | null;
    disableReasons: ReadonlyMap<string, string>;
  }>;
}

@Injectable()
export class CurrencyFinancialRestrictions {
  constructor(
    @Inject(CURRENCY_FINANCIAL_CHECKS)
    private readonly checks: readonly CurrencyFinancialCheck[],
  ) {}

  async inspect(
    manager: EntityManager,
    tenant: Tenant,
    currencyIds: readonly string[] = [],
  ) {
    let baseChangeReason: string | null = null;
    const disableReasons = new Map<string, string>();
    try {
      for (const check of this.checks) {
        const result = await check.inspect(manager, tenant, currencyIds);
        baseChangeReason ??= result.baseChangeReason;
        for (const [id, reason] of result.disableReasons) {
          if (!disableReasons.has(id)) disableReasons.set(id, reason);
        }
      }
    } catch (cause) {
      throw new ServiceUnavailableException(
        'No se pudieron verificar las restricciones financieras.',
        { cause },
      );
    }

    const financialCheck = this.checks.length ? 'checked' : 'not_applicable';
    return { financialCheck, baseChangeReason, disableReasons } as const;
  }
}
