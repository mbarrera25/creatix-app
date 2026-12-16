import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Branch } from './branch.entity';
import { TenantMembership, TenantRole } from './tenant-membership.entity';
import { CreateBranchDto, UpdateBranchDto } from './dto';
import { AuditService } from './audit.service';

@Injectable()
export class BranchesService {
  constructor(
    @InjectRepository(Branch) private readonly branches: Repository<Branch>,
    @InjectRepository(TenantMembership) private readonly memberships: Repository<TenantMembership>,
    private readonly audit?: AuditService,
  ) {}

  async list(userId: string, tenantId: string | undefined) {
    await this.requireAccess(userId, tenantId);
    return this.branches.find({ where: { tenantId, isActive: true }, order: { name: 'ASC' } });
  }

  async create(userId: string, tenantId: string | undefined, dto: CreateBranchDto) {
    await this.requireManager(userId, tenantId);
    const existing = await this.branches.findOne({ where: { tenantId, name: dto.name, isActive: true } });
    if (existing) throw new ConflictException('Ya existe una sucursal con ese nombre');
    const branch = await this.branches.save({ tenantId, name: dto.name, address: dto.address ?? null, phone: dto.phone ?? null });
    await this.audit?.log(tenantId, userId, 'BRANCH_CREATED', 'Branch', branch.id);
    return branch;
  }

  async update(userId: string, tenantId: string | undefined, id: string, dto: UpdateBranchDto) {
    await this.requireManager(userId, tenantId);
    const branch = await this.branches.findOne({ where: { id, tenantId, isActive: true } });
    if (!branch) throw new NotFoundException('Sucursal no encontrada');
    await this.branches.update(id, dto);
    const updated = await this.branches.findOneByOrFail({ id, tenantId });
    await this.audit?.log(tenantId, userId, 'BRANCH_UPDATED', 'Branch', id);
    return updated;
  }

  async deactivate(userId: string, tenantId: string | undefined, id: string) {
    await this.requireManager(userId, tenantId);
    const branch = await this.branches.findOne({ where: { id, tenantId, isActive: true } });
    if (!branch) throw new NotFoundException('Sucursal no encontrada');
    branch.isActive = false;
    await this.branches.save(branch);
    await this.audit?.log(tenantId, userId, 'BRANCH_DEACTIVATED', 'Branch', id);
    return { success: true };
  }

  private async requireAccess(userId: string, tenantId: string | undefined) {
    if (!tenantId) throw new ForbiddenException('Empresa activa no disponible');
    const membership = await this.memberships.findOne({ where: { userId, tenantId, isActive: true } });
    if (!membership) throw new ForbiddenException('No pertenece a la empresa activa');
  }

  private async requireManager(userId: string, tenantId: string | undefined) {
    if (!tenantId) throw new ForbiddenException('Empresa activa no disponible');
    const membership = await this.memberships.findOne({ where: { userId, tenantId, isActive: true } });
    if (!membership || ![TenantRole.OWNER, TenantRole.ADMIN].includes(membership.role)) {
      throw new ForbiddenException('Se requiere rol OWNER o ADMIN');
    }
  }
}
