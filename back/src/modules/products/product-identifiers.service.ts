import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In, QueryFailedError } from 'typeorm';
import { CatalogAccessService } from '../catalogs/catalog-access.service';
import { catalogPage } from '../catalogs/catalog-page.dto';
import { AuditService } from '../tenants/audit.service';
import { TenantPermission } from '../tenants/tenant-authorization.service';
import { ConfigurationQueryDto } from './product-configuration.dto';
import type { ProductConfigurationScope } from './product-configuration.service';
import {
  ProductIdentifierKind,
  ProductVariantIdentifier,
} from './product-identifier.entity';
import {
  ApplyProductSkuDto,
  ProductIdentifierFieldsDto,
  ProductSkuPatternDto,
  normalizeSku,
  skuGenerationLimit,
} from './product-identifier.dto';
import { choicesFrom, variantLabel } from './product-variant-queries';
import { Product, ProductVariant } from './product.entity';

type IdentifierRow = {
  variantId: string;
  isActive: boolean;
  isDefault: boolean;
  label: string;
  sku: string | null;
  barcode: string | null;
};

const fromVariants = `
  FROM product_variants variant
  LEFT JOIN LATERAL (
    SELECT ${variantLabel} AS label
    FROM product_variant_choices choice ${choicesFrom}
    WHERE choice."tenantId" = $1 AND choice."productId" = $2 AND choice."variantId" = variant.id
  ) details ON variant."combinationKey" <> ''
  LEFT JOIN product_variant_identifiers sku
    ON sku."tenantId" = $1 AND sku."productId" = $2 AND sku."variantId" = variant.id
    AND sku.kind = 'SKU' AND sku."retiredAt" IS NULL
  LEFT JOIN product_variant_identifiers barcode
    ON barcode."tenantId" = $1 AND barcode."productId" = $2 AND barcode."variantId" = variant.id
    AND barcode.kind = 'BARCODE' AND barcode."retiredAt" IS NULL
  WHERE variant."tenantId" = $1 AND variant."productId" = $2`;

const identifierColumns = `
  variant.id AS "variantId", variant."isActive", variant."combinationKey" = '' AS "isDefault",
  coalesce(details.label, 'Variante predeterminada') AS label, sku.value AS sku, barcode.value AS barcode`;

const slug = (value: string) =>
  normalizeSku(value)
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

@Injectable()
export class ProductIdentifiersService {
  constructor(
    private readonly db: DataSource,
    private readonly access: CatalogAccessService,
    private readonly audit: AuditService,
  ) {}

  list(scope: ProductConfigurationScope, query: ConfigurationQueryDto) {
    return this.withProduct(scope, false, async (manager, product) => {
      const [stats] = await manager.query<
        { active: number; assigned: number; missing: number }[]
      >(
        `
        SELECT count(*) FILTER (WHERE variant."isActive")::int AS active,
          count(*) FILTER (WHERE variant."isActive" AND sku.id IS NOT NULL)::int AS assigned,
          count(*) FILTER (WHERE variant."isActive" AND sku.id IS NULL)::int AS missing
        ${fromVariants}
      `,
        [product.tenantId, product.id],
      );
      const parameters = [
        product.tenantId,
        product.id,
        query.search ?? '',
        query.status ?? '',
        normalizeSku(query.search ?? ''),
      ];
      const filtered = `${fromVariants}
        AND ($3 = '' OR strpos(lower(coalesce(details.label, 'Variante predeterminada')), lower($3)) > 0
          OR strpos(sku.value, nullif($5, '')) > 0 OR strpos(barcode.value, upper($3)) > 0)
        AND ($4 = '' OR variant."isActive" = ($4 = 'active'))`;
      const [{ total }] = await manager.query<{ total: number }[]>(
        `SELECT count(*)::int AS total ${filtered}`,
        parameters,
      );
      const page = catalogPage(query, total);
      const direction = query.sort === '-name' ? 'DESC' : 'ASC';
      const items = await manager.query<IdentifierRow[]>(
        `
        SELECT ${identifierColumns} ${filtered}
        ORDER BY lower(coalesce(details.label, 'Variante predeterminada')) ${direction}, variant.id
        LIMIT $6 OFFSET $7
      `,
        [...parameters, page.pageSize, (page.page - 1) * page.pageSize],
      );
      return { ...page, items, stats };
    });
  }

