import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { Tenant, TenantStatus } from './tenant.entity';
import { TenantMembership } from './tenant-membership.entity';
import { TenantsService } from './tenants.service';

describe('TenantsService', () => {
  it('does not return or find a tenant without an active membership', async () => {
    const memberships = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn().mockResolvedValue(null),
    } as unknown as Repository<TenantMembership>;
    const tenants = {
      createQueryBuilder: jest.fn(),
      findOne: jest.fn(),
    } as unknown as Repository<Tenant>;

    const service = new TenantsService(tenants, memberships);

    await expect(service.list('user-1')).resolves.toEqual([]);
    await expect(service.findOne('user-1', 'tenant-2')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('finds an active tenant for an active membership', async () => {
    const membership = { userId: 'user-1', tenantId: 'tenant-1', isActive: true };
    const tenant = { id: 'tenant-1', status: TenantStatus.ACTIVE, isActive: true };
    const memberships = {
      findOne: jest.fn().mockResolvedValue(membership),
    } as unknown as Repository<TenantMembership>;
    const tenants = {
      findOne: jest.fn().mockResolvedValue(tenant),
    } as unknown as Repository<Tenant>;

    const service = new TenantsService(tenants, memberships);

    await expect(service.findOne('user-1', 'tenant-1')).resolves.toEqual({
      tenant,
      membership,
    });
  });

  it('returns the active tenant only for an active membership', async () => {
    const membership = { userId: 'user-1', tenantId: 'tenant-1', isActive: true };
    const tenant = { id: 'tenant-1', status: TenantStatus.ACTIVE, isActive: true };
    const memberships = {
      findOne: jest.fn().mockResolvedValue(membership),
    } as unknown as Repository<TenantMembership>;
    const tenants = {
      findOne: jest.fn().mockResolvedValue(tenant),
    } as unknown as Repository<Tenant>;

    const service = new TenantsService(tenants, memberships);

    await expect(service.findActive('user-1', 'tenant-1')).resolves.toEqual({
      tenant,
      membership,
    });
  });

  it('rejects configuration updates by a MEMBER', async () => {
    const membership = { userId: 'user-1', tenantId: 'tenant-1', isActive: true, role: 'MEMBER' };
    const tenant = { id: 'tenant-1', status: TenantStatus.ACTIVE, isActive: true };
    const memberships = { findOne: jest.fn().mockResolvedValue(membership) } as unknown as Repository<TenantMembership>;
    const tenants = { findOne: jest.fn().mockResolvedValue(tenant) } as unknown as Repository<Tenant>;
    const service = new TenantsService(tenants, memberships);

    await expect(service.updateActive('user-1', 'tenant-1', { name: 'Nueva' }))
      .rejects.toBeInstanceOf(ForbiddenException);
  });
});
