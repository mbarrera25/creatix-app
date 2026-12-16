import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { AuditService } from '../../tenants/audit.service';
import { TenantPermission } from '../../tenants/tenant-authorization.service';
import { User } from '../../tenants/user.entity';
import { CatalogAccessService } from '../catalog-access.service';
import { catalogPage } from '../catalog-page.dto';
import {
  ApplicationResultItem,
  ApplicationStatus,
  CatalogTemplate,
  CatalogTemplateItem,
  PlanItem,
  TenantTemplateApplication,
  TenantTemplateItemMapping,
} from './catalog-template.entity';
import {
  TemplateHistoryDto,
  TemplateSelectionDto,
} from './catalog-templates.dto';
import { TemplateCatalogs } from './template-catalogs';

const view = TenantPermission.CATALOGS_VIEW;
const manage = TenantPermission.CATALOGS_MANAGE;

@Injectable()
export class CatalogTemplatesService {
  private readonly logger = new Logger(CatalogTemplatesService.name);
  constructor(
    private readonly db: DataSource,
    private readonly access: CatalogAccessService,
    private readonly catalogs: TemplateCatalogs,
    private readonly audit: AuditService,
  ) {}

  list(userId: string, tenantId: string | undefined) {
    return this.db.transaction('REPEATABLE READ', async (manager) => {
      const tenant = await this.access.requireTenant(
        manager,
        userId,
        tenantId,
        view,
      );
      const templates = await manager
        .createQueryBuilder(CatalogTemplate, 'template')
        .distinctOn(['template.id'])
        .orderBy('template.id')
        .addOrderBy('template.version', 'DESC')
        .getMany();
      const items: Awaited<ReturnType<CatalogTemplatesService['summary']>>[] =
        [];
      for (const template of templates.filter(({ active }) => active)) {
        const definition = await this.items(manager, template);
        items.push(
          await this.summary(manager, tenant.id, template, definition),
        );
      }
      const applications = await manager.countBy(TenantTemplateApplication, {
        tenantId: tenant.id,
      });
      return {
        items,
        stats: {
          available: items.length,
          applied: items.filter(({ provisionedItems }) => provisionedItems > 0)
            .length,
          applications,
        },
      };
    });
  }

  detail(userId: string, tenantId: string | undefined, id: string) {
    return this.db.transaction('REPEATABLE READ', async (manager) => {
      const tenant = await this.access.requireTenant(
        manager,
        userId,
        tenantId,
        view,
      );
      const template = await this.template(manager, id);
      const items = await this.items(manager, template);
      return {
        ...(await this.summary(manager, tenant.id, template, items)),
        items,
        references: template.references,
      };
    });
  }

  preview(
    userId: string,
    tenantId: string | undefined,
    id: string,
    dto: TemplateSelectionDto,
  ) {
    return this.db.transaction('REPEATABLE READ', async (manager) => {
      const tenant = await this.access.requireTenant(
        manager,
        userId,
        tenantId,
        view,
      );
      const { template, definition, selection } = await this.selection(
        manager,
        id,
        dto,
      );
      const { items } = await this.plan(
        manager,
        tenant.id,
        definition,
        selection,
      );
      return {
        templateId: template.id,
        templateName: template.name,
        version: template.version,
        catalogs: dto.catalogs,
        totalItems: items.length,
        newItems: items.filter(({ status }) => status === 'NEW').length,
        existingItems: items.filter(({ status }) => status === 'EXISTING')
          .length,
        provisionedItems: items.filter(({ status }) => status === 'PROVISIONED')
          .length,
        conflictingItems: items.filter(({ status }) => status === 'CONFLICT')
          .length,
        pendingDependencies: items.filter(
          ({ status }) => status === 'DEPENDENCY',
        ),
        items,
      };
    });
  }

