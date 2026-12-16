import { UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { JwtService } from '@nestjs/jwt';
import { Repository } from 'typeorm';
import { AuthService } from './auth.service';
import { User } from '../tenants/user.entity';
import { Tenant, TenantStatus } from '../tenants/tenant.entity';
import { TenantMembership } from '../tenants/tenant-membership.entity';
import { RefreshToken } from './refresh-token.entity';

describe('AuthService tenant isolation', () => {
  it('rejects login when the user does not belong to the requested tenant', async () => {
    const user = {
      id: 'user-1',
      email: 'admin@cielo.test',
      passwordHash: await bcrypt.hash('sample-auth-test-password', 4),
      firstName: 'Mariana',
      lastName: 'Gomez',
      isActive: true,
    } as User;
    const tenant = {
      id: 'tenant-2',
      name: 'Other Tenant',
      slug: 'other',
      isActive: true,
      status: TenantStatus.ACTIVE,
    } as Tenant;

    const users = { findOne: jest.fn().mockResolvedValue(user) } as unknown as Repository<User>;
    const tenants = { findOne: jest.fn().mockResolvedValue(tenant) } as unknown as Repository<Tenant>;
    const memberships = { findOne: jest.fn().mockResolvedValue(null) } as unknown as Repository<TenantMembership>;
    const refreshTokens = { save: jest.fn(), update: jest.fn(), findOne: jest.fn() } as unknown as Repository<RefreshToken>;
    const jwt = { signAsync: jest.fn() } as unknown as JwtService;

    const service = new AuthService(jwt, users, tenants, memberships, refreshTokens);

    await expect(service.login({
      email: 'admin@cielo.test',
      password: 'sample-auth-test-password',
      tenantId: 'tenant-2',
    })).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
