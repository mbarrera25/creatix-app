import { ForbiddenException } from '@nestjs/common';
import { Repository } from 'typeorm';
import {
  TenantAuthorizationService,
  TenantPermission,
  TENANT_PERMISSION_MATRIX,
} from './tenant-authorization.service';
import { TenantMembership, TenantRole } from './tenant-membership.entity';

describe('TenantAuthorizationService', () => {
  it('allows ADMIN to manage users', async () => {
    const memberships = {
      findOne: jest.fn().mockResolvedValue({ role: TenantRole.ADMIN, isActive: true }),
    } as unknown as Repository<TenantMembership>;
    const service = new TenantAuthorizationService(memberships);

    await expect(service.requirePermission('user-1', 'tenant-1', TenantPermission.USERS_MANAGE))
      .resolves.toBeUndefined();
  });

  it('rejects MEMBER editing tenant data', async () => {
    const memberships = {
      findOne: jest.fn().mockResolvedValue({ role: TenantRole.MEMBER, isActive: true }),
    } as unknown as Repository<TenantMembership>;
    const service = new TenantAuthorizationService(memberships);

    await expect(service.requirePermission('user-1', 'tenant-1', TenantPermission.TENANT_EDIT))
      .rejects.toBeInstanceOf(ForbiddenException);
  });

  it('returns the role permission matrix', async () => {
    expect(TENANT_PERMISSION_MATRIX[TenantRole.VIEWER]).toEqual([
      TenantPermission.TENANT_VIEW,
      TenantPermission.USERS_VIEW,
      TenantPermission.OPERATIONS_VIEW,
    ]);
  });
});
