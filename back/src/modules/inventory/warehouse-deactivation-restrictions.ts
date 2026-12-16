import {
  Inject,
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { Tenant } from '../tenants/tenant.entity';

export const WAREHOUSE_DEACTIVATION_CHECKS = Symbol(
  'WAREHOUSE_DEACTIVATION_CHECKS',
);

export interface WarehouseDeactivationCheck {
  inspect(
    manager: EntityManager,
    tenant: Tenant,
    warehouseIds: readonly string[],
  ): Promise<ReadonlyMap<string, string>>;
}

@Injectable()
export class WarehouseDeactivationRestrictions {
  constructor(
    @Optional()
    @Inject(WAREHOUSE_DEACTIVATION_CHECKS)
    private readonly checks: readonly WarehouseDeactivationCheck[] = [],
  ) {}

  async findBlocker(
    manager: EntityManager,
    tenant: Tenant,
    warehouseId: string,
  ): Promise<string | null> {
    try {
      for (const check of this.checks) {
        const reasons = await check.inspect(manager, tenant, [warehouseId]);
        const reason = reasons.get(warehouseId);
        if (reason) return reason;
      }
      return null;
    } catch (cause) {
      throw new ServiceUnavailableException(
        'No se pudieron verificar las existencias, reservas o transferencias del almacén.',
        { cause },
      );
    }
  }
}
