import { ConflictException, NotFoundException } from '@nestjs/common';
import {
  DataSource,
  DeepPartial,
  EntityManager,
  EntityTarget,
  FindOptionsWhere,
  QueryFailedError,
  SelectQueryBuilder,
} from 'typeorm';
import { AuditService } from '../tenants/audit.service';
import { TenantPermission } from '../tenants/tenant-authorization.service';
import { CatalogAccessService, CatalogProvisioningContext } from './catalog-access.service';
import { catalogPage, CatalogStatusPageDto } from './catalog-page.dto';
import { CatalogRecordDto } from './catalog-record.dto';

const editableFields = ['name', 'code', 'description'] as const;

export interface CatalogRecord {
  id: string;
  tenantId: string;
  name: string;
  code: string;
  description: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

type CatalogMutation<Record extends CatalogRecord> = CatalogRecordDto &
  Partial<Omit<Record, keyof CatalogRecord>>;

type CatalogQuery = CatalogStatusPageDto & { sort?: 'name' | '-name' };

interface CatalogDefinition<
  Record extends CatalogRecord,
  Query extends CatalogQuery,
> {
  entity: EntityTarget<Record>;
  additionalFields?: readonly (keyof Omit<Record, keyof CatalogRecord> &
    string)[];
  entityType: string;
  auditPrefix: string;
  constraintPrefix: string;
  notFound: string;
  conflict: string;
  filter?: (records: SelectQueryBuilder<Record>, query: Query) => boolean;
}

export class TenantCatalogRecordsService<
  Record extends CatalogRecord = CatalogRecord,
  Query extends CatalogQuery = CatalogQuery,
> {
  constructor(
    private readonly database: DataSource,
    private readonly access: CatalogAccessService,
    private readonly audit: AuditService,
    private readonly catalog: CatalogDefinition<Record, Query>,
  ) {}

  list(userId: string, tenantId: string | undefined, query: Query) {
    return this.database.transaction('REPEATABLE READ', async (manager) => {
      const tenant = await this.access.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.CATALOGS_VIEW,
      );
      const records = manager
        .createQueryBuilder<Record>(this.catalog.entity, 'record')
        .where('record."tenantId" = :tenantId', { tenantId: tenant.id });
      const { total, active } = (await records
        .clone()
        .select('count(*)::int', 'total')
        .addSelect('count(*) FILTER (WHERE record."isActive")::int', 'active')
        .getRawOne<{ total: number; active: number }>())!;

      if (query.search) {
        records.andWhere(
          `(
          strpos(lower(record.name), lower(:search)) > 0 OR strpos(lower(record.code), lower(:search)) > 0
        )`,
          { search: query.search },
        );
      }
      if (query.status)
        records.andWhere('record."isActive" = :isActive', {
          isActive: query.status === 'active',
        });

      const extraFilter = this.catalog.filter?.(records, query);
      const pagination = catalogPage(
        query,
        query.search || query.status || extraFilter
          ? await records.getCount()
          : total,
      );
      const items = await records
        .orderBy('lower(record.name)', query.sort === '-name' ? 'DESC' : 'ASC')
        .addOrderBy('record.id', 'ASC')
        .offset((pagination.page - 1) * pagination.pageSize)
        .limit(pagination.pageSize)
        .getMany();
      return {
        items,
        ...pagination,
        stats: { total, active, inactive: total - active },
      };
    });
  }

  async find(userId: string, tenantId: string | undefined, id: string) {
    const manager = this.database.manager;
    const tenant = await this.access.requireTenant(
      manager,
      userId,
      tenantId,
      TenantPermission.CATALOGS_VIEW,
    );
    const record = await manager.findOneBy<Record>(this.catalog.entity, {
      tenantId: tenant.id,
      id,
    } as FindOptionsWhere<Record>);
    if (!record) throw new NotFoundException(this.catalog.notFound);
    return record;
  }

  create(
    userId: string,
    tenantId: string | undefined,
    dto: CatalogMutation<Record>,
    provisioning?: CatalogProvisioningContext,
  ) {
    return this.save(userId, tenantId, dto, undefined, provisioning);
  }

  update(
    userId: string,
    tenantId: string | undefined,
    id: string,
    dto: Partial<CatalogMutation<Record>>,
  ) {
    return this.save(userId, tenantId, dto, id);
  }

  protected validateUpdate?(previous: Record, record: Record): void;

  private async save(
    userId: string,
    tenantId: string | undefined,
    dto: Partial<CatalogMutation<Record>>,
    id?: string,
    provisioning?: CatalogProvisioningContext,
  ) {
    try {
      const persist = async (manager: EntityManager) => {
        const tenant = await this.access.requireTenant(
          manager,
          userId,
          tenantId,
          TenantPermission.CATALOGS_MANAGE,
          true,
        );
        const records = manager.getRepository<Record>(this.catalog.entity);
        const previous = id
          ? await records.findOneBy({
              tenantId: tenant.id,
              id,
            } as FindOptionsWhere<Record>)
          : null;
        if (id && !previous) throw new NotFoundException(this.catalog.notFound);

        const record = records.merge(
          records.create({
            description: null,
            isActive: true,
            ...previous,
            tenantId: tenant.id,
          } as DeepPartial<Record>),
          dto as DeepPartial<Record>,
        );
        if (previous) this.validateUpdate?.(previous, record);
        const additionalFields = this.catalog.additionalFields ?? [];
        const changes = [...editableFields, ...additionalFields].filter(
          (field) => previous && previous[field] !== record[field],
        );
        const stateChanged =
          !!previous && previous.isActive !== record.isActive;
        if (previous && !changes.length && !stateChanged) return previous;

        const saved = await records.save(record);
        const log = (action: string, metadata: object) =>
          this.audit.log(
            tenant.id,
            userId,
            `${this.catalog.auditPrefix}_${action}`,
            this.catalog.entityType,
            saved.id,
            provisioning ? { ...metadata, templateApplicationId: provisioning.applicationId } : metadata,
            manager,
          );
        if (previous) {
          if (changes.length) {
            const before = Object.fromEntries<unknown>(
              changes.map((field) => [field, previous[field]] as const),
            );
            const after = Object.fromEntries<unknown>(
              changes.map((field) => [field, saved[field]] as const),
            );
            await log('UPDATED', { before, after });
          }
          if (stateChanged)
            await log(saved.isActive ? 'ACTIVATED' : 'DEACTIVATED', {
              before: previous.isActive,
              after: saved.isActive,
            });
        } else {
          const { name, code, description, isActive } = saved;
          const additional = Object.fromEntries<unknown>(
            additionalFields.map((field) => [field, saved[field]] as const),
          );
          await log('CREATED', {
            name,
            code,
            description,
            isActive,
            ...additional,
          });
        }
        return saved;
      };
      return await (provisioning ? persist(provisioning.manager) : this.database.transaction(persist));
    } catch (error) {
      if (error instanceof QueryFailedError) {
        const { constraint } = error.driverError as { constraint?: string };
        if (constraint === `${this.catalog.constraintPrefix}_name`) {
          throw new ConflictException(
            `Ya existe ${this.catalog.conflict} con ese nombre en esta empresa.`,
          );
        }
        if (constraint === `${this.catalog.constraintPrefix}_code`) {
          throw new ConflictException(
            `Ya existe ${this.catalog.conflict} con ese código en esta empresa.`,
          );
        }
      }
      throw error;
    }
  }
}
