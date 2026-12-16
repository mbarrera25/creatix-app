import { ConflictException, Injectable } from '@nestjs/common';
import { DataSource, QueryFailedError } from 'typeorm';
import { AuditService } from '../tenants/audit.service';
import {
  CancellationReturnReasonListDto,
  UpdateCancellationReturnReasonDto,
} from './cancellation-return-reason.dto';
import {
  CancellationReturnReason,
  CancellationReturnReasonType,
} from './cancellation-return-reason.entity';
import { CatalogAccessService } from './catalog-access.service';
import { TenantCatalogRecordsService } from './tenant-catalog-records.service';

@Injectable()
export class CancellationReturnReasonsService extends TenantCatalogRecordsService<
  CancellationReturnReason,
  CancellationReturnReasonListDto
> {
  constructor(
    database: DataSource,
    access: CatalogAccessService,
    audit: AuditService,
  ) {
    super(database, access, audit, {
      entity: CancellationReturnReason,
      additionalFields: ['type', 'requiresObservations'],
      entityType: 'CancellationReturnReason',
      auditPrefix: 'CANCELLATION_RETURN_REASON',
      constraintPrefix: 'UQ_cancellation_return_reasons_tenant_type',
      notFound: 'Motivo no encontrado.',
      conflict: 'un motivo de este tipo',
      filter: (records, { type }) => {
        if (!type) return false;
        records.andWhere('record.type = :type', { type });
        return true;
      },
    });
  }

  protected override validateUpdate(
    previous: CancellationReturnReason,
    record: CancellationReturnReason,
  ) {
    if (previous.isTypeLocked && previous.type !== record.type) {
      throw this.typeLocked(previous.type);
    }
  }

  override async update(
    userId: string,
    tenantId: string | undefined,
    id: string,
    dto: UpdateCancellationReturnReasonDto,
  ) {
    try {
      return await super.update(userId, tenantId, id, dto);
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { constraint?: string }).constraint ===
          'FK_cancellation_return_reason_uses_reason'
      ) {
        const current = await this.find(userId, tenantId, id);
        throw this.typeLocked(current.type);
      }
      throw error;
    }
  }

  private typeLocked(currentType: CancellationReturnReasonType) {
    return new ConflictException({
      code: 'REASON_TYPE_LOCKED',
      message:
        'El tipo está bloqueado porque el motivo tiene referencias históricas.',
      currentType,
    });
  }
}
