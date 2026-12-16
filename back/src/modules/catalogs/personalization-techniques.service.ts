import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AuditService } from '../tenants/audit.service';
import { CatalogAccessService } from './catalog-access.service';
import { PersonalizationTechnique } from './personalization-technique.entity';
import { TenantCatalogRecordsService } from './tenant-catalog-records.service';

@Injectable()
export class PersonalizationTechniquesService extends TenantCatalogRecordsService {
  constructor(
    database: DataSource,
    access: CatalogAccessService,
    audit: AuditService,
  ) {
    super(database, access, audit, {
      entity: PersonalizationTechnique,
      entityType: 'PersonalizationTechnique',
      auditPrefix: 'PERSONALIZATION_TECHNIQUE',
      constraintPrefix: 'UQ_personalization_techniques_tenant',
      notFound: 'Técnica no encontrada.',
      conflict: 'una técnica',
    });
  }
}