  apply(
    userId: string,
    tenantId: string | undefined,
    id: string,
    dto: TemplateSelectionDto,
  ) {
    const startedAt = new Date();
    return this.db.transaction(async (manager) => {
      // Catalog CRUD uses the same tenant row lock. Recompute the plan after taking it.
      const tenant = await this.access.requireTenant(
        manager,
        userId,
        tenantId,
        manage,
        true,
      );
      const { template, definition, selection } = await this.selection(
        manager,
        id,
        dto,
      );
      const user = await manager.findOneByOrFail(User, { id: userId });
      const applications = manager.getRepository(TenantTemplateApplication);
      const application = await applications.save({
        tenantId: tenant.id,
        templateId: template.id,
        templateVersion: template.version,
        templateName: template.name,
        selectedCatalogs: dto.catalogs,
        requestedBy: userId,
        requestedByName: displayName(user),
        startedAt,
        completedAt: startedAt,
        status: ApplicationStatus.Failed,
        totalItems: selection.length,
        createdItems: 0,
        skippedItems: 0,
        conflictingItems: 0,
        resultDetail: { items: [] },
      });

      let planned: PlanItem[] = [];
      try {
        // A savepoint rolls back catalog writes, associations and audit events together.
        return await manager.transaction(async (transaction) => {
          const plan = await this.plan(
            transaction,
            tenant.id,
            definition,
            selection,
          );
          planned = plan.items;
          const error = planned.some(({ status }) => status === 'DEPENDENCY')
            ? 'Resuelve las dependencias pendientes y vuelve a previsualizar la selección.'
            : undefined;
          const results = error
            ? this.failedItems(planned)
            : await this.provision(
                transaction,
                tenant.id,
                userId,
                application.id,
                selection,
                plan,
              );
          const completed = await this.saveOutcome(
            transaction,
            application,
            results,
            error,
          );
          await this.auditOutcome(transaction, userId, completed);
          return completed;
        });
      } catch (cause) {
        this.logger.error(
          `Falló la aplicación de plantilla ${application.id}`,
          cause instanceof Error ? cause.stack : undefined,
        );
        const failed = await this.saveOutcome(
          manager,
          application,
          this.failedItems(planned),
          'Ocurrió un error durante el aprovisionamiento. Los cambios de la ejecución se revirtieron.',
        );
        try {
          await manager.transaction((transaction) =>
            this.auditOutcome(transaction, userId, failed),
          );
        } catch (auditError) {
          this.logger.error(
            `No se pudo auditar el fallo de la aplicación ${application.id}`,
            auditError instanceof Error ? auditError.stack : undefined,
          );
        }
        return failed;
      }
    });
  }

  private async provision(
    manager: EntityManager,
    tenantId: string,
    userId: string,
    applicationId: string,
    selection: CatalogTemplateItem[],
    plan: { items: PlanItem[]; dependencyTargets: Map<string, string> },
  ) {
    const targets = new Map(
      plan.items.flatMap(({ stableItemKey, targetRecordId }) =>
        targetRecordId ? [[stableItemKey, targetRecordId]] : [],
      ),
    );
    const result: ApplicationResultItem[] = [];
    for (const [index, item] of plan.items.entries()) {
      if (item.status === 'NEW') {
        const definition = selection[index];
        const dependencyId = definition.dependencyKey
          ? (targets.get(definition.dependencyKey) ??
            plan.dependencyTargets.get(item.stableItemKey))
          : undefined;
        const saved = await this.catalogs.create(
          { manager, applicationId },
          tenantId,
          userId,
          definition,
          dependencyId,
        );
        if (!saved)
          throw new Error('El catálogo no devolvió un registro creado.');
        targets.set(item.stableItemKey, saved.id);
        result.push({
          ...item,
          status: 'CREATED',
          targetRecordId: saved.id,
          targetName: saved.name,
          isActive: saved.isActive,
        });
      } else {
        result.push({ ...item, status: item.status });
      }
      if (item.status === 'NEW' || item.status === 'EXISTING') {
        await manager.insert(TenantTemplateItemMapping, {
          tenantId,
          applicationId,
          stableItemKey: item.stableItemKey,
          catalogType: item.catalogType,
          targetRecordId: targets.get(item.stableItemKey)!,
        });
      }
    }
    return result;
  }

