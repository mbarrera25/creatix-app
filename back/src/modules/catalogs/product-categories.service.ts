import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager, QueryFailedError, Repository } from 'typeorm';
import { AuditService } from '../tenants/audit.service';
import { TenantPermission } from '../tenants/tenant-authorization.service';
import { CatalogAccessService, CatalogProvisioningContext } from './catalog-access.service';
import { CreateProductCategoryDto, UpdateProductCategoryDto } from './product-category.dto';
import { ProductCategory } from './product-category.entity';

const editableFields = ['name', 'code', 'description', 'icon', 'sortOrder'] as const;

@Injectable()
export class ProductCategoriesService {
  constructor(
    private readonly database: DataSource,
    private readonly access: CatalogAccessService,
    private readonly audit: AuditService,
  ) {}

  async list(userId: string, tenantId: string | undefined) {
    const manager = this.database.manager;
    const tenant = await this.access.requireTenant(manager, userId, tenantId, TenantPermission.CATALOGS_VIEW);
    return manager.getRepository(ProductCategory).find({
      where: { tenantId: tenant.id },
      order: { sortOrder: 'ASC', name: 'ASC', id: 'ASC' },
    });
  }

  create(userId: string, tenantId: string | undefined, dto: CreateProductCategoryDto, provisioning?: CatalogProvisioningContext) {
    return this.save(userId, tenantId, dto, undefined, provisioning);
  }

  update(userId: string, tenantId: string | undefined, id: string, dto: UpdateProductCategoryDto) {
    return this.save(userId, tenantId, dto, id);
  }

  private async save(userId: string, tenantId: string | undefined, dto: UpdateProductCategoryDto, id?: string, provisioning?: CatalogProvisioningContext) {
    try {
      const persist = async (manager: EntityManager) => {
        // Serialize writes in each tenant so parent and child checks see the latest committed state.
        const tenant = await this.access.requireTenant(manager, userId, tenantId, TenantPermission.CATALOGS_MANAGE, true);
        const categories = manager.getRepository(ProductCategory);
        const previous = id ? await categories.findOneBy({ id, tenantId: tenant.id }) : null;
        if (id && !previous) throw new NotFoundException('Categoría no encontrada.');

        const category = categories.merge(categories.create({
          parentId: null, description: null, icon: null, sortOrder: 0, isActive: true,
          ...previous,
          tenantId: tenant.id,
        }), dto);
        await this.validateHierarchy(categories, category, previous);

        const changes = editableFields.filter((field) => previous && previous[field] !== category[field]);
        const moved = Boolean(previous && previous.parentId !== category.parentId);
        const statusChanged = Boolean(previous && previous.isActive !== category.isActive);
        if (previous && !changes.length && !moved && !statusChanged) return previous;

        const saved = await categories.save(category);
        const log = (action: string, metadata?: object) =>
          this.audit.log(tenant.id, userId, action, 'ProductCategory', saved.id,
          provisioning ? { ...metadata, templateApplicationId: provisioning.applicationId } : metadata, manager);

        if (!previous) {
          await log('PRODUCT_CATEGORY_CREATED', { parentId: saved.parentId, isActive: saved.isActive });
        } else {
          if (changes.length) await log('PRODUCT_CATEGORY_UPDATED', { fields: changes });
          if (moved) await log('PRODUCT_CATEGORY_PARENT_CHANGED', { from: previous.parentId, to: saved.parentId });
          if (statusChanged) await log(saved.isActive ? 'PRODUCT_CATEGORY_ACTIVATED' : 'PRODUCT_CATEGORY_DEACTIVATED');
        }
        return saved;
      };
      return await (provisioning ? persist(provisioning.manager) : this.database.transaction(persist));
    } catch (error) {
      if (error instanceof QueryFailedError) {
        const { constraint } = error.driverError as { constraint?: string };
        if (constraint === 'UQ_product_categories_tenant_code') {
          throw new ConflictException('Ya existe una categoría con ese código en esta empresa.');
        }
        if (constraint === 'UQ_product_categories_sibling_name') {
          throw new ConflictException('Ya existe una categoría hermana con ese nombre.');
        }
      }
      throw error;
    }
  }

  private async validateHierarchy(
    categories: Repository<ProductCategory>,
    category: ProductCategory,
    previous: ProductCategory | null,
  ) {
    const { id, parentId, tenantId, isActive } = category;
    if (parentId) {
      if (id === parentId) throw new ConflictException('Una categoría no puede ser su propia categoría superior.');
      const parent = await categories.findOneBy({ id: parentId, tenantId });
      if (!parent) throw new NotFoundException('Categoría superior no encontrada.');
      if (parent.parentId) throw new ConflictException('Solo se permiten dos niveles de clasificación.');
      if (previous && previous.parentId !== parentId && await categories.existsBy({ tenantId, parentId: id })) {
        throw new ConflictException('Una categoría con subcategorías no puede cambiar a subcategoría.');
      }
      if (!parent.isActive && (isActive || previous?.parentId !== parentId)) {
        throw new ConflictException('Activa primero la categoría superior.');
      }
    }
    if (previous?.isActive && !isActive && await categories.existsBy({ tenantId, parentId: id, isActive: true })) {
      throw new ConflictException('Desactiva primero las subcategorías activas.');
    }
  }
}
