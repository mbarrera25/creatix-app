import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Brackets,
  DataSource,
  EntityManager,
  IsNull,
  QueryFailedError,
} from 'typeorm';
import { CatalogAccessService } from '../catalogs/catalog-access.service';
import { catalogPage } from '../catalogs/catalog-page.dto';
import { ProductCategory } from '../catalogs/product-category.entity';
import { UnitOfMeasure, UnitOrigin } from '../catalogs/unit-of-measure.entity';
import { UnitsOfMeasureService } from '../catalogs/units-of-measure.service';
import { AuditService } from '../tenants/audit.service';
import { TenantPermission } from '../tenants/tenant-authorization.service';
import { ProductComponent } from './product-component.entity';
import { ProductHistoryQueryDto } from './product-history.dto';
import { queryProductHistory } from './product-history.query';
import {
  CreateProductDto,
  ProductListDto,
  UpdateProductDto,
} from './product.dto';
import {
  InventoryControl,
  Product,
  ProductType,
  ProductVariant,
  SupplyPreference,
} from './product.entity';

const defaultCombination = '';
const editableFields = [
  'code',
  'name',
  'description',
  'categoryId',
  'material',
  'baseUnitId',
  'type',
  'inventoryControl',
  'supplyPreference',
  'sellable',
  'purchasable',
  'customizable',
  'manufacturable',
] as const;

@Injectable()
export class ProductsService {
  constructor(
    private readonly database: DataSource,
    private readonly access: CatalogAccessService,
    private readonly units: UnitsOfMeasureService,
    private readonly audit: AuditService,
  ) {}

