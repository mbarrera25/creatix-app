import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager, QueryFailedError } from 'typeorm';
import { AuditService } from '../tenants/audit.service';
import { TenantPermission } from '../tenants/tenant-authorization.service';
import { CatalogAccessService, CatalogProvisioningContext } from './catalog-access.service';
import { catalogPage, CatalogStatusPageDto } from './catalog-page.dto';
import { ProductAttribute, ProductAttributeType } from './product-attribute.entity';
import {
  CreateProductAttributeValueDto,
  ReorderProductAttributeValueDto, UpdateProductAttributeValueDto, ValueAttributeListDto,
} from './product-attribute-value.dto';
import { ProductAttributeValue } from './product-attribute-value.entity';

const editableFields = ['name', 'code', 'description', 'displayOrder'] as const;
const valueOrder = { displayOrder: 'ASC', id: 'ASC' } as const;

@Injectable()
export class ProductAttributeValuesService {
  constructor(
    private readonly database: DataSource,
    private readonly access: CatalogAccessService,
    private readonly audit: AuditService,
  ) {}

  listAttributes(userId: string, tenantId: string | undefined, query: ValueAttributeListDto) {
    return this.database.transaction('REPEATABLE READ', async (manager) => {
      const tenant = await this.access.requireTenant(manager, userId, tenantId, TenantPermission.CATALOGS_VIEW);
      const attributes = manager.createQueryBuilder(ProductAttribute, 'attribute')
        .where('attribute."tenantId" = :tenantId AND attribute.type = :type', { tenantId: tenant.id, type: ProductAttributeType.SELECT });
      if (query.search) {
        attributes.andWhere('(strpos(lower(attribute.name), lower(:search)) > 0 OR strpos(lower(attribute.code), lower(:search)) > 0)', {
          search: query.search,
        });
      }
      const total = await attributes.getCount();
      let { page } = catalogPage(query, total);
      if (query.selectedId) {
        const selected = await attributes.clone().andWhere('attribute.id = :selectedId', { selectedId: query.selectedId }).getOne();
        if (selected) {
          const preceding = await attributes.clone().andWhere('(lower(attribute.name), attribute.id) < (lower(:selectedName), :selectedId)', {
            selectedName: selected.name, selectedId: selected.id,
          }).getCount();
          page = Math.floor(preceding / query.pageSize) + 1;
        }
      }
      const { entities, raw } = await attributes
        .addSelect((subquery) => subquery.select('count(*)').from(ProductAttributeValue, 'value')
          .where('value."tenantId" = attribute."tenantId" AND value."attributeId" = attribute.id'), 'value_count')
        .orderBy('lower(attribute.name)', 'ASC').addOrderBy('attribute.id', 'ASC')
        .offset((page - 1) * query.pageSize).limit(query.pageSize)
        .getRawAndEntities<{ value_count: string }>();
      return { items: entities.map((item, index) => ({ ...item, valueCount: Number(raw[index].value_count) })), total, page, pageSize: query.pageSize };
    });
  }

  list(userId: string, tenantId: string | undefined, attributeId: string, query: CatalogStatusPageDto) {
    return this.database.transaction('REPEATABLE READ', async (manager) => {
      const tenant = await this.access.requireTenant(manager, userId, tenantId, TenantPermission.CATALOGS_VIEW);
      const attribute = await this.requireAttribute(manager, tenant.id, attributeId);
      const values = manager.createQueryBuilder(ProductAttributeValue, 'value')
        .where('value."tenantId" = :tenantId AND value."attributeId" = :attributeId', { tenantId: tenant.id, attributeId });
      const stats = await values.clone()
        .select('count(*)::int', 'total')
        .addSelect('count(*) FILTER (WHERE value."isActive")::int', 'active')
        .addSelect('coalesce(max(value."displayOrder"), 0)', 'maxOrder')
        .getRawOne<{ total: number; active: number; maxOrder: number }>();
      const { total: all, active, maxOrder } = stats!;
      if (query.search) {
        values.andWhere('(strpos(lower(value.name), lower(:search)) > 0 OR strpos(lower(value.code), lower(:search)) > 0)', {
          search: query.search,
        });
      }
      if (query.status) values.andWhere('value."isActive" = :isActive', { isActive: query.status === 'active' });
      const total = query.search || query.status ? await values.getCount() : all;
      const { page } = catalogPage(query, total);
      const neighbor = (comparison: '<' | '>') => `EXISTS (
        SELECT 1 FROM "product_attribute_values" AS neighbor
        WHERE neighbor."tenantId" = value."tenantId" AND neighbor."attributeId" = value."attributeId"
          AND (neighbor."displayOrder", neighbor.id) ${comparison} (value."displayOrder", value.id)
      )`;
      const { entities, raw } = await values
        .addSelect(neighbor('<'), 'can_move_up').addSelect(neighbor('>'), 'can_move_down')
        .orderBy('value.displayOrder', 'ASC').addOrderBy('value.id', 'ASC')
        .offset((page - 1) * query.pageSize).limit(query.pageSize)
        .getRawAndEntities<{ can_move_up: boolean; can_move_down: boolean }>();
      return {
        attribute, stats: { total: all, active, inactive: all - active, maxOrder },
        items: entities.map((item, index) => ({ ...item, canMoveUp: raw[index].can_move_up, canMoveDown: raw[index].can_move_down })),
        total, page, pageSize: query.pageSize,
      };
    });
  }