  update(
    scope: ProductConfigurationScope,
    variantId: string,
    fields: ProductIdentifierFieldsDto,
  ) {
    return this.withProduct(scope, true, async (manager, product) => {
      const variant = await manager.findOneBy(ProductVariant, {
        tenantId: product.tenantId,
        productId: product.id,
        id: variantId,
      });
      if (!variant)
        throw new NotFoundException('Variante no encontrada en este producto.');
      if (!product.isActive || !variant.isActive) {
        throw new ConflictException(
          'Activa el producto y la variante para editar sus identificadores.',
        );
      }
      return this.save(manager, scope.userId, product, variant.id, fields);
    });
  }

  preview(scope: ProductConfigurationScope, fields: ProductSkuPatternDto) {
    return this.withProduct(
      scope,
      false,
      async (manager, product) => {
        if (!product.isActive)
          throw new ConflictException('Activa el producto para generar SKU.');
        const rows = await manager.query<IdentifierRow[]>(
          `
        SELECT ${identifierColumns} ${fromVariants}
          AND variant."isActive" AND sku.id IS NULL
        ORDER BY lower(coalesce(details.label, 'Variante predeterminada')), variant.id
        LIMIT $3
      `,
          [product.tenantId, product.id, skuGenerationLimit + 1],
        );
        const candidates = rows.slice(0, skuGenerationLimit).map((row) => ({
          variantId: row.variantId,
          label: row.label,
          sku: this.generatedSku(product, row, fields),
        }));
        const owners = await this.reservedSkuOwners(
          manager,
          product.tenantId,
          candidates.map(({ sku }) => sku),
        );
        const counts = new Map<string, number>();
        for (const { sku } of candidates)
          counts.set(sku, (counts.get(sku) ?? 0) + 1);
        return {
          items: candidates.map((candidate) => ({
            ...candidate,
            available:
              counts.get(candidate.sku) === 1 &&
              (owners.get(candidate.sku) ?? candidate.variantId) ===
                candidate.variantId,
          })),
          limited: rows.length > skuGenerationLimit,
          limit: skuGenerationLimit,
        };
      },
      true,
    );
  }

  apply(scope: ProductConfigurationScope, fields: ApplyProductSkuDto) {
    return this.withProduct(scope, true, async (manager, product) => {
      if (!product.isActive)
        throw new ConflictException('Activa el producto para generar SKU.');
      const selected = new Map(
        fields.selections.map(({ variantId, sku }) => [
          variantId.toLowerCase(),
          sku,
        ]),
      );
      const rows = await manager.query<IdentifierRow[]>(
        `
        SELECT ${identifierColumns} ${fromVariants}
          AND variant.id = ANY($3::uuid[]) AND variant."isActive"
      `,
        [product.tenantId, product.id, [...selected.keys()]],
      );
      if (rows.length !== selected.size) {
        throw new NotFoundException(
          'Una de las variantes seleccionadas no está disponible en este producto.',
        );
      }
      const owners = await this.reservedSkuOwners(manager, product.tenantId, [
        ...selected.values(),
      ]);
      if (
        new Set(selected.values()).size !== selected.size ||
        rows.some((row) => {
          const sku = selected.get(row.variantId)!;
          return (
            (row.sku !== null && row.sku !== sku) ||
            sku !== this.generatedSku(product, row, fields) ||
            (owners.get(sku) ?? row.variantId) !== row.variantId
          );
        })
      ) {
        throw new ConflictException(
          'La selección cambió o contiene SKU reservados. Actualiza la vista previa.',
        );
      }
      for (const { variantId } of rows) {
        await this.save(manager, scope.userId, product, variantId, {
          sku: selected.get(variantId),
        });
      }
      return { applied: rows.length };
    });
  }

  private generatedSku(
    product: Product,
    row: IdentifierRow,
    pattern: ProductSkuPatternDto,
  ) {
    const prefix = pattern.prefix || slug(product.code) || 'SKU';
    const suffix =
      pattern.format === 'ID'
        ? row.variantId.replaceAll('-', '').toUpperCase()
        : row.isDefault
          ? ''
          : slug(row.label);
    return [prefix, suffix]
      .filter(Boolean)
      .join('-')
      .slice(0, 64)
      .replace(/-+$/, '');
  }

