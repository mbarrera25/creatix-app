import { ForbiddenException, Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { TenantAuthorizationService, TenantPermission } from '../tenants/tenant-authorization.service';
import { Tenant, TenantStatus } from '../tenants/tenant.entity';

export interface CatalogProvisioningContext {
  manager: EntityManager;
  applicationId: string;
}

@Injectable()
export class CatalogAccessService {
  constructor(private readonly authorization: TenantAuthorizationService) {}

  async requireTenant(
    manager: EntityManager,
    userId: string,
    tenantId: string | undefined,
    permission: TenantPermission.CATALOGS_VIEW | TenantPermission.CATALOGS_MANAGE,
    lock = false,
  ): Promise<Tenant> {
    if (!tenantId) throw new ForbiddenException('Empresa activa no disponible.');
    await this.authorization.requirePermission(userId, tenantId, permission, manager);
    const tenant = await manager.findOne(Tenant, {
      where: { id: tenantId, status: TenantStatus.ACTIVE },
      ...(lock ? { lock: { mode: 'for_no_key_update' } } as const : {}),
    });
    if (!tenant) throw new ForbiddenException('Empresa activa no disponible.');
    return tenant;
  }
}