  async find(userId: string, tenantId: string | undefined, attributeId: string, id: string) {
    const manager = this.database.manager;
    const tenant = await this.access.requireTenant(manager, userId, tenantId, TenantPermission.CATALOGS_VIEW);
    await this.requireAttribute(manager, tenant.id, attributeId);
    const value = await manager.findOneBy(ProductAttributeValue, { tenantId: tenant.id, attributeId, id });
    if (!value) throw new NotFoundException('Valor no encontrado.');
    return value;
  }

  create(userId: string, tenantId: string | undefined, attributeId: string, dto: CreateProductAttributeValueDto, provisioning?: CatalogProvisioningContext) {
    return this.save(userId, tenantId, attributeId, dto, undefined, provisioning);
  }

  update(userId: string, tenantId: string | undefined, attributeId: string, id: string, dto: UpdateProductAttributeValueDto) {
    return this.save(userId, tenantId, attributeId, dto, id);
  }

  reorder(userId: string, tenantId: string | undefined, attributeId: string, dto: ReorderProductAttributeValueDto) {
    return this.database.transaction(async (manager) => {
      const tenant = await this.access.requireTenant(manager, userId, tenantId, TenantPermission.CATALOGS_MANAGE, true);
      await this.requireAttribute(manager, tenant.id, attributeId, true);
      const values = await manager.find(ProductAttributeValue, { where: { tenantId: tenant.id, attributeId }, order: valueOrder });
      const from = values.findIndex((value) => value.id === dto.valueId);
      if (from === -1) throw new NotFoundException('Valor no encontrado.');
      const to = from + (dto.direction === 'up' ? -1 : 1);
      if (to < 0 || to >= values.length) return { moved: false };

      [values[from], values[to]] = [values[to], values[from]];
      const changes = values.flatMap((value, index) => {
        const before = value.displayOrder;
        const after = index + 1;
        return before === after ? [] : [{ id: value.id, before, after }];
      });
      await manager.query(`
        UPDATE "product_attribute_values" AS value
        SET "displayOrder" = next_order.position, "updatedAt" = CURRENT_TIMESTAMP
        FROM unnest($1::uuid[], $2::integer[]) AS next_order(id, position)
        WHERE value.id = next_order.id AND value."tenantId" = $3 AND value."attributeId" = $4
      `, [changes.map((change) => change.id), changes.map((change) => change.after), tenant.id, attributeId]);
      await this.audit.log(tenant.id, userId, 'PRODUCT_ATTRIBUTE_VALUE_REORDERED', 'ProductAttributeValue', dto.valueId,
        { attributeId, direction: dto.direction, changes }, manager);
      return { moved: true };
    });
  }

  private async save(
    userId: string, tenantId: string | undefined, attributeId: string, dto: UpdateProductAttributeValueDto, id?: string,
    provisioning?: CatalogProvisioningContext,
  ) {
    try {
      const persist = async (manager: EntityManager) => {
        const tenant = await this.access.requireTenant(manager, userId, tenantId, TenantPermission.CATALOGS_MANAGE, true);
        await this.requireAttribute(manager, tenant.id, attributeId, true);
        const values = manager.getRepository(ProductAttributeValue);
        const previous = id ? await values.findOneBy({ tenantId: tenant.id, attributeId, id }) : null;
        if (id && !previous) throw new NotFoundException('Valor no encontrado.');
        const value = values.merge(values.create({ description: null, isActive: true, ...previous, tenantId: tenant.id, attributeId }), dto);
        const changes = editableFields.filter((field) => previous && previous[field] !== value[field]);
        const stateChanged = previous && previous.isActive !== value.isActive;
        if (previous && !changes.length && !stateChanged) return previous;

        const saved = await values.save(value);
        const log = (action: string, metadata: object) => this.audit.log(tenant.id, userId, action, 'ProductAttributeValue', saved.id,
          { attributeId, ...metadata, ...(provisioning && { templateApplicationId: provisioning.applicationId }) }, manager);
        if (!previous) {
          await log('PRODUCT_ATTRIBUTE_VALUE_CREATED', {
            name: saved.name, code: saved.code, description: saved.description, displayOrder: saved.displayOrder, isActive: saved.isActive,
          });
        } else {
          if (changes.length) {
            const before = Object.fromEntries(changes.map((field) => [field, previous[field]]));
            const after = Object.fromEntries(changes.map((field) => [field, saved[field]]));
            await log('PRODUCT_ATTRIBUTE_VALUE_UPDATED', { before, after });
          }
          if (stateChanged) await log(saved.isActive ? 'PRODUCT_ATTRIBUTE_VALUE_ACTIVATED' : 'PRODUCT_ATTRIBUTE_VALUE_DEACTIVATED',
            { before: previous.isActive, after: saved.isActive });
        }
        return saved;
      };
      return await (provisioning ? persist(provisioning.manager) : this.database.transaction(persist));
    } catch (error) {
      if (error instanceof QueryFailedError) {
        const { constraint } = error.driverError as { constraint?: string };
        if (constraint === 'UQ_product_attribute_values_code') throw new ConflictException('Ya existe un valor con ese código en este atributo.');
        if (constraint === 'UQ_product_attribute_values_name') throw new ConflictException('Ya existe un valor con ese nombre en este atributo.');
      }
      throw error;
    }
  }

  private async requireAttribute(manager: EntityManager, tenantId: string, id: string, write = false) {
    const attribute = await manager.findOneBy(ProductAttribute, { tenantId, id });
    if (!attribute) throw new NotFoundException('Atributo no encontrado.');
    if (attribute.type !== ProductAttributeType.SELECT) {
      throw new BadRequestException('Solo los atributos de tipo Selección admiten valores predefinidos.');
    }
    if (write && !attribute.isActive) throw new ConflictException('Activa el atributo para administrar sus valores.');
    return attribute;
  }

}