  private saveOutcome(
    manager: EntityManager,
    application: TenantTemplateApplication,
    items: ApplicationResultItem[],
    error?: string,
  ) {
    const createdItems = items.filter(
      ({ status }) => status === 'CREATED',
    ).length;
    const skippedItems = items.filter(
      ({ status }) => status === 'PROVISIONED' || status === 'EXISTING',
    ).length;
    const conflictingItems = items.filter(
      ({ status }) => status === 'CONFLICT',
    ).length;
    const status = error
      ? ApplicationStatus.Failed
      : conflictingItems
        ? ApplicationStatus.Conflicts
        : createdItems
          ? ApplicationStatus.Applied
          : ApplicationStatus.Unchanged;
    return manager.save(TenantTemplateApplication, {
      ...application,
      completedAt: new Date(),
      status,
      createdItems,
      skippedItems,
      conflictingItems,
      resultDetail: { items, ...(error && { error }) },
    });
  }

  private auditOutcome(
    manager: EntityManager,
    userId: string,
    application: TenantTemplateApplication,
  ) {
    const {
      tenantId,
      id,
      templateId,
      templateVersion,
      selectedCatalogs,
      status,
      createdItems,
      skippedItems,
      conflictingItems,
    } = application;
    return this.audit.log(
      tenantId,
      userId,
      'CATALOG_TEMPLATE_APPLICATION',
      'TenantTemplateApplication',
      id,
      {
        templateId,
        templateVersion,
        catalogs: selectedCatalogs,
        status,
        createdItems,
        skippedItems,
        conflictingItems,
      },
      manager,
    );
  }

  history(
    userId: string,
    tenantId: string | undefined,
    dto: TemplateHistoryDto,
  ) {
    const dateValue = (value: string | undefined, end: boolean) =>
      value && /^\d{4}-\d{2}-\d{2}$/.test(value)
        ? `${value}T${end ? '23:59:59.999999' : '00:00:00'}-04:00`
        : value;
    const from = dateValue(dto.from, false);
    const to = dateValue(dto.to, true);
    if (from && to && Date.parse(from) > Date.parse(to))
      throw new BadRequestException('El rango de fechas no es válido.');
    return this.db.transaction('REPEATABLE READ', async (manager) => {
      const tenant = await this.access.requireTenant(
        manager,
        userId,
        tenantId,
        view,
      );
      const query = manager
        .createQueryBuilder(TenantTemplateApplication, 'application')
        .where('application."tenantId" = :tenantId', { tenantId: tenant.id });
      if (dto.search)
        query.andWhere(
          `(strpos(lower(application."templateName"), lower(:search)) > 0
        OR strpos(lower(application."requestedByName"), lower(:search)) > 0)`,
          { search: dto.search },
        );
      if (dto.status)
        query.andWhere('application.status = :status', { status: dto.status });
      if (from) query.andWhere('application."startedAt" >= :from', { from });
      if (to) query.andWhere('application."startedAt" <= :to', { to });
      const pagination = catalogPage(dto, await query.getCount());
      const rows = await query
        .select([
          'application.id',
          'application.templateName',
          'application.templateVersion',
          'application.selectedCatalogs',
          'application.requestedByName',
          'application.startedAt',
          'application.completedAt',
          'application.status',
          'application.createdItems',
          'application.skippedItems',
          'application.conflictingItems',
        ])
        .orderBy('application."startedAt"', 'DESC')
        .addOrderBy('application.id', 'DESC')
        .offset((pagination.page - 1) * pagination.pageSize)
        .limit(pagination.pageSize)
        .getMany();
      return { ...pagination, items: rows };
    });
  }

  async application(userId: string, tenantId: string | undefined, id: string) {
    const manager = this.db.manager;
    const tenant = await this.access.requireTenant(
      manager,
      userId,
      tenantId,
      view,
    );
    const application = await manager.findOneBy(TenantTemplateApplication, {
      id,
      tenantId: tenant.id,
    });
    if (!application) throw new NotFoundException('Aplicación no encontrada.');
    return application;
  }

