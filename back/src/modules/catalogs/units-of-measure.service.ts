import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Brackets, DataSource, EntityManager, QueryFailedError } from 'typeorm';
import { AuditService } from '../tenants/audit.service';
import { TenantPermission } from '../tenants/tenant-authorization.service';
import { CatalogAccessService, CatalogProvisioningContext } from './catalog-access.service';
import { catalogPage } from './catalog-page.dto';
import { UnitOfMeasureFieldsDto, UnitOfMeasureListDto, UpdateUnitOfMeasureDto } from './unit-of-measure.dto';
import { UnitOfMeasure, UnitOrigin } from './unit-of-measure.entity';

const editableFields = ['name', 'code', 'symbol', 'dimension', 'conversionFactor', 'description'] as const;
const quantityPattern = /^-?\d{1,18}(?:\.\d{1,12})?$/;

function canonicalDecimal(value: string) {
  const [whole, fraction = ''] = value.split('.');
  const significantFraction = fraction.replace(/0+$/, '');
  return BigInt(whole).toString() + (significantFraction ? '.' + significantFraction : '');
}

function scaledDecimal(value: string) {
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole + fraction.padEnd(12, '0'));
}

@Injectable()
export class UnitsOfMeasureService {
  constructor(
    private readonly database: DataSource,
    private readonly access: CatalogAccessService,
    private readonly audit: AuditService,
  ) {}

  list(userId: string, tenantId: string | undefined, query: UnitOfMeasureListDto) {
    return this.database.transaction('REPEATABLE READ', async (manager) => {
      const tenant = await this.access.requireTenant(manager, userId, tenantId, TenantPermission.CATALOGS_VIEW);
      const units = this.visible(manager, tenant.id);
      const { total, active } = (await units.clone()
        .select('count(*)::int', 'total')
        .addSelect('count(*) FILTER (WHERE unit."isActive")::int', 'active')
        .getRawOne<{ total: number; active: number }>())!;
      const bases = await units.clone().andWhere('unit."isBaseUnit"').orderBy('unit.dimension').getMany();
      if (query.search) {
        units.andWhere(new Brackets((where) => {
          where.where('strpos(lower(unit.name), lower(:search)) > 0')
            .orWhere('strpos(lower(unit.code), lower(:search)) > 0')
            .orWhere('strpos(lower(unit.symbol), lower(:search)) > 0');
        }), { search: query.search });
      }
      if (query.status) units.andWhere('unit."isActive" = :active', { active: query.status === 'active' });
      if (query.dimension) units.andWhere('unit.dimension = :dimension', { dimension: query.dimension });
      if (query.origin) units.andWhere('unit.origin = :origin', { origin: query.origin });
      const filtered = query.search || query.status || query.dimension || query.origin;
      const pagination = catalogPage(query, filtered ? await units.getCount() : total);
      const items = await units.orderBy('lower(unit.name)', 'ASC').addOrderBy('unit.id', 'ASC')
        .offset((pagination.page - 1) * pagination.pageSize).limit(pagination.pageSize).getMany();
      return { ...pagination, items, bases, stats: { total, active, inactive: total - active } };
    });
  }

  async find(userId: string, tenantId: string | undefined, id: string) {
    const manager = this.database.manager;
    const tenant = await this.access.requireTenant(manager, userId, tenantId, TenantPermission.CATALOGS_VIEW);
    const unit = await this.visible(manager, tenant.id).andWhere('unit.id = :id', { id }).getOne();
    if (!unit) throw new NotFoundException('Unidad no encontrada.');
    return unit;
  }

  create(userId: string, tenantId: string | undefined, fields: UnitOfMeasureFieldsDto, provisioning?: CatalogProvisioningContext) {
    return this.save(userId, tenantId, fields, undefined, provisioning);
  }

  update(userId: string, tenantId: string | undefined, id: string, fields: UpdateUnitOfMeasureDto) {
    return this.save(userId, tenantId, fields, id);
  }

