import {
  Inject,
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { Tenant } from '../tenants/tenant.entity';

export const WAREHOUSE_LOCATION_DEACTIVATION_CHECKS = Symbol(
  'WAREHOUSE_LOCATION_DEACTIVATION_CHECKS',
);

export interface WarehouseLocationDeactivationCheck {
  inspect(
    manager: EntityManager,
    tenant: Tenant,
    locationIds: readonly string[],
  ): Promise<ReadonlyMap<string, string>>;
}

@Injectable()
export class WarehouseLocationDeactivationRestrictions {
  constructor(
    @Optional()
    @Inject(WAREHOUSE_LOCATION_DEACTIVATION_CHECKS)
    private readonly checks: readonly WarehouseLocationDeactivationCheck[] = [],
  ) {}

  async findBlocker(
    manager: EntityManager,
    tenant: Tenant,
    locationId: string,
  ): Promise<string | null> {
    try {
      for (const check of this.checks) {
        const reasons = await check.inspect(manager, tenant, [locationId]);
        const reason = reasons.get(locationId);
        if (reason) return reason;
      }
      return null;
    } catch (cause) {
      throw new ServiceUnavailableException(
        'No se pudieron verificar las existencias, reservas o tránsito de la ubicación.',
        { cause },
      );
    }
  }
}