  private async template(manager: EntityManager, id: string) {
    const template = await manager.findOne(CatalogTemplate, {
      where: { id },
      order: { version: 'DESC' },
    });
    if (!template?.active)
      throw new NotFoundException('Plantilla no encontrada.');
    return template;
  }

  private items(manager: EntityManager, template: CatalogTemplate) {
    return manager.find(CatalogTemplateItem, {
      where: { templateId: template.id, templateVersion: template.version },
      order: { processingOrder: 'ASC', stableItemKey: 'ASC' },
    });
  }

  private async selection(
    manager: EntityManager,
    id: string,
    dto: TemplateSelectionDto,
  ) {
    const template = await this.template(manager, id);
    if (dto.version !== template.version)
      throw new ConflictException(
        'La plantilla cambió. Abre su contenido y previsualiza la versión vigente.',
      );
    const definition = await this.items(manager, template);
    const available = new Set(definition.map(({ catalogType }) => catalogType));
    if (dto.catalogs.some((catalog) => !available.has(catalog))) {
      throw new BadRequestException(
        'Selecciona únicamente catálogos disponibles en la plantilla.',
      );
    }
    const selection = definition.filter(({ catalogType }) =>
      dto.catalogs.includes(catalogType),
    );
    return { template, definition, selection };
  }

  private async summary(
    manager: EntityManager,
    tenantId: string,
    template: CatalogTemplate,
    items: CatalogTemplateItem[],
  ) {
    const catalogTypes = [
      ...new Set(items.map(({ catalogType }) => catalogType)),
    ];
    const mappings = await manager.findBy(TenantTemplateItemMapping, {
      tenantId,
    });
    const covered = new Set<string>();
    for (const type of catalogTypes) {
      const keys = new Set(
        items
          .filter(({ catalogType }) => catalogType === type)
          .map(({ stableItemKey }) => stableItemKey),
      );
      const matches = mappings.filter(
        (mapping) =>
          mapping.catalogType === type && keys.has(mapping.stableItemKey),
      );
      if (!matches.length) continue;
      const records = await this.catalogs
        .visible(manager, tenantId, type)
        .andWhere('record.id IN (:...ids)', {
          ids: matches.map(({ targetRecordId }) => targetRecordId),
        })
        .getMany();
      const live = new Set(records.map(({ id }) => id));
      for (const { targetRecordId, stableItemKey } of matches)
        if (live.has(targetRecordId)) covered.add(stableItemKey);
    }

    const { id, version, code, name, description } = template;
    const provisionedItems = covered.size;
    let state = provisionedItems ? 'PARTIAL' : 'NOT_APPLIED';
    if (items.length && provisionedItems === items.length) state = 'COMPLETE';
    else if (version > 1 && provisionedItems) {
      const last = await manager
        .createQueryBuilder(TenantTemplateApplication, 'application')
        .select('max(application."templateVersion")', 'version')
        .where(
          'application."tenantId" = :tenantId AND application."templateId" = :id',
          { tenantId, id },
        )
        .andWhere('application.status <> :failed', {
          failed: ApplicationStatus.Failed,
        })
        .getRawOne<{ version: number | null }>();
      if (last?.version && last.version < version) {
        const oldKeys = new Set(
          (
            await this.items(manager, { ...template, version: last.version })
          ).map(({ stableItemKey }) => stableItemKey),
        );
        const priorCoverage = [...covered].some((key) => oldKeys.has(key));
        const missingNewItem = items.some(
          ({ stableItemKey }) =>
            !oldKeys.has(stableItemKey) && !covered.has(stableItemKey),
        );
        if (priorCoverage && missingNewItem) state = 'UPDATE_AVAILABLE';
      }
    }
    return {
      id,
      version,
      code,
      name,
      description,
      state,
      catalogTypes,
      totalItems: items.length,
      provisionedItems,
    };
  }

