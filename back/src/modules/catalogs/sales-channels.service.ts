import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AuditService } from '../tenants/audit.service';
import { CatalogAccessService } from './catalog-access.service';
import { SalesChannel } from './sales-channel.entity';
import { TenantCatalogRecordsService } from './tenant-catalog-records.service';

@Injectable()
export class SalesChannelsService extends TenantCatalogRecordsService {
  constructor(
    database: DataSource,
    access: CatalogAccessService,
    audit: AuditService,
  ) {
    super(database, access, audit, {
      entity: SalesChannel,
      entityType: 'SalesChannel',
      auditPrefix: 'SALES_CHANNEL',
      constraintPrefix: 'UQ_sales_channels_tenant',
      notFound: 'Canal no encontrado.',
      conflict: 'un canal',
    });
  }
}
