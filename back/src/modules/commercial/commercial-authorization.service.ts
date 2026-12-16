import { ForbiddenException, Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { TenantAuthorizationService } from '../tenants/tenant-authorization.service';
import { TenantRole } from '../tenants/tenant-membership.entity';

export enum CommercialPermission {
  ORDERS_VIEW = 'ORDERS_VIEW',
  ORDERS_MANAGE = 'ORDERS_MANAGE',
  ORDERS_REASSIGN = 'ORDERS_REASSIGN',
  ORDERS_PAYMENTS_MANAGE = 'ORDERS_PAYMENTS_MANAGE',
  ORDERS_PAYMENTS_REVERSE = 'ORDERS_PAYMENTS_REVERSE',
  ORDERS_DELIVERIES_MANAGE = 'ORDERS_DELIVERIES_MANAGE',
  ORDERS_PRODUCTION_MANAGE = 'ORDERS_PRODUCTION_MANAGE',
  ORDERS_CANCEL = 'ORDERS_CANCEL',
}

export const COMMERCIAL_PERMISSION_MATRIX: Record<
  TenantRole,
  CommercialPermission[]
> = {
  [TenantRole.OWNER]: [
    CommercialPermission.ORDERS_VIEW,
    CommercialPermission.ORDERS_MANAGE,
    CommercialPermission.ORDERS_REASSIGN,
    CommercialPermission.ORDERS_PAYMENTS_MANAGE,
    CommercialPermission.ORDERS_PAYMENTS_REVERSE,
    CommercialPermission.ORDERS_DELIVERIES_MANAGE,
    CommercialPermission.ORDERS_PRODUCTION_MANAGE,
    CommercialPermission.ORDERS_CANCEL,
  ],
  [TenantRole.ADMIN]: [
    CommercialPermission.ORDERS_VIEW,
    CommercialPermission.ORDERS_MANAGE,
    CommercialPermission.ORDERS_REASSIGN,
    CommercialPermission.ORDERS_PAYMENTS_MANAGE,
    CommercialPermission.ORDERS_PAYMENTS_REVERSE,
    CommercialPermission.ORDERS_DELIVERIES_MANAGE,
    CommercialPermission.ORDERS_PRODUCTION_MANAGE,
    CommercialPermission.ORDERS_CANCEL,
  ],
  [TenantRole.MEMBER]: [
    CommercialPermission.ORDERS_VIEW,
    CommercialPermission.ORDERS_MANAGE,
    CommercialPermission.ORDERS_PAYMENTS_MANAGE,
    CommercialPermission.ORDERS_DELIVERIES_MANAGE,
    CommercialPermission.ORDERS_PRODUCTION_MANAGE,
  ],
  [TenantRole.VIEWER]: [CommercialPermission.ORDERS_VIEW],
};

@Injectable()
export class CommercialAuthorizationService {
  constructor(private readonly authorization: TenantAuthorizationService) {}

  async getPermissions(
    userId: string,
    tenantId: string | undefined,
    manager?: EntityManager,
  ): Promise<{ role: TenantRole; permissions: CommercialPermission[] }> {
    const role = await this.authorization.getRole(userId, tenantId, manager);
    return {
      role,
      permissions: COMMERCIAL_PERMISSION_MATRIX[role],
    };
  }

  async hasPermission(
    userId: string,
    tenantId: string | undefined,
    permission: CommercialPermission,
    manager?: EntityManager,
  ): Promise<boolean> {
    const { permissions } = await this.getPermissions(
      userId,
      tenantId,
      manager,
    );
    return permissions.includes(permission);
  }

  async requirePermission(
    userId: string,
    tenantId: string | undefined,
    permission: CommercialPermission,
    manager?: EntityManager,
  ): Promise<TenantRole> {
    const { role, permissions } = await this.getPermissions(
      userId,
      tenantId,
      manager,
    );
    if (!permissions.includes(permission)) {
      throw new ForbiddenException(
        'No tienes permisos suficientes para esta operación comercial',
      );
    }
    return role;
  }
}
