import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AuditService } from '../tenants/audit.service';
import { CatalogAccessService } from './catalog-access.service';
import { DeliveryMethod } from './delivery-method.entity';
import { TenantCatalogRecordsService } from './tenant-catalog-records.service';

@Injectable()
export class DeliveryMethodsService extends TenantCatalogRecordsService<DeliveryMethod> {
  constructor(
    database: DataSource,
    access: CatalogAccessService,
    audit: AuditService,
  ) {
    super(database, access, audit, {
      entity: DeliveryMethod,
      additionalFields: [
        'requiresAddress',
        'requiresDate',
        'allowsAdditionalCost',
        'requiresTracking',
      ],
      entityType: 'DeliveryMethod',
      auditPrefix: 'DELIVERY_METHOD',
      constraintPrefix: 'UQ_delivery_methods_tenant',
      notFound: 'Modalidad no encontrada.',
      conflict: 'una modalidad',
    });
  }
}
