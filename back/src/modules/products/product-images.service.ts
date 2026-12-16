import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, IsNull, Not } from 'typeorm';
import { CatalogAccessService } from '../catalogs/catalog-access.service';
import { catalogPage } from '../catalogs/catalog-page.dto';
import { AuditService } from '../tenants/audit.service';
import { TenantPermission } from '../tenants/tenant-authorization.service';
import type { ProductConfigurationScope } from './product-configuration.service';
import { encodeProductImage } from './product-image-content';
import {
  ProductImageFieldsDto,
  ProductImageQueryDto,
} from './product-image.dto';
import { ProductImage } from './product-image.entity';
import { loadProductVariantLabels } from './product-variant-queries';
import { Product, ProductVariant } from './product.entity';

const publicImage = ({
  id,
  name,
  variantId,
  isPrimary,
  displayOrder,
  width,
  height,
}: ProductImage) => ({
  id,
  name,
  variantId,
  isPrimary,
  displayOrder,
  width,
  height,
});

@Injectable()
export class ProductImagesService {
  constructor(
    private readonly database: DataSource,
    private readonly access: CatalogAccessService,
    private readonly audit: AuditService,
  ) {}

  list(scope: ProductConfigurationScope, query: ProductImageQueryDto) {
    return this.read(scope, async (manager, product) => {
      const images = manager
        .createQueryBuilder(ProductImage, 'image')
        .where(
          'image."tenantId" = :tenantId AND image."productId" = :productId',
          {
            tenantId: product.tenantId,
            productId: product.id,
          },
        )
        .andWhere('image."removedAt" IS NULL');
      const stats = await images
        .clone()
        .select('count(*)::int', 'total')
        .addSelect(
          'count(*) FILTER (WHERE "variantId" IS NULL)::int',
          'product',
        )
        .getRawOne<{ total: number; product: number }>();
      if (query.search)
        images.andWhere('strpos(lower(image.name), lower(:search)) > 0', {
          search: query.search,
        });
      if (query.scope)
        images.andWhere(
          query.scope === 'product'
            ? 'image."variantId" IS NULL'
            : 'image."variantId" IS NOT NULL',
        );
      if (query.kind)
        images.andWhere('image."isPrimary" = :primary', {
          primary: query.kind === 'primary',
        });
      const page = catalogPage(query, await images.getCount());
      const rows = await images
        .orderBy('image.displayOrder', query.sort === '-order' ? 'DESC' : 'ASC')
        .addOrderBy('image.id', 'ASC')
        .offset((page.page - 1) * page.pageSize)
        .limit(page.pageSize)
        .getMany();
      const variantIds = rows.flatMap(({ variantId }) =>
        variantId ? [variantId] : [],
      );
      const labels = await loadProductVariantLabels(
        manager,
        product.tenantId,
        variantIds,
        product.id,
      );
      const counts = stats ?? { total: 0, product: 0 };
      return {
        ...page,
        items: rows.map((image) => ({
          ...publicImage(image),
          variantLabel: image.variantId
            ? (labels.get(image.variantId) ?? null)
            : null,
        })),
        stats: { ...counts, variant: counts.total - counts.product },
      };
    });
  }

  cover(scope: ProductConfigurationScope, variantId?: string) {
    return this.read(scope, async (manager, product) => {
      const { tenantId, id: productId } = product;
      if (
        variantId &&
        !(await manager.existsBy(ProductVariant, {
          tenantId,
          productId,
          id: variantId,
        }))
      )
        throw new NotFoundException('Variante no encontrada.');
      const base = { tenantId, productId, removedAt: IsNull() };
      const order = {
        isPrimary: 'DESC',
        displayOrder: 'ASC',
        id: 'ASC',
      } as const;
      const variantImage = variantId
        ? await manager.findOne(ProductImage, {
            where: { ...base, variantId },
            order,
          })
        : null;
      const image =
        variantImage ??
        (await manager.findOne(ProductImage, {
          where: { ...base, variantId: IsNull() },
          order,
        }));
      return {
        image: image ? publicImage(image) : null,
        source: variantImage ? 'variant' : image ? 'product' : 'none',
      };
    });
  }

  binary(
    scope: ProductConfigurationScope,
    id: string,
    field: 'content' | 'preview',
  ) {
    return this.read(scope, async (manager, product) => {
      const image = await manager.findOne(ProductImage, {
        select: { id: true, [field]: true },
        where: {
          tenantId: product.tenantId,
          productId: product.id,
          id,
          removedAt: IsNull(),
        },
      });
      const binary = image?.[field];
      if (!binary) throw new NotFoundException('Imagen no encontrada.');
      return binary;
    });
  }

