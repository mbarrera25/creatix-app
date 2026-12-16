import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In, Not, QueryFailedError } from 'typeorm';
import { CatalogAccessService } from '../catalogs/catalog-access.service';
import { catalogPage } from '../catalogs/catalog-page.dto';
import { AuditService } from '../tenants/audit.service';
import { TenantPermission } from '../tenants/tenant-authorization.service';
import { ConfigurationQueryDto } from './product-configuration.dto';
import type { ProductConfigurationScope } from './product-configuration.service';
import { Product, ProductVariant } from './product.entity';
import { choicesFrom } from './product-variant-queries';
import {
  VariantCombinationDto,
  generationLimit,
  variantAxisLimit,
} from './product-variant.dto';

type VariantChoice = {
  assignmentId: string;
  attribute: string;
  selectionId: string;
  value: string;
  available: boolean;
};
type VariantAxis = {
  id: string;
  name: string;
  values: { id: string; name: string }[];
};

const available = `a."isActive" AND a.purpose = 'VARIANT' AND master."isActive" AND master."generatesVariants"
  AND permitted."isActive" AND coalesce(option."isActive", color."isActive", false)`;
const combinationKey = (ids: string[]) =>
  ids
    .map((id) => id.toLowerCase())
    .sort()
    .join(':');

@Injectable()
export class ProductVariantsService {
  constructor(
    private readonly db: DataSource,
    private readonly access: CatalogAccessService,
    private readonly audit: AuditService,
  ) {}

  list(scope: ProductConfigurationScope, query: ConfigurationQueryDto) {
    return this.withProduct(scope, false, async (manager, product) => {
      const parameters = [
        product.tenantId,
        product.id,
        query.search ?? '',
        query.status ?? '',
      ];
      const from = `
        FROM product_variants variant
        LEFT JOIN LATERAL (
          SELECT jsonb_agg(jsonb_build_object(
            'assignmentId', a.id, 'attribute', master.name, 'selectionId', permitted.id,
            'value', coalesce(option.name, color.name), 'available', ${available}
          ) ORDER BY lower(master.name), a.id) AS choices,
          string_agg(concat(master.name, ' ', coalesce(option.name, color.name)), ' ' ORDER BY lower(master.name), a.id) AS search,
          string_agg(coalesce(option.name, color.name), ' / ' ORDER BY lower(master.name), a.id) AS label
          FROM product_variant_choices choice ${choicesFrom}
          WHERE choice."tenantId" = $1 AND choice."productId" = $2 AND choice."variantId" = variant.id
        ) details ON variant."combinationKey" <> ''
        WHERE variant."tenantId" = $1 AND variant."productId" = $2
          AND ($3 = '' OR strpos(lower(coalesce(details.search, 'Variante predeterminada')), lower($3)) > 0)
          AND ($4 = '' OR variant."isActive" = ($4 = 'active'))`;
      const [{ total }] = await manager.query<{ total: number }[]>(
        `SELECT count(*)::int AS total ${from}`,
        parameters,
      );
      const page = catalogPage(query, total);
      const direction = query.sort === '-name' ? 'DESC' : 'ASC';
      const items = await manager.query<
        (ProductVariant & {
          choices: VariantChoice[];
          label: string;
          isDefault: boolean;
        })[]
      >(
        `
        SELECT variant.*, coalesce(details.choices, '[]'::jsonb) AS choices,
          coalesce(details.label, 'Variante predeterminada') AS label, variant."combinationKey" = '' AS "isDefault"
        ${from}
        ORDER BY (variant."combinationKey" <> ''), lower(details.label) ${direction}, variant.id
        LIMIT $5 OFFSET $6
      `,
        [...parameters, page.pageSize, (page.page - 1) * page.pageSize],
      );
      const [{ count }] = await manager.query<{ count: number }[]>(
        `
        SELECT count(*)::int AS count FROM product_variants
        WHERE "tenantId" = $1 AND "productId" = $2 AND "combinationKey" <> '' AND "isActive"
      `,
        parameters.slice(0, 2),
      );
      return { ...page, items, mode: count ? 'EXPLICIT' : 'SIMPLE' };
    });
  }

  options(scope: ProductConfigurationScope) {
    return this.withProduct(scope, false, (manager, product) =>
      this.axes(manager, product),
    );
  }

