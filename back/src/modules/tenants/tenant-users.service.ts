import * as bcrypt from 'bcrypt';
import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Tenant, TenantStatus } from './tenant.entity';
import { User } from './user.entity';
import { TenantMembership, TenantRole } from './tenant-membership.entity';
import { CreateTenantUserDto, UpdateTenantUserDto } from './dto';
import { AuditService } from './audit.service';

@Injectable()
export class TenantUsersService {
  constructor(
    @InjectRepository(Tenant) private readonly tenants: Repository<Tenant>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(TenantMembership) private readonly memberships: Repository<TenantMembership>,
    private readonly audit?: AuditService,
  ) {}

  async list(userId: string, tenantId: string | undefined) {
    await this.requireManager(userId, tenantId);
    const members = await this.memberships.find({ where: { tenantId, isActive: true } });
    const userIds = members.map((member) => member.userId);
    if (userIds.length === 0) return [];
    const users = await this.users.find({ where: { id: In(userIds) } });
    const roleByUser = new Map(members.map((member) => [member.userId, member]));
    return users.map((user) => ({
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      isActive: user.isActive,
      role: roleByUser.get(user.id)?.role,
      membershipId: roleByUser.get(user.id)?.id,
    }));
  }

  async create(userId: string, tenantId: string | undefined, dto: CreateTenantUserDto) {
    await this.requireManager(userId, tenantId);
    const existing = await this.users.findOne({ where: { email: dto.email } });
    if (existing) {
      const membership = await this.memberships.findOne({
        where: { userId: existing.id, tenantId, isActive: true },
      });
      if (membership) throw new ConflictException('El usuario ya pertenece a la empresa');

      const assignedMembership = await this.memberships.save({
        userId: existing.id,
        tenantId,
        role: dto.role as TenantRole,
        isActive: true,
      });
      await this.audit?.log(tenantId, userId, 'TENANT_USER_ASSIGNED', 'User', existing.id);
      return this.getUserMembership(existing, dto.role as TenantRole);
    }

    const user = await this.users.save(this.users.create({
      email: dto.email,
      firstName: dto.firstName,
      lastName: dto.lastName ?? null,
      isActive: true,
      passwordHash: await bcrypt.hash(dto.password, 12),
    }));
    const membership = await this.memberships.save({
      userId: user.id,
      tenantId,
      role: dto.role as TenantRole,
      isActive: true,
    });
    await this.audit?.log(tenantId, userId, 'TENANT_USER_CREATED', 'User', user.id);
    return this.getUserMembership(user, membership.role);
  }

  async updateRole(userId: string, tenantId: string | undefined, memberUserId: string, dto: UpdateTenantUserDto) {
    await this.requireManager(userId, tenantId);
    const membership = await this.memberships.findOne({
      where: { userId: memberUserId, tenantId, isActive: true },
    });
    if (!membership) throw new NotFoundException('Usuario empresarial no encontrado');
    if (dto.role && membership.role === TenantRole.OWNER) throw new ForbiddenException('No puede cambiar el rol del propietario');
    const target = await this.users.findOne({ where: { id: memberUserId } });
    if (!target) throw new NotFoundException('Usuario no encontrado');
    if (dto.email && dto.email !== target.email) {
      const duplicate = await this.users.findOne({ where: { email: dto.email } });
      if (duplicate) throw new ConflictException('Ya existe un usuario con ese correo');
      target.email = dto.email;
    }
    if (dto.firstName !== undefined) target.firstName = dto.firstName;
    if (dto.lastName !== undefined) target.lastName = dto.lastName;
    await this.users.save(target);
    if (dto.role) {
      membership.role = dto.role as TenantRole;
    }
    await this.memberships.save(membership);
    await this.audit?.log(tenantId, userId, 'TENANT_USER_UPDATED', 'User', memberUserId, dto);
    return this.getUserMembership(target, membership.role);
  }

  async deactivate(userId: string, tenantId: string | undefined, memberUserId: string) {
    await this.requireManager(userId, tenantId);
    const membership = await this.memberships.findOne({
      where: { userId: memberUserId, tenantId, isActive: true },
    });
    if (!membership) throw new NotFoundException('Usuario empresarial no encontrado');
    if (membership.role === TenantRole.OWNER) throw new ForbiddenException('No puede desactivar al propietario');
    membership.isActive = false;
    await this.memberships.save(membership);
    await this.audit?.log(tenantId, userId, 'TENANT_USER_DEACTIVATED', 'User', memberUserId);
    return { success: true };
  }

  private async requireManager(userId: string, tenantId: string | undefined) {
    if (!tenantId) throw new ForbiddenException('Empresa activa no disponible');
    const tenant = await this.tenants.findOne({
      where: { id: tenantId, status: TenantStatus.ACTIVE, isActive: true },
    });
    if (!tenant) throw new NotFoundException('Empresa no encontrada');
    const membership = await this.memberships.findOne({
      where: { userId, tenantId, isActive: true },
    });
    if (!membership || !['OWNER', 'ADMIN'].includes(membership.role)) {
      throw new ForbiddenException('Se requiere rol OWNER o ADMIN');
    }
  }

  private getUserMembership(user: User, role: TenantRole) {
    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      isActive: user.isActive,
      role,
    };
  }
}
