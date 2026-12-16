import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { TenantMembership, TenantRole } from './tenant-membership.entity';

export enum TenantPermission {
  TENANT_VIEW = 'TENANT_VIEW',
  TENANT_EDIT = 'TENANT_EDIT',
  USERS_VIEW = 'USERS_VIEW',
  USERS_MANAGE = 'USERS_MANAGE',
  OPERATIONS_VIEW = 'OPERATIONS_VIEW',
  OPERATIONS_MANAGE = 'OPERATIONS_MANAGE',
  CATALOGS_VIEW = 'CATALOGS_VIEW',
  CATALOGS_MANAGE = 'CATALOGS_MANAGE',
}

export const TENANT_PERMISSION_MATRIX: Record<TenantRole, TenantPermission[]> = {
  [TenantRole.OWNER]: [
    TenantPermission.TENANT_VIEW,
    TenantPermission.TENANT_EDIT,
    TenantPermission.USERS_VIEW,
    TenantPermission.USERS_MANAGE,
    TenantPermission.OPERATIONS_VIEW,
    TenantPermission.OPERATIONS_MANAGE,
    TenantPermission.CATALOGS_VIEW,
    TenantPermission.CATALOGS_MANAGE,
  ],
  [TenantRole.ADMIN]: [
    TenantPermission.TENANT_VIEW,
    TenantPermission.TENANT_EDIT,
    TenantPermission.USERS_VIEW,
    TenantPermission.USERS_MANAGE,
    TenantPermission.OPERATIONS_VIEW,
    TenantPermission.OPERATIONS_MANAGE,
    TenantPermission.CATALOGS_VIEW,
    TenantPermission.CATALOGS_MANAGE,
  ],
  [TenantRole.MEMBER]: [
    TenantPermission.TENANT_VIEW,
    TenantPermission.USERS_VIEW,
    TenantPermission.OPERATIONS_VIEW,
    TenantPermission.OPERATIONS_MANAGE,
    TenantPermission.CATALOGS_VIEW,
  ],
  [TenantRole.VIEWER]: [
    TenantPermission.TENANT_VIEW,
    TenantPermission.USERS_VIEW,
    TenantPermission.OPERATIONS_VIEW,
  ],
};

@Injectable()
export class TenantAuthorizationService {
  constructor(
    @InjectRepository(TenantMembership)
    private readonly memberships: Repository<TenantMembership>,
  ) {}

  async getRole(userId: string, tenantId: string | undefined, manager?: EntityManager) {
    if (!tenantId) throw new ForbiddenException('Empresa activa no disponible');
    const memberships = manager?.getRepository(TenantMembership) ?? this.memberships;
    const membership = await memberships.findOne({
      where: { userId, tenantId, isActive: true },
    });
    if (!membership) throw new ForbiddenException('No pertenece a la empresa activa');
    return membership.role;
  }

  async getPermissions(userId: string, tenantId: string | undefined) {
    const role = await this.getRole(userId, tenantId);
    return {
      role,
      permissions: TENANT_PERMISSION_MATRIX[role],
      matrix: TENANT_PERMISSION_MATRIX,
    };
  }

  async requirePermission(
    userId: string,
    tenantId: string | undefined,
    permission: TenantPermission,
    manager?: EntityManager,
  ) {
    const role = await this.getRole(userId, tenantId, manager);
    if (!TENANT_PERMISSION_MATRIX[role].includes(permission)) {
      throw new ForbiddenException('Permisos insuficientes');
    }
  }
}