  private async reservedSkuOwners(
    manager: EntityManager,
    tenantId: string,
    values: string[],
  ) {
    const reservations = values.length
      ? await manager.findBy(ProductVariantIdentifier, {
          tenantId,
          kind: ProductIdentifierKind.SKU,
          value: In(values),
        })
      : [];
    return new Map(
      reservations.map(({ value, variantId }) => [value, variantId]),
    );
  }

  private async save(
    manager: EntityManager,
    userId: string,
    product: Product,
    variantId: string,
    fields: ProductIdentifierFieldsDto,
  ) {
    const keys = {
      tenantId: product.tenantId,
      productId: product.id,
      variantId,
    };
    const previous = await manager.query<
      { sku: string | null; barcode: string | null }[]
    >(
      `
      SELECT max(value) FILTER (WHERE kind = 'SKU') AS sku,
        max(value) FILTER (WHERE kind = 'BARCODE') AS barcode
      FROM product_variant_identifiers
      WHERE "tenantId" = $1 AND "productId" = $2 AND "variantId" = $3 AND "retiredAt" IS NULL
    `,
      [product.tenantId, product.id, variantId],
    );
    const [before] = previous;
    const after = {
      sku: fields.sku === undefined ? before.sku : fields.sku || null,
      barcode:
        fields.barcode === undefined ? before.barcode : fields.barcode || null,
    };
    await this.replace(
      manager,
      keys,
      ProductIdentifierKind.SKU,
      before.sku,
      after.sku,
    );
    await this.replace(
      manager,
      keys,
      ProductIdentifierKind.BARCODE,
      before.barcode,
      after.barcode,
    );
    if (before.sku !== after.sku || before.barcode !== after.barcode) {
      await this.audit.log(
        product.tenantId,
        userId,
        'PRODUCT_IDENTIFIERS_UPDATED',
        'ProductVariant',
        variantId,
        {
          productId: product.id,
          before,
          after,
        },
        manager,
        product.id,
      );
    }
    return { variantId, ...after };
  }

  private async replace(
    manager: EntityManager,
    keys: Pick<
      ProductVariantIdentifier,
      'tenantId' | 'productId' | 'variantId'
    >,
    kind: ProductIdentifierKind,
    before: string | null,
    after: string | null,
  ) {
    if (before === after) return;
    if (before)
      await manager.update(
        ProductVariantIdentifier,
        { ...keys, kind, value: before },
        { retiredAt: new Date() },
      );
    if (!after) return;
    const reservation = await manager.findOneBy(ProductVariantIdentifier, {
      tenantId: keys.tenantId,
      kind,
      value: after,
    });
    if (reservation && reservation.variantId !== keys.variantId) {
      throw new ConflictException(
        kind === ProductIdentifierKind.SKU
          ? 'Ese SKU está reservado por otra variante.'
          : 'Ese código de barras está reservado por otra variante.',
      );
    }
    if (reservation) {
      await manager.update(ProductVariantIdentifier, reservation.id, {
        retiredAt: null,
      });
    } else {
      await manager.save(
        manager.create(ProductVariantIdentifier, {
          ...keys,
          kind,
          value: after,
        }),
      );
    }
  }

  private async withProduct<T>(
    scope: ProductConfigurationScope,
    write: boolean,
    run: (manager: EntityManager, product: Product) => Promise<T>,
    preview = false,
  ) {
    try {
      return await this.db.transaction(
        write ? 'READ COMMITTED' : 'REPEATABLE READ',
        async (manager) => {
          const tenant = await this.access.requireTenant(
            manager,
            scope.userId,
            scope.tenantId,
            write || preview
              ? TenantPermission.CATALOGS_MANAGE
              : TenantPermission.CATALOGS_VIEW,
            write,
          );
          const product = await manager.findOneBy(Product, {
            tenantId: tenant.id,
            id: scope.productId,
          });
          if (!product) throw new NotFoundException('Producto no encontrado.');
          return run(manager, product);
        },
      );
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        [
          'UQ_product_identifier_value',
          'UQ_product_identifier_current',
        ].includes(
          (error.driverError as { constraint?: string }).constraint ?? '',
        )
      )
        throw new ConflictException(
          'Uno de los identificadores ya está reservado. Actualiza el listado.',
        );
      throw error;
    }
  }
}
