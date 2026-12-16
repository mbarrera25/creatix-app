import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager, QueryFailedError } from 'typeorm';
import { AuditService } from '../tenants/audit.service';
import { TenantPermission } from '../tenants/tenant-authorization.service';
import { CatalogAccessService, CatalogProvisioningContext } from './catalog-access.service';
import { CreateProductAttributeDto, UpdateProductAttributeDto } from './product-attribute.dto';
import { ProductAttribute, ProductAttributeType } from './product-attribute.entity';
import { UnitOfMeasure } from './unit-of-measure.entity';
import { UnitsOfMeasureService } from './units-of-measure.service';

const editableFields = ['name', 'code', 'description', 'type', 'unit', 'unitOfMeasureId', 'generatesVariants'] as const;

@Injectable()
export class ProductAttributesService {
  constructor(
    private readonly database: DataSource,
    private readonly access: CatalogAccessService,
    private readonly audit: AuditService,
    private readonly units: UnitsOfMeasureService,
  ) {}

  async list(userId: string, tenantId: string | undefined) {
    const manager = this.database.manager;
    const tenant = await this.access.requireTenant(manager, userId, tenantId, TenantPermission.CATALOGS_VIEW);
    const attributes = await manager.createQueryBuilder(ProductAttribute, 'attribute')
      .leftJoinAndMapOne('attribute.measureUnit', UnitOfMeasure, 'unit', 'unit.id = attribute."unitOfMeasureId"')
      .where('attribute."tenantId" = :tenantId', { tenantId: tenant.id })
      .orderBy('attribute.name', 'ASC').addOrderBy('attribute.id', 'ASC').getMany();
    return attributes.map(({ measureUnit, ...attribute }) => ({ ...attribute, unit: measureUnit?.symbol ?? attribute.unit }));
  }

  create(userId: string, tenantId: string | undefined, dto: CreateProductAttributeDto, provisioning?: CatalogProvisioningContext) {
    return this.save(userId, tenantId, dto, undefined, provisioning);
  }

  update(userId: string, tenantId: string | undefined, id: string, dto: UpdateProductAttributeDto) {
    return this.save(userId, tenantId, dto, id);
  }

  private async save(userId: string, tenantId: string | undefined, dto: UpdateProductAttributeDto, id?: string, provisioning?: CatalogProvisioningContext) {
    try {
      const persist = async (manager: EntityManager) => {
        const tenant = await this.access.requireTenant(manager, userId, tenantId, TenantPermission.CATALOGS_MANAGE, true);
        const attributes = manager.getRepository(ProductAttribute);
        const previous = id ? await attributes.findOneBy({ id, tenantId: tenant.id }) : null;
        if (id && !previous) throw new NotFoundException('Atributo no encontrado.');

        const { unit, unitOfMeasureId, ...fields } = dto;
        if (unit != null && unitOfMeasureId != null) throw new BadRequestException('Selecciona una sola unidad de medida.');
        const attribute = attributes.merge(attributes.create({
          description: null,
          unit: null,
          unitOfMeasureId: null,
          generatesVariants: false,
          isActive: true,
          ...previous,
          tenantId: tenant.id,
        }), fields);
        if (attribute.type === ProductAttributeType.MEASURE) {
          if (unit != null || (unitOfMeasureId != null && unitOfMeasureId !== previous?.unitOfMeasureId)) {
            const selected = await this.units.resolveActive(manager, tenant.id, unitOfMeasureId
              ? { id: unitOfMeasureId } : { standardText: unit! });
            if (!selected) throw new BadRequestException('Selecciona una unidad activa disponible para tu empresa.');
            attribute.unitOfMeasureId = selected.id;
            attribute.unit = null;
          } else if (unit === null || unitOfMeasureId === null || (!attribute.unitOfMeasureId && !attribute.unit) ||
                     (attribute.unit && !previous?.isActive && attribute.isActive)) {
            throw new BadRequestException('Indica una unidad para el tipo Medida.');
          }
        } else if (unit != null || unitOfMeasureId != null ||
                   (previous?.type === ProductAttributeType.MEASURE && unit === undefined && unitOfMeasureId === undefined)) {
          throw new BadRequestException('La unidad solo corresponde al tipo Medida.');
        } else {
          attribute.unit = null;
          attribute.unitOfMeasureId = null;
        }

        const before = previous ? await this.withSymbol(manager, previous) : null;
        const stateChanged = previous && previous.isActive !== attribute.isActive;
        if (previous && !editableFields.some((field) => previous[field] !== attribute[field]) && !stateChanged) return before;

        const saved = await attributes.save(attribute);
        const response = await this.withSymbol(manager, saved);
        const log = (action: string, metadata?: object) =>
          this.audit.log(tenant.id, userId, action, 'ProductAttribute', saved.id,
          provisioning ? { ...metadata, templateApplicationId: provisioning.applicationId } : metadata, manager);
        if (!before) {
          await log('PRODUCT_ATTRIBUTE_CREATED', {
            type: saved.type, unit: response.unit, unitOfMeasureId: saved.unitOfMeasureId,
            generatesVariants: saved.generatesVariants, isActive: saved.isActive,
          });
        } else {
          const changes = editableFields.filter((field) => before[field] !== response[field]);
          if (changes.length) {
            await log('PRODUCT_ATTRIBUTE_UPDATED', {
              before: Object.fromEntries(changes.map((field) => [field, before[field]])),
              after: Object.fromEntries(changes.map((field) => [field, response[field]])),
            });
          }
          if (stateChanged) await log(saved.isActive ? 'PRODUCT_ATTRIBUTE_ACTIVATED' : 'PRODUCT_ATTRIBUTE_DEACTIVATED');
        }
        return response;
      };
      return await (provisioning ? persist(provisioning.manager) : this.database.transaction(persist));
    } catch (error) {
      if (error instanceof QueryFailedError) {
        const { constraint, code } = error.driverError as { constraint?: string; code?: string };
        if (constraint === 'fk_assignment_definition' || constraint === 'CHK_assigned_attribute_purpose') {
          throw new ConflictException('El atributo está asociado a un producto. Conserva su definición y finalidad requerida.');
        }
        if (constraint === 'UQ_product_attributes_tenant_code') {
          throw new ConflictException('Ya existe un atributo con ese código en esta empresa.');
        }
        if (constraint === 'UQ_product_attributes_tenant_name') {
          throw new ConflictException('Ya existe un atributo con ese nombre en esta empresa.');
        }
        if (constraint === 'CHK_attribute_active_unit') {
          throw new BadRequestException('Selecciona una unidad activa disponible para tu empresa.');
        }
        if (id && code === '23503' && (dto.type !== undefined || dto.unit !== undefined || dto.unitOfMeasureId !== undefined)) {
          throw new ConflictException('El atributo tiene valores registrados. Conserva su tipo y unidad.');
        }
      }
      throw error;
    }
  }

  private async withSymbol(manager: EntityManager, attribute: ProductAttribute) {
    const unit = attribute.unitOfMeasureId ? await manager.findOneBy(UnitOfMeasure, { id: attribute.unitOfMeasureId }) : null;
    return { ...attribute, unit: unit?.symbol ?? attribute.unit };
  }
}