  async upload(
    scope: ProductConfigurationScope,
    fields: ProductImageFieldsDto,
    input?: Buffer,
  ) {
    await this.read(scope, async (manager, product) => {
      await this.access.requireTenant(
        manager,
        scope.userId,
        product.tenantId,
        TenantPermission.CATALOGS_MANAGE,
      );
      await this.requireActiveScope(manager, product, fields.variantId ?? null);
    });
    const binary = await encodeProductImage(input);
    return this.write(scope, async (manager, product) => {
      const variantId = fields.variantId ?? null;
      await this.requireActiveScope(manager, product, variantId);
      const image = manager.create(ProductImage, {
        ...fields,
        variantId,
        tenantId: product.tenantId,
        productId: product.id,
        ...binary,
      });
      if (image.isPrimary) await this.clearPrimary(scope, manager, image);
      const saved = await manager.save(image);
      await this.log(scope, manager, saved, 'CREATED', {
        after: publicImage(saved),
      });
      return publicImage(saved);
    });
  }

  update(
    scope: ProductConfigurationScope,
    id: string,
    fields: ProductImageFieldsDto,
  ) {
    return this.write(scope, async (manager, product) => {
      const image = await this.find(manager, product, id);
      const before = publicImage(image);
      const variantId =
        fields.variantId === undefined ? image.variantId : fields.variantId;
      if (variantId !== before.variantId)
        await this.requireActiveScope(manager, product, variantId);
      Object.assign(image, fields, { variantId });
      if (
        before.variantId === image.variantId &&
        before.name === image.name &&
        before.displayOrder === image.displayOrder &&
        before.isPrimary === image.isPrimary
      )
        return before;
      if (image.isPrimary) await this.clearPrimary(scope, manager, image);
      const saved = await manager.save(image);
      const after = publicImage(saved);
      await this.log(scope, manager, saved, 'UPDATED', { before, after });
      return after;
    });
  }

  remove(scope: ProductConfigurationScope, id: string) {
    return this.write(scope, async (manager, product) => {
      const image = await this.find(manager, product, id);
      const before = publicImage(image);
      image.removedAt = new Date();
      image.isPrimary = false;
      image.content = null;
      image.preview = null;
      await manager.save(image);
      await this.log(scope, manager, image, 'REMOVED', { before });
    });
  }

  private async clearPrimary(
    scope: ProductConfigurationScope,
    manager: EntityManager,
    image: ProductImage,
  ) {
    const previous = await manager.findOneBy(ProductImage, {
      tenantId: image.tenantId,
      productId: image.productId,
      variantId: image.variantId ?? IsNull(),
      removedAt: IsNull(),
      isPrimary: true,
      ...(image.id ? { id: Not(image.id) } : {}),
    });
    if (!previous) return;
    const before = publicImage(previous);
    previous.isPrimary = false;
    await manager.save(previous);
    await this.log(scope, manager, previous, 'UPDATED', {
      before,
      after: publicImage(previous),
    });
  }

  private async requireActiveScope(
    manager: EntityManager,
    product: Product,
    variantId: string | null,
  ) {
    if (!product.isActive)
      throw new BadRequestException(
        'Activa el producto para agregar o mover sus imágenes.',
      );
    if (
      variantId &&
      !(await manager.existsBy(ProductVariant, {
        tenantId: product.tenantId,
        productId: product.id,
        id: variantId,
        isActive: true,
      }))
    )
      throw new BadRequestException(
        'Selecciona una variante activa de este producto.',
      );
  }

  private async find(manager: EntityManager, product: Product, id: string) {
    const image = await manager.findOneBy(ProductImage, {
      tenantId: product.tenantId,
      productId: product.id,
      id,
      removedAt: IsNull(),
    });
    if (!image) throw new NotFoundException('Imagen no encontrada.');
    return image;
  }

  private async product(
    manager: EntityManager,
    scope: ProductConfigurationScope,
    write: boolean,
  ) {
    const tenant = await this.access.requireTenant(
      manager,
      scope.userId,
      scope.tenantId,
      write ? TenantPermission.CATALOGS_MANAGE : TenantPermission.CATALOGS_VIEW,
      write,
    );
    const product = await manager.findOneBy(Product, {
      tenantId: tenant.id,
      id: scope.productId,
    });
    if (!product) throw new NotFoundException('Producto no encontrado.');
    return product;
  }

  private read<T>(
    scope: ProductConfigurationScope,
    operation: (manager: EntityManager, product: Product) => Promise<T>,
  ) {
    return this.database.transaction('REPEATABLE READ', async (manager) =>
      operation(manager, await this.product(manager, scope, false)),
    );
  }

  private write<T>(
    scope: ProductConfigurationScope,
    operation: (manager: EntityManager, product: Product) => Promise<T>,
  ) {
    return this.database.transaction(async (manager) =>
      operation(manager, await this.product(manager, scope, true)),
    );
  }

  private log(
    scope: ProductConfigurationScope,
    manager: EntityManager,
    image: ProductImage,
    action: string,
    metadata: object,
  ) {
    return this.audit.log(
      image.tenantId,
      scope.userId,
      'PRODUCT_IMAGE_' + action,
      'ProductImage',
      image.id,
      { productId: image.productId, ...metadata },
      manager,
      image.productId,
    );
  }
}
