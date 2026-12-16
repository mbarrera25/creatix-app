import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { AuditLog } from './audit-log.entity';
import { TenantMembership, TenantRole } from './tenant-membership.entity';

@Injectable()
export class AuditService {
  constructor(
    @InjectRepository(AuditLog)
    private readonly auditLogs: Repository<AuditLog>,
    @InjectRepository(TenantMembership)
    private readonly memberships: Repository<TenantMembership>,
  ) {}

  async log(
    tenantId: string | undefined,
    actorUserId: string | undefined,
    action: string,
    entityType?: string,
    entityId?: string,
    metadata?: object,
    manager?: EntityManager,
    productId?: string,
  ) {
    if (!tenantId) return;
    const auditLogs = manager?.getRepository(AuditLog) ?? this.auditLogs;
    await auditLogs.save({
      tenantId,
      actorUserId: actorUserId ?? null,
      action,
      entityType: entityType ?? null,
      entityId: entityId ?? null,
      productId: productId ?? null,
      metadata: metadata ? JSON.stringify(metadata) : null,
    });
  }

  async canRead(userId: string, tenantId: string, manager?: EntityManager) {
    const memberships =
      manager?.getRepository(TenantMembership) ?? this.memberships;
    const membership = await memberships.findOne({
      where: { userId, tenantId, isActive: true },
    });
    return (
      !!membership &&
      [TenantRole.OWNER, TenantRole.ADMIN].includes(membership.role)
    );
  }

  async requireReader(
    userId: string,
    tenantId: string,
    manager?: EntityManager,
  ) {
    if (!(await this.canRead(userId, tenantId, manager))) {
      throw new ForbiddenException('Se requiere rol OWNER o ADMIN');
    }
  }

  async list(userId: string, tenantId: string | undefined) {
    if (!tenantId) throw new ForbiddenException('Empresa activa no disponible');
    await this.requireReader(userId, tenantId);
    return this.auditLogs.find({
      where: { tenantId },
      order: { createdAt: 'DESC' },
      take: 100,
    });
  }
}