  private async plan(
    manager: EntityManager,
    tenantId: string,
    definition: CatalogTemplateItem[],
    selection: CatalogTemplateItem[],
  ) {
    const mappings = await manager.findBy(TenantTemplateItemMapping, {
      tenantId,
    });
    const selected = new Set(
      selection.map(({ stableItemKey }) => stableItemKey),
    );
    const byKey = new Map(definition.map((item) => [item.stableItemKey, item]));
    const resolved = new Map<string, PlanItem>();
    const dependencyTargets = new Map<string, string>();
    const claimed = new Map(
      mappings.map(({ catalogType, targetRecordId, stableItemKey }) => [
        `${catalogType}:${targetRecordId}`,
        stableItemKey,
      ]),
    );
    const resolve = async (item: CatalogTemplateItem): Promise<PlanItem> => {
      const { stableItemKey, catalogType, itemData, dependencyKey } = item;
      const base = { stableItemKey, catalogType, name: itemData.name };
      const mapping = mappings.find(
        (entry) =>
          entry.catalogType === catalogType &&
          entry.stableItemKey === stableItemKey,
      );
      if (mapping) {
        const record = await this.catalogs
          .visible(manager, tenantId, catalogType)
          .andWhere('record.id = :id', { id: mapping.targetRecordId })
          .getOne();
        if (!record)
          return {
            ...base,
            status: 'CONFLICT',
            message:
              'La asociación anterior ya no tiene un registro disponible.',
          };
        return {
          ...base,
          status: 'PROVISIONED',
          targetRecordId: record.id,
          targetName: record.name,
          isActive: record.isActive,
        };
      }

      let dependencyId: string | undefined;
      if (dependencyKey) {
        const dependency = byKey.get(dependencyKey);
        const target =
          resolved.get(dependencyKey) ??
          (dependency && (await resolve(dependency)));
        const typeMatches =
          !target?.targetRecordId ||
          !dependency?.itemData.type ||
          (
            await this.catalogs
              .visible(manager, tenantId, dependency.catalogType)
              .andWhere('record.id = :id', { id: target.targetRecordId })
              .getOne()
          )?.type === dependency.itemData.type;
        const usable = target?.targetRecordId && target.isActive && typeMatches;
        const willCreate =
          target?.status === 'NEW' && selected.has(dependencyKey);
        if (!usable && !willCreate) {
          return {
            ...base,
            status: 'DEPENDENCY',
            message:
              target?.status === 'NEW'
                ? `Incluye el catálogo de «${dependency?.itemData.name}» en la selección.`
                : `Se requiere «${dependency?.itemData.name}» activo y compatible.`,
          };
        }
        dependencyId = target?.targetRecordId;
        if (dependencyId) dependencyTargets.set(stableItemKey, dependencyId);
      }

      const matches = await this.catalogs.candidates(
        manager,
        tenantId,
        item,
        dependencyId,
      );
      const [record] = matches;
      if (
        record &&
        matches.length === 1 &&
        this.catalogs.compatible(item, record, dependencyId) &&
        !claimed.has(`${catalogType}:${record.id}`)
      ) {
        if (selected.has(stableItemKey))
          claimed.set(`${catalogType}:${record.id}`, stableItemKey);
        return {
          ...base,
          status: 'EXISTING',
          targetRecordId: record.id,
          targetName: record.name,
          isActive: record.isActive,
        };
      }
      if (record || itemData.standard) {
        return {
          ...base,
          status: 'CONFLICT',
          message: itemData.standard
            ? 'La unidad estándar no está disponible para vincular.'
            : 'El nombre, el código o la configuración coincide con un registro incompatible o ya asociado.',
        };
      }
      return { ...base, status: 'NEW' };
    };
    for (const item of selection)
      resolved.set(item.stableItemKey, await resolve(item));
    return { items: [...resolved.values()], dependencyTargets };
  }

  private failedItems(items: PlanItem[]): ApplicationResultItem[] {
    return items.map((item) => ({
      ...item,
      status: item.status === 'NEW' ? 'ROLLED_BACK' : item.status,
    }));
  }
}

function displayName({ firstName, lastName, email }: User) {
  return [firstName, lastName].filter(Boolean).join(' ').trim() || email;
}
