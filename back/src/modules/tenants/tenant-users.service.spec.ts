import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { TenantUsersService } from './tenant-users.service';
import { Tenant } from './tenant.entity';
import { User } from './user.entity';
import { TenantMembership, TenantRole } from './tenant-membership.entity';

describe('TenantUsersService', () => {
  it('rejects listing users for a MEMBER', async () => {
    const tenants = { findOne: jest.fn().mockResolvedValue({ id: 'tenant-1', isActive: true }) } as unknown as Repository<Tenant>;
    const users = { find: jest.fn() } as unknown as Repository<User>;
    const memberships = { findOne: jest.fn().mockResolvedValue({ role: TenantRole.MEMBER, isActive: true }) } as unknown as Repository<TenantMembership>;
    const service = new TenantUsersService(tenants, users, memberships);

    await expect(service.list('user-1', 'tenant-1')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects changing the owner role', async () => {
    const tenants = { findOne: jest.fn().mockResolvedValue({ id: 'tenant-1', isActive: true }) } as unknown as Repository<Tenant>;
    const users = {} as unknown as Repository<User>;
    const memberships = {
      findOne: jest
        .fn()
        .mockResolvedValueOnce({ role: TenantRole.OWNER, isActive: true })
        .mockResolvedValueOnce({ role: TenantRole.OWNER, isActive: true }),
      save: jest.fn(),
    } as unknown as Repository<TenantMembership>;
    const service = new TenantUsersService(tenants, users, memberships);

    await expect(service.updateRole('owner-1', 'tenant-1', 'owner-1', { role: 'MEMBER' }))
      .rejects.toBeInstanceOf(ForbiddenException);
  });

  it('returns not found for a member outside the tenant', async () => {
    const tenants = { findOne: jest.fn().mockResolvedValue({ id: 'tenant-1', isActive: true }) } as unknown as Repository<Tenant>;
    const users = {} as unknown as Repository<User>;
    const memberships = {
      findOne: jest
        .fn()
        .mockResolvedValueOnce({ role: TenantRole.ADMIN, isActive: true })
        .mockResolvedValueOnce(null),
    } as unknown as Repository<TenantMembership>;
    const service = new TenantUsersService(tenants, users, memberships);

    await expect(service.updateRole('admin-1', 'tenant-1', 'outside-user', { role: 'MEMBER' }))
      .rejects.toBeInstanceOf(NotFoundException);
  });
});