  preview(scope: ProductConfigurationScope) {
    return this.withProduct(scope, false, async (manager, product) => {
      const axes = await this.axes(manager, product);
      const limit = generationLimit;
      if (axes.length > variantAxisLimit)
        throw new BadRequestException(
          `Configura un máximo de ${variantAxisLimit} atributos de variantes.`,
        );
      if (!axes.length || axes.some(({ values }) => !values.length)) {
        return { combinations: [], total: 0, existing: 0, limit };
      }
      let total = 1;
      for (const axis of axes) {
        total *= axis.values.length;
        if (total > limit) {
          throw new BadRequestException(
            `La configuración supera ${limit} combinaciones. Usa Nueva variante para agregarlas manualmente.`,
          );
        }
      }
      const all = axes.reduce<{ selectionIds: string[]; label: string }[]>(
        (rows, axis) =>
          rows.flatMap((row) =>
            axis.values.map((value) => ({
              selectionIds: [...row.selectionIds, value.id],
              label: row.label ? row.label + ' / ' + value.name : value.name,
            })),
          ),
        [{ selectionIds: [], label: '' }],
      );
      const keys = all.map(({ selectionIds }) => combinationKey(selectionIds));
      const existing = new Set(
        (
          await manager.findBy(ProductVariant, {
            tenantId: product.tenantId,
            productId: product.id,
            combinationKey: In(keys),
          })
        ).map((variant) => variant.combinationKey),
      );
      return {
        combinations: all.filter((_, index) => !existing.has(keys[index])),
        total,
        existing: existing.size,
        limit,
      };
    });
  }

