import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AuditService } from '../tenants/audit.service';
import { CatalogAccessService } from './catalog-access.service';
import { CustomizationLocation } from './customization-location.entity';
import { TenantCatalogRecordsService } from './tenant-catalog-records.service';

@Injectable()
export class CustomizationLocationsService extends TenantCatalogRecordsService {
  constructor(
    database: DataSource,
    access: CatalogAccessService,
    audit: AuditService,
  ) {
    super(database, access, audit, {
      entity: CustomizationLocation,
      entityType: 'CustomizationLocation',
      auditPrefix: 'CUSTOMIZATION_LOCATION',
      constraintPrefix: 'UQ_customization_locations_tenant',
      notFound: 'Ubicación no encontrada.',
      conflict: 'una ubicación',
    });
  }
}