  list(userId: string, tenantId: string | undefined, query: ProductListDto) {
    return this.database.transaction('REPEATABLE READ', async (manager) => {
      const tenant = await this.access.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.CATALOGS_VIEW,
      );
      const products = manager
        .createQueryBuilder(Product, 'product')
        .where('product."tenantId" = :tenantId', { tenantId: tenant.id });
      const stats = await products
        .clone()
        .select('count(*)::int', 'total')
        .addSelect('count(*) FILTER (WHERE product."isActive")::int', 'active')
        .getRawOne<{ total: number; active: number }>();
      const { total, active } = stats!;
      if (query.search) {
        products.andWhere(
          new Brackets((where) => {
            where
              .where('strpos(lower(product.name), lower(:search)) > 0')
              .orWhere('strpos(lower(product.code), lower(:search)) > 0');
          }),
          { search: query.search },
        );
      }
      if (query.type)
        products.andWhere('product.type = :type', { type: query.type });
      if (query.status)
        products.andWhere('product."isActive" = :active', {
          active: query.status === 'active',
        });
      const filtered = query.search || query.type || query.status;
      const page = catalogPage(
        query,
        filtered ? await products.getCount() : total,
      );
      const direction = query.sort === '-name' ? 'DESC' : 'ASC';
      const items = await products
        .orderBy('lower(product.name)', direction)
        .addOrderBy('product.id', direction)
        .offset((page.page - 1) * page.pageSize)
        .limit(page.pageSize)
        .getMany();
      return {
        ...page,
        items,
        stats: { total, active, inactive: total - active },
      };
    });
  }

  options(userId: string, tenantId: string | undefined) {
    return this.database.transaction('REPEATABLE READ', async (manager) => {
      const tenant = await this.access.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.CATALOGS_VIEW,
      );
      const categories = await manager.find(ProductCategory, {
        select: { id: true, name: true, code: true, parentId: true },
        where: { tenantId: tenant.id, isActive: true },
        order: { name: 'ASC', id: 'ASC' },
      });
      const units = await manager.find(UnitOfMeasure, {
        select: { id: true, name: true, symbol: true },
        where: [
          { origin: UnitOrigin.STANDARD, tenantId: IsNull(), isActive: true },
          { origin: UnitOrigin.COMPANY, tenantId: tenant.id, isActive: true },
        ],
        order: { name: 'ASC', id: 'ASC' },
      });
      return { categories, units };
    });
  }

  find(userId: string, tenantId: string | undefined, id: string) {
    return this.database.transaction('REPEATABLE READ', async (manager) => {
      const tenant = await this.access.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.CATALOGS_VIEW,
      );
      const product = await this.requireProduct(manager, tenant.id, id);
      const details = await this.details(manager, product);
      return {
        ...details,
        hasComponents:
          product.type === ProductType.KIT ||
          (await manager.existsBy(ProductComponent, { tenantId: tenant.id, productId: id })),
        canViewHistory: await this.audit.canRead(userId, tenant.id, manager),
      };
    });
  }

  history(userId: string, tenantId: string | undefined, id: string, query: ProductHistoryQueryDto) {
    return this.database.transaction('REPEATABLE READ', async (manager) => {
      const tenant = await this.access.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.CATALOGS_VIEW,
      );
      await this.audit.requireReader(userId, tenant.id, manager);
      await this.requireProduct(manager, tenant.id, id);
      return queryProductHistory(manager, tenant.id, id, query);
    });
  }

  create(
    userId: string,
    tenantId: string | undefined,
    fields: CreateProductDto,
  ) {
    return this.save(userId, tenantId, fields);
  }

  update(
    userId: string,
    tenantId: string | undefined,
    id: string,
    fields: UpdateProductDto,
  ) {
    return this.save(userId, tenantId, fields, id);
  }

  private async requireProduct(
    manager: EntityManager,
    tenantId: string,
    id: string,
  ) {
    const product = await manager.findOneBy(Product, { tenantId, id });
    if (!product) throw new NotFoundException('Producto no encontrado.');
    return product;
  }

  private async details(manager: EntityManager, product: Product) {
    const { id, tenantId, categoryId, baseUnitId } = product;
    const category = categoryId
      ? await manager.findOne(ProductCategory, {
          select: { id: true, name: true, code: true, isActive: true },
          where: { id: categoryId, tenantId },
        })
      : null;
    const baseUnit = await manager.findOneOrFail(UnitOfMeasure, {
      select: { id: true, name: true, symbol: true, isActive: true },
      where: [
        { id: baseUnitId, origin: UnitOrigin.STANDARD, tenantId: IsNull() },
        { id: baseUnitId, origin: UnitOrigin.COMPANY, tenantId },
      ],
    });
    const variant = await manager.findOneByOrFail(ProductVariant, {
      tenantId,
      productId: id,
      combinationKey: defaultCombination,
    });
    return { ...product, category, baseUnit, defaultVariantId: variant.id };
  }

  private async save(
    userId: string,
    tenantId: string | undefined,
    fields: UpdateProductDto,
    id?: string,
  ) {
    try {
      return await this.database.transaction(async (manager) => {
        const tenant = await this.access.requireTenant(
          manager,
          userId,
          tenantId,
          TenantPermission.CATALOGS_MANAGE,
          true,
        );
        const previous = id
          ? await this.requireProduct(manager, tenant.id, id)
          : null;
        const product = manager.create(Product, {
          ...previous,
          ...fields,
          tenantId: tenant.id,
        });
        product.categoryId ??= null;
        product.description ??= null;
        product.material ??= null;

        if (
          product.type === ProductType.SERVICE &&
          (product.inventoryControl !== InventoryControl.NONE ||
            product.supplyPreference !== SupplyPreference.ON_DEMAND)
        ) {
          throw new BadRequestException(
            'Los servicios se realizan bajo pedido y su control de inventario debe ser Ninguno.',
          );
        }
        if (
          product.categoryId &&
          product.categoryId !== previous?.categoryId &&
          !(await manager.existsBy(ProductCategory, {
            id: product.categoryId,
            tenantId: tenant.id,
            isActive: true,
          }))
        ) {
          throw new BadRequestException(
            'Selecciona una categoría activa de tu empresa.',
          );
        }
        if (
          product.baseUnitId !== previous?.baseUnitId &&
          !(await this.units.resolveActive(manager, tenant.id, {
            id: product.baseUnitId,
          }))
        ) {
          throw new BadRequestException(
            'Selecciona una unidad base activa disponible en tu empresa.',
          );
        }

        const changes = editableFields.filter(
          (field) => previous && previous[field] !== product[field],
        );
        const stateChanged = previous && previous.isActive !== product.isActive;
        if (previous && !changes.length && !stateChanged)
          return this.details(manager, previous);
        const saved = await manager.save(product);
        const log = (action: string, metadata: object) =>
          this.audit.log(
            tenant.id,
            userId,
            'PRODUCT_' + action,
            'Product',
            saved.id,
            metadata,
            manager,
            saved.id,
          );
        if (!previous) {
          const variant = await manager.save(
            manager.create(ProductVariant, {
              tenantId: tenant.id,
              productId: saved.id,
              combinationKey: defaultCombination,
            }),
          );
          await log('CREATED', {
            code: saved.code,
            name: saved.name,
            defaultVariantId: variant.id,
          });
        } else {
          if (changes.length) {
            const values = (source: Product) =>
              Object.fromEntries(
                changes.map((field) => [field, source[field]]),
              );
            await log('UPDATED', {
              before: values(previous),
              after: values(saved),
            });
          }
          if (stateChanged) {
            await log(saved.isActive ? 'ACTIVATED' : 'DEACTIVATED', {
              before: previous.isActive,
              after: saved.isActive,
            });
          }
        }
        return this.details(manager, saved);
      });
    } catch (error) {
      if (error instanceof QueryFailedError) {
        const { constraint } = error.driverError as { constraint?: string };
        if (constraint === 'CHK_active_equivalence_base') {
          throw new ConflictException('Desactiva las equivalencias activas antes de cambiar la unidad base.');
        }
        if (constraint === 'CHK_active_kit_components') {
          throw new ConflictException(
            'Desactiva los componentes activos antes de cambiar el tipo del kit.',
          );
        }
        if (constraint === 'UQ_products_tenant_code')
          throw new ConflictException(
            'Ya existe un producto con ese código en tu empresa.',
          );
        if (constraint === 'CHK_products_active_category')
          throw new BadRequestException(
            'Selecciona una categoría activa de tu empresa.',
          );
        if (constraint === 'CHK_products_active_base_unit')
          throw new BadRequestException(
            'Selecciona una unidad base activa disponible en tu empresa.',
          );
      }
      throw error;
    }
  }
}