  async create(
    scope: ProductConfigurationScope,
    combinations: VariantCombinationDto[],
  ) {
    try {
      return await this.withProduct(scope, true, async (manager, product) => {
        const axes = await this.axes(manager, product);
        const entries = combinations.map(({ selectionIds }) => ({
          key: combinationKey(selectionIds),
          choices: this.validateCombination(axes, selectionIds),
        }));
        const keys = entries.map(({ key }) => key);
        if (
          new Set(keys).size !== keys.length ||
          (await manager.existsBy(ProductVariant, {
            tenantId: product.tenantId,
            productId: product.id,
            combinationKey: In(keys),
          }))
        ) {
          throw new ConflictException(
            'Una de las combinaciones ya existe. Actualiza la lista y vuelve a elegir.',
          );
        }

        const saved: ProductVariant[] = [];
        for (const { key, choices } of entries) {
          const variant = await manager.save(
            manager.create(ProductVariant, {
              tenantId: product.tenantId,
              productId: product.id,
              combinationKey: key,
            }),
          );
          await manager.query(
            `
            INSERT INTO product_variant_choices ("tenantId", "productId", "variantId", "assignmentId", "selectionId")
            SELECT $1, $2, $3, pair.assignment, pair.selection
            FROM unnest($4::uuid[], $5::uuid[]) AS pair(assignment, selection)
          `,
            [
              product.tenantId,
              product.id,
              variant.id,
              choices.map((choice) => choice.assignmentId),
              choices.map((choice) => choice.selectionId),
            ],
          );
          saved.push(variant);
        }
        await this.audit.log(
          product.tenantId,
          scope.userId,
          'PRODUCT_VARIANTS_CREATED',
          'Product',
          product.id,
          {
            variants: saved.map(({ id, combinationKey }) => ({
              id,
              combinationKey,
            })),
          },
          manager,
          product.id,
        );
        await this.syncDefault(manager, scope, product);
        return saved;
      });
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { constraint?: string }).constraint ===
          'UQ_product_variants_combination'
      ) {
        throw new ConflictException(
          'Una de las combinaciones ya existe. Actualiza la lista y vuelve a elegir.',
        );
      }
      throw error;
    }
  }

  setStatus(scope: ProductConfigurationScope, id: string, isActive: boolean) {
    return this.withProduct(scope, true, async (manager, product) => {
      const row = await manager.findOneBy(ProductVariant, {
        tenantId: product.tenantId,
        productId: product.id,
        id,
      });
      if (!row)
        throw new NotFoundException('Variante no encontrada en este producto.');
      if (!row.combinationKey)
        throw new BadRequestException(
          'El estado de la variante predeterminada se ajusta automáticamente.',
        );
      if (row.isActive === isActive) return row;
      if (isActive) {
        const choices = await manager.query<{ selectionId: string }[]>(
          `
          SELECT "selectionId" FROM product_variant_choices WHERE "tenantId" = $1 AND "productId" = $2 AND "variantId" = $3
        `,
          [product.tenantId, product.id, id],
        );
        this.validateCombination(
          await this.axes(manager, product),
          choices.map(({ selectionId }) => selectionId),
        );
      }
      const before = row.isActive;
      row.isActive = isActive;
      await manager.save(row);
      await this.audit.log(
        product.tenantId,
        scope.userId,
        isActive ? 'PRODUCT_VARIANT_ACTIVATED' : 'PRODUCT_VARIANT_DEACTIVATED',
        'ProductVariant',
        id,
        { productId: product.id, before, after: isActive },
        manager,
        product.id,
      );
      await this.syncDefault(manager, scope, product);
      return row;
    });
  }

  private async axes(
    manager: EntityManager,
    product: Product,
  ): Promise<VariantAxis[]> {
    return manager.query<VariantAxis[]>(
      `
      SELECT a.id, master.name,
        coalesce(jsonb_agg(jsonb_build_object('id', permitted.id, 'name', coalesce(option.name, color.name))
          ORDER BY lower(coalesce(option.name, color.name)), permitted.id)
          FILTER (WHERE master."isActive" AND master."generatesVariants" AND permitted."isActive"
            AND coalesce(option."isActive", color."isActive", false)), '[]'::jsonb) AS values
      FROM product_attribute_assignments a
      JOIN product_attributes master ON master."tenantId" = a."tenantId" AND master.id = a."attributeId"
      LEFT JOIN product_attribute_assignment_values permitted ON permitted."tenantId" = a."tenantId" AND permitted."assignmentId" = a.id
      LEFT JOIN product_attribute_values option ON option."tenantId" = a."tenantId" AND option."attributeId" = a."attributeId"
        AND option.id = permitted."attributeValueId"
      LEFT JOIN product_colors color ON color."tenantId" = a."tenantId" AND color.id = permitted."colorId"
      WHERE a."tenantId" = $1 AND a."productId" = $2 AND a.purpose = 'VARIANT' AND a."isActive"
      GROUP BY a.id, master.name ORDER BY lower(master.name), a.id
    `,
      [product.tenantId, product.id],
    );
  }

  private validateCombination(axes: VariantAxis[], selectionIds: string[]) {
    if (
      !axes.length ||
      axes.length > variantAxisLimit ||
      axes.length !== selectionIds.length
    ) {
      throw new BadRequestException(
        `Selecciona un valor activo por cada atributo de variantes (máximo ${variantAxisLimit}).`,
      );
    }
    const selection = new Set(selectionIds.map((id) => id.toLowerCase()));
    return axes.map((axis) => {
      const matches = axis.values.filter(({ id }) => selection.has(id));
      if (matches.length !== 1)
        throw new BadRequestException(
          'Cada atributo debe tener exactamente un valor permitido y activo.',
        );
      return { assignmentId: axis.id, selectionId: matches[0].id };
    });
  }

  private async syncDefault(
    manager: EntityManager,
    scope: ProductConfigurationScope,
    product: Product,
  ) {
    const where = { tenantId: product.tenantId, productId: product.id };
    const isActive = !(await manager.existsBy(ProductVariant, {
      ...where,
      combinationKey: Not(''),
      isActive: true,
    }));
    const row = await manager.findOneByOrFail(ProductVariant, {
      ...where,
      combinationKey: '',
    });
    if (row.isActive === isActive) return;
    await manager.update(ProductVariant, row.id, { isActive });
    await this.audit.log(
      product.tenantId,
      scope.userId,
      'PRODUCT_VARIANT_MODE_CHANGED',
      'Product',
      product.id,
      { mode: isActive ? 'SIMPLE' : 'EXPLICIT', defaultVariantId: row.id },
      manager,
      product.id,
    );
  }

  private withProduct<T>(
    scope: ProductConfigurationScope,
    write: boolean,
    run: (manager: EntityManager, product: Product) => Promise<T>,
  ) {
    return this.db.transaction(
      write ? 'READ COMMITTED' : 'REPEATABLE READ',
      async (manager) => {
        const tenant = await this.access.requireTenant(
          manager,
          scope.userId,
          scope.tenantId,
          write
            ? TenantPermission.CATALOGS_MANAGE
            : TenantPermission.CATALOGS_VIEW,
          write,
        );
        const product = await manager.findOneBy(Product, {
          id: scope.productId,
          tenantId: tenant.id,
        });
        if (!product) throw new NotFoundException('Producto no encontrado.');
        return run(manager, product);
      },
    );
  }
}
