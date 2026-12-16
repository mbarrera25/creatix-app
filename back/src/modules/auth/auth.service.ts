import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'crypto';
import { Repository } from 'typeorm';
import { Tenant, TenantStatus } from '../tenants/tenant.entity';
import { User } from '../tenants/user.entity';
import { TenantMembership } from '../tenants/tenant-membership.entity';
import { RefreshToken } from './refresh-token.entity';
import { LoginDto, SwitchTenantDto, UpdateProfileDto } from './dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly jwt: JwtService,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Tenant) private readonly tenants: Repository<Tenant>,
    @InjectRepository(TenantMembership) private readonly memberships: Repository<TenantMembership>,
    @InjectRepository(RefreshToken) private readonly refreshTokens: Repository<RefreshToken>,
  ) {}

  async login(dto: LoginDto) {
    const user = await this.users.findOne({ where: { email: dto.email, isActive: true } });
    if (!user || !(await bcrypt.compare(dto.password, user.passwordHash))) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    const tenant = dto.tenantId
      ? await this.tenants.findOne({ where: { id: dto.tenantId, isActive: true, status: TenantStatus.ACTIVE } })
      : null;
    if (dto.tenantId && !tenant) throw new UnauthorizedException('Empresa no disponible');

    if (tenant) {
      const membership = await this.memberships.findOne({
        where: { userId: user.id, tenantId: tenant.id, isActive: true },
      });
      if (!membership) throw new UnauthorizedException('No pertenece a esta empresa');
      return this.issueSession(user, tenant, membership);
    }

    if (!dto.tenantId) {
      const memberships = await this.memberships.find({
        where: { userId: user.id, isActive: true },
      });
      if (memberships.length === 1) {
        const membership = memberships[0];
        const soleTenant = await this.tenants.findOne({
          where: { id: membership.tenantId, isActive: true, status: TenantStatus.ACTIVE },
        });
        if (soleTenant) return this.issueSession(user, soleTenant, membership);
      }
    }

    return this.issueSession(user, null, null);
  }

  async refresh(rawToken: string) {
    if (!rawToken) throw new UnauthorizedException('Refresh token requerido');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const stored = await this.refreshTokens.findOne({ where: { tokenHash, revoked: false } });
    if (!stored || stored.expiresAt <= new Date()) throw new UnauthorizedException('Sesión inválida');

    const user = await this.users.findOne({ where: { id: stored.userId, isActive: true } });
    if (!user) throw new UnauthorizedException('Usuario no disponible');
    await this.refreshTokens.update(stored.id, { revoked: true });

    const tenant = stored.tenantId
      ? await this.tenants.findOne({ where: { id: stored.tenantId, isActive: true, status: TenantStatus.ACTIVE } })
      : null;
    if (stored.tenantId && !tenant) throw new UnauthorizedException('Empresa no disponible');

    if (tenant) {
      const membership = await this.memberships.findOne({
        where: { userId: user.id, tenantId: tenant.id, isActive: true },
      });
      if (!membership) throw new UnauthorizedException('No pertenece a esta empresa');
      await this.refreshTokens.update(stored.id, { revoked: true });
      return this.issueSession(user, tenant, membership);
    }
    return this.issueSession(user, null, null);
  }

  async logout(rawToken: string) {
    if (!rawToken) return { success: true };
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    await this.refreshTokens.update({ tokenHash }, { revoked: true });
    return { success: true };
  }

  async me(userId: string) {
    const user = await this.users.findOne({ where: { id: userId, isActive: true } });
    if (!user) throw new UnauthorizedException('Usuario no disponible');
    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      platformRole: user.platformRole,
    };
  }

  async updateProfile(userId: string, dto: UpdateProfileDto) {
    const user = await this.users.findOne({ where: { id: userId, isActive: true } });
    if (!user) throw new UnauthorizedException('Usuario no disponible');
    if (dto.firstName !== undefined) user.firstName = dto.firstName;
    if (dto.lastName !== undefined) user.lastName = dto.lastName;
    if (dto.password) user.passwordHash = await bcrypt.hash(dto.password, 12);
    await this.users.save(user);
    return this.me(user.id);
  }

  async switchTenant(userId: string, dto: SwitchTenantDto) {
    const user = await this.users.findOne({ where: { id: userId, isActive: true } });
    if (!user) throw new UnauthorizedException('Usuario no disponible');
    const tenant = await this.tenants.findOne({
      where: { id: dto.tenantId, isActive: true, status: TenantStatus.ACTIVE },
    });
    if (!tenant) throw new UnauthorizedException('Empresa no disponible');
    const membership = await this.memberships.findOne({
      where: { userId: user.id, tenantId: tenant.id, isActive: true },
    });
    if (!membership) throw new UnauthorizedException('No pertenece a esta empresa');
    return this.issueSession(user, tenant, membership);
  }

  private async issueSession(user: User, tenant: Tenant | null, membership: TenantMembership | null) {
    const accessToken = await this.jwt.signAsync({
      sub: user.id,
      email: user.email,
      tenantId: tenant?.id,
      tenantRole: membership?.role,
      platformRole: user.platformRole,
    });
    const rawRefresh = randomBytes(48).toString('hex');
    const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 30);
    await this.refreshTokens.save({
      userId: user.id,
      tenantId: tenant?.id ?? null,
      tokenHash: createHash('sha256').update(rawRefresh).digest('hex'),
      expiresAt,
    });
    return {
      accessToken,
      refreshToken: rawRefresh,
      user: { id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName },
      tenant: tenant ? { id: tenant.id, name: tenant.name, slug: tenant.slug } : null,
    };
  }
}