  async convert(
    userId: string, tenantId: string | undefined, amount: string, sourceId: string, destinationId: string, scale = 12,
  ): Promise<string> {
    if (!quantityPattern.test(amount) || !Number.isInteger(scale) || scale < 0 || scale > 12) {
      throw new BadRequestException('La cantidad o la precisión decimal no es válida.');
    }
    return this.database.transaction('REPEATABLE READ', async (manager) => {
      const tenant = await this.access.requireTenant(manager, userId, tenantId, TenantPermission.CATALOGS_VIEW);
      const units = await this.visible(manager, tenant.id).andWhere('unit.id IN (:...ids)', { ids: [sourceId, destinationId] }).getMany();
      const source = units.find(({ id }) => id === sourceId);
      const destination = units.find(({ id }) => id === destinationId);
      if (!source || !destination) throw new NotFoundException('Unidad no encontrada.');
      if (source.dimension !== destination.dimension) throw new BadRequestException('Las unidades tienen magnitudes incompatibles.');

      const quantity = scaledDecimal(amount);
      const numerator = (quantity < 0n ? -quantity : quantity) * scaledDecimal(source.conversionFactor);
      const denominator = scaledDecimal(destination.conversionFactor) * 10n ** BigInt(12 - scale);
      const rounded = (numerator + denominator / 2n) / denominator;
      const digits = rounded.toString().padStart(scale + 1, '0');
      const decimal = scale ? digits.slice(0, -scale) + '.' + digits.slice(-scale) : digits;
      return (quantity < 0n && rounded !== 0n ? '-' : '') + canonicalDecimal(decimal);
    });
  }

  async resolveActive(manager: EntityManager, tenantId: string, selector: { id: string } | { standardText: string }) {
    const units = this.visible(manager, tenantId).andWhere('unit."isActive"');
    if ('id' in selector) {
      return units.andWhere('unit.id = :id', { id: selector.id }).getOne();
    }
    const matches = await units.andWhere("unit.origin = 'STANDARD'")
      .andWhere('lower(:text) IN (lower(unit.name), lower(unit.code), lower(unit.symbol))', { text: selector.standardText })
      .limit(2).getMany();
    return matches.length === 1 ? matches[0] : null;
  }

  private visible(manager: EntityManager, tenantId: string) {
    return manager.createQueryBuilder(UnitOfMeasure, 'unit')
      .where("(unit.origin = 'STANDARD' OR unit.\"tenantId\" = :tenantId)", { tenantId });
  }

  private async save(userId: string, tenantId: string | undefined, fields: UpdateUnitOfMeasureDto, id?: string, provisioning?: CatalogProvisioningContext) {
    try {
      const persist = async (manager: EntityManager) => {
        const tenant = await this.access.requireTenant(manager, userId, tenantId, TenantPermission.CATALOGS_MANAGE, true);
        const previous = id ? await this.visible(manager, tenant.id).andWhere('unit.id = :id', { id }).getOne() : null;
        if (id && !previous) throw new NotFoundException('Unidad no encontrada.');
        if (previous?.origin === UnitOrigin.STANDARD) throw new ForbiddenException('La unidad estándar es de solo lectura.');

        const units = manager.getRepository(UnitOfMeasure);
        const unit = units.create({
          description: null, isActive: true, isBaseUnit: false, ...previous, ...fields,
          tenantId: tenant.id, origin: UnitOrigin.COMPANY,
        });
        const changes = editableFields.filter((field) => {
          if (!previous) return false;
          return field === 'conversionFactor'
            ? canonicalDecimal(previous.conversionFactor) !== canonicalDecimal(unit.conversionFactor)
            : previous[field] !== unit[field];
        });
        const stateChanged = previous && previous.isActive !== unit.isActive;
        if (previous && !changes.length && !stateChanged) return previous;
        const saved = await units.save(unit);
        const persisted = await units.findOneByOrFail({ id: saved.id });
        const log = (action: string, metadata: object) =>
          this.audit.log(tenant.id, userId, `UNIT_OF_MEASURE_${action}`, 'UnitOfMeasure', saved.id,
          provisioning ? { ...metadata, templateApplicationId: provisioning.applicationId } : metadata, manager);
        if (!previous) {
          const { name, code, symbol, dimension, conversionFactor, description, isActive } = persisted;
          await log('CREATED', { name, code, symbol, dimension, conversionFactor, description, isActive });
        } else {
          if (changes.length) {
            const before = Object.fromEntries(changes.map((field) => [field, previous[field]]));
            const after = Object.fromEntries(changes.map((field) => [field, persisted[field]]));
            await log('UPDATED', { before, after });
          }
          if (stateChanged) await log(unit.isActive ? 'ACTIVATED' : 'DEACTIVATED', { before: previous.isActive, after: unit.isActive });
        }
        return persisted;
      };
      return await (provisioning ? persist(provisioning.manager) : this.database.transaction(persist));
    } catch (error) {
      if (error instanceof QueryFailedError) {
        const { constraint } = error.driverError as { constraint?: string };
        if (constraint === 'UQ_units_name') throw new ConflictException('Ya existe una unidad con ese nombre en el catálogo disponible.');
        if (constraint === 'UQ_units_code') throw new ConflictException('Ya existe una unidad con ese código en el catálogo disponible.');
        if (constraint === 'CHK_referenced_unit_conversion') throw new ConflictException('La unidad está referenciada. Conserva su magnitud y factor.');
      }
      throw error;
    }
  }
}
