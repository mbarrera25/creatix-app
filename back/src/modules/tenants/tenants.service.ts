import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Tenant, TenantStatus } from './tenant.entity';
import { TenantMembership } from './tenant-membership.entity';
import { TenantRole } from './tenant-membership.entity';
import { CreateTenantDto, UpdateTenantDto } from './dto';
import { AuditService } from './audit.service';

@Injectable()
export class TenantsService {
  constructor(
    @InjectRepository(Tenant) private readonly tenants: Repository<Tenant>,
    @InjectRepository(TenantMembership) private readonly memberships: Repository<TenantMembership>,
    private readonly audit?: AuditService,
  ) {}

  async create(dto: CreateTenantDto) {
    const existing = await this.tenants.findOne({ where: { slug: dto.slug } });
    if (existing) throw new ConflictException('Ya existe una empresa con ese slug');

    const tenant = await this.tenants.save({
      name: dto.name,
      slug: dto.slug,
      isActive: true,
      status: TenantStatus.PENDING,
    });

    await this.memberships.save({
      userId: dto.ownerUserId,
      tenantId: tenant.id,
      role: TenantRole.OWNER,
      isActive: true,
    });

    return tenant;
  }

  async list(userId: string) {
    const memberships = await this.memberships.find({
      where: { userId, isActive: true },
    });
    const tenantIds = memberships.map((membership) => membership.tenantId);
    if (tenantIds.length === 0) return [];
    return this.tenants
      .createQueryBuilder('tenant')
      .where('tenant.id IN (:...tenantIds)', { tenantIds })
      .andWhere('tenant.status = :status', { status: TenantStatus.ACTIVE })
      .getMany();
  }

  async findOne(userId: string, id: string) {
    const membership = await this.memberships.findOne({
      where: { userId, tenantId: id, isActive: true },
    });
    if (!membership) throw new NotFoundException('Empresa no encontrada');

    const tenant = await this.tenants.findOne({
      where: { id, status: TenantStatus.ACTIVE, isActive: true },
    });
    if (!tenant) throw new NotFoundException('Empresa no encontrada');
    return { tenant, membership };
  }

  async findActive(userId: string, activeTenantId: string | undefined) {
    if (!activeTenantId) throw new NotFoundException('Empresa activa no disponible');
    return this.findOne(userId, activeTenantId);
  }

  async updateActive(userId: string, activeTenantId: string | undefined, dto: UpdateTenantDto) {
    if (!activeTenantId) throw new NotFoundException('Empresa activa no disponible');
    const current = await this.findOne(userId, activeTenantId);
    if (!['OWNER', 'ADMIN'].includes(current.membership.role)) {
      throw new ForbiddenException('Se requiere rol OWNER o ADMIN');
    }
    await this.tenants.update(activeTenantId, dto);
    await this.audit?.log(activeTenantId, userId, 'TENANT_UPDATED', 'Tenant', activeTenantId);
    return this.findOne(userId, activeTenantId);
  }
}
