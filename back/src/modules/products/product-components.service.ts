import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, QueryFailedError } from 'typeorm';
import { CatalogAccessService } from '../catalogs/catalog-access.service';
import { catalogPage } from '../catalogs/catalog-page.dto';
import { UnitOfMeasure } from '../catalogs/unit-of-measure.entity';
import { UnitsOfMeasureService } from '../catalogs/units-of-measure.service';
import { AuditService } from '../tenants/audit.service';
import { TenantPermission } from '../tenants/tenant-authorization.service';
import { ProductComponent } from './product-component.entity';
import {
  CreateProductComponentDto,
  ProductComponentFieldsDto,
} from './product-components.dto';
import { ConfigurationQueryDto } from './product-configuration.dto';
import {
  ProductUnitEquivalence,
  UnitUse,
} from './product-configuration.entity';
import type { ProductConfigurationScope } from './product-configuration.service';
import {
  choicesFrom,
  loadProductVariantLabels,
  variantLabel,
} from './product-variant-queries';
import { Product, ProductType, ProductVariant } from './product.entity';

type Target = Pick<
  ProductComponent,
  'componentProductId' | 'componentVariantId'
>;
type UnitOption = {
  id: string;
  name: string;
  symbol: string;
  equivalenceId: string | null;
  factor: string;
  allowsFractional: boolean;
};

@Injectable()
export class ProductComponentsService {
  constructor(
    private readonly db: DataSource,
    private readonly access: CatalogAccessService,
    private readonly unitCatalog: UnitsOfMeasureService,
    private readonly audit: AuditService,
  ) {}

  list(scope: ProductConfigurationScope, query: ConfigurationQueryDto) {
    return this.withProduct(scope, false, async (manager, kit) => {
      const rows = manager
        .createQueryBuilder(ProductComponent, 'row')
        .innerJoin(
          Product,
          'component',
          'component.id = row."componentProductId" AND component."tenantId" = row."tenantId"',
        )
        .innerJoin(UnitOfMeasure, 'unit', 'unit.id = row."unitId"')
        .where('row."tenantId" = :tenantId AND row."productId" = :kitId', {
          tenantId: kit.tenantId,
          kitId: kit.id,
        });
      const counts = await rows
        .clone()
        .select('count(*)::int', 'total')
        .addSelect('count(*) FILTER (WHERE row."isActive")::int', 'active')
        .getRawOne<{ total: number; active: number }>();
      const { total, active } = counts ?? { total: 0, active: 0 };
      if (query.status)
        rows.andWhere('row."isActive" = :active', {
          active: query.status === 'active',
        });
      if (query.search) {
        rows.andWhere(
          `(strpos(lower(component.name), lower(:search)) > 0
          OR strpos(lower(component.code), lower(:search)) > 0
          OR (row."componentVariantId" IS NOT NULL AND strpos(lower((
            SELECT ${variantLabel} FROM product_variant_choices choice ${choicesFrom}
            WHERE choice."tenantId" = row."tenantId" AND choice."productId" = row."componentProductId"
              AND choice."variantId" = row."componentVariantId"
          )), lower(:search)) > 0))`,
          { search: query.search },
        );
      }
      const page = catalogPage(
        query,
        query.status || query.search ? await rows.getCount() : total,
      );
      const { raw, entities } = await rows
        .addSelect('component.name', 'componentName')
        .addSelect('component.code', 'componentCode')
        .addSelect('unit.name', 'unitName')
        .addSelect('unit.symbol', 'unitSymbol')
        .orderBy(
          'lower(component.name)',
          query.sort === '-name' ? 'DESC' : 'ASC',
        )
        .addOrderBy('row.id', 'ASC')
        .offset((page.page - 1) * page.pageSize)
        .limit(page.pageSize)
        .getRawAndEntities<{
          componentName: string;
          componentCode: string;
          unitName: string;
          unitSymbol: string;
        }>();
      const variantIds = entities.flatMap(({ componentVariantId }) =>
        componentVariantId ? [componentVariantId] : [],
      );
      const labels = variantIds.length
        ? await loadProductVariantLabels(manager, kit.tenantId, variantIds)
        : new Map<string, string>();
      const items = entities.map(
        (
          {
            id,
            componentProductId,
            componentVariantId,
            unitId,
            baseUnitId,
            equivalenceId,
            quantity,
            factor,
            isActive,
          },
          index,
        ) => ({
          id,
          componentProductId,
          componentVariantId,
          unitId,
          baseUnitId,
          equivalenceId,
          quantity,
          factor,
          isActive,
          componentName: raw[index].componentName,
          componentCode: raw[index].componentCode,
          unitName: raw[index].unitName,
          unitSymbol: raw[index].unitSymbol,
          variantLabel: componentVariantId
            ? (labels.get(componentVariantId) ?? 'Variante')
            : null,
        }),
      );
      return {
        ...page,
        items,
        stats: { total, active, inactive: total - active },
      };
    });
  }

  units(scope: ProductConfigurationScope, componentProductId: string) {
    return this.withProduct(scope, false, async (manager, kit) => {
      const component = await this.activeTarget(manager, kit, {
        componentProductId,
        componentVariantId: null,
      });
      return this.availableUnits(manager, component);
    });
  }

  create(scope: ProductConfigurationScope, fields: CreateProductComponentDto) {
    return this.withProduct(scope, true, async (manager, kit) => {
      const target = {
        componentProductId: fields.componentProductId,
        componentVariantId: fields.componentVariantId ?? null,
      };
      const component = await this.activeTarget(manager, kit, target);
      await this.requireAcyclic(manager, kit, component.id);
      const amounts = await this.amounts(manager, component, fields);
      const row = await manager.save(
        manager.create(ProductComponent, {
          ...target,
          ...amounts,
          productId: kit.id,
          tenantId: kit.tenantId,
        }),
      );
      await this.record(manager, scope, row, 'CREATED', null);
      return row;
    });
  }

  edit(
    scope: ProductConfigurationScope,
    id: string,
    fields: ProductComponentFieldsDto,
  ) {
    return this.withProduct(scope, true, async (manager, kit) => {
      const previous = await this.find(manager, kit, id);
      const component = await this.activeTarget(manager, kit, previous);
      const amounts = await this.amounts(manager, component, fields);
      const row = await manager.save(
        manager.create(ProductComponent, { ...previous, ...amounts }),
      );
      await this.record(manager, scope, row, 'UPDATED', previous);
      return row;
    });
  }

  setStatus(scope: ProductConfigurationScope, id: string, isActive: boolean) {
    return this.withProduct(scope, true, async (manager, kit) => {
      const previous = await this.find(manager, kit, id);
      if (previous.isActive === isActive) return previous;
      let row = manager.create(ProductComponent, { ...previous, isActive });
      if (isActive) {
        const component = await this.activeTarget(manager, kit, previous);
        await this.requireAcyclic(manager, kit, component.id);
        row = manager.merge<ProductComponent>(
          ProductComponent,
          row,
          await this.amounts(manager, component, previous),
        );
      }
      row = await manager.save(row);
      await this.record(
        manager,
        scope,
        row,
        isActive ? 'ACTIVATED' : 'DEACTIVATED',
        previous,
      );
      return row;
    });
  }

  private async withProduct<T>(
    scope: ProductConfigurationScope,
    write: boolean,
    operation: (manager: EntityManager, kit: Product) => Promise<T>,
  ) {
    try {
      return await this.db.transaction(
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
          const kit = await manager.findOneBy(Product, {
            tenantId: tenant.id,
            id: scope.productId,
          });
          if (!kit)
            throw new NotFoundException(
              'Producto no encontrado en la empresa activa.',
            );
          return operation(manager, kit);
        },
      );
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { constraint?: string }).constraint ===
          'UQ_product_component_target'
      ) {
        throw new ConflictException(
          'El producto o variante ya existe en el kit. Si está inactivo, actívalo desde la tabla.',
        );
      }
      throw error;
    }
  }

  private async find(manager: EntityManager, kit: Product, id: string) {
    const row = await manager.findOneBy(ProductComponent, {
      id,
      productId: kit.id,
      tenantId: kit.tenantId,
    });
    if (!row)
      throw new NotFoundException('Componente no encontrado en el producto.');
    return row;
  }

  private async activeTarget(
    manager: EntityManager,
    kit: Product,
    target: Target,
  ) {
    if (kit.type !== ProductType.KIT || !kit.isActive) {
      throw new BadRequestException(
        'La composición comercial requiere un kit activo.',
      );
    }
    if (kit.id === target.componentProductId.toLowerCase())
      throw new ConflictException('Un kit no puede incluirse a sí mismo.');
    const component = await manager.findOneBy(Product, {
      tenantId: kit.tenantId,
      id: target.componentProductId,
      isActive: true,
    });
    if (!component)
      throw new BadRequestException(
        'Selecciona un producto activo de tu empresa.',
      );
    if (
      target.componentVariantId &&
      !(await manager.existsBy(ProductVariant, {
        tenantId: kit.tenantId,
        productId: component.id,
        id: target.componentVariantId,
        isActive: true,
      }))
    ) {
      throw new BadRequestException(
        'Selecciona una variante activa del producto indicado.',
      );
    }
    return component;
  }

  private async requireAcyclic(
    manager: EntityManager,
    kit: Product,
    componentId: string,
  ) {
    const cycle = await manager.query<{ exists: boolean }[]>(
      `WITH RECURSIVE descendants(id) AS (
         SELECT $2::uuid
         UNION
         SELECT edge."componentProductId" FROM product_components edge
         JOIN descendants ON descendants.id = edge."productId"
         WHERE edge."tenantId" = $1 AND edge."isActive"
       )
       SELECT EXISTS (SELECT 1 FROM descendants WHERE id = $3) AS "exists"`,
      [kit.tenantId, componentId, kit.id],
    );
    if (cycle[0]?.exists)
      throw new ConflictException('La asociación crearía un ciclo entre kits.');
  }

  private async availableUnits(
    manager: EntityManager,
    component: Product,
    unitId?: string,
  ) {
    const { tenantId, baseUnitId, id } = component;
    const base = await this.unitCatalog.resolveActive(manager, tenantId, {
      id: baseUnitId,
    });
    if (!base) return [];
    const baseOption: UnitOption = {
      id: base.id,
      name: base.name,
      symbol: base.symbol,
      equivalenceId: null,
      factor: '1',
      allowsFractional: true,
    };
    if (unitId?.toLowerCase() === base.id) return [baseOption];
    const alternatives = manager
      .createQueryBuilder(ProductUnitEquivalence, 'equivalence')
      .innerJoin(
        UnitOfMeasure,
        'unit',
        'unit.id = equivalence."unitId" AND unit."isActive" AND (unit.origin = \'STANDARD\' OR unit."tenantId" = :tenantId)',
      )
      .select('unit.id', 'id')
      .addSelect('unit.name', 'name')
      .addSelect('unit.symbol', 'symbol')
      .addSelect('equivalence.id', 'equivalenceId')
      .addSelect('equivalence.factor', 'factor')
      .addSelect('equivalence."allowsFractional"', 'allowsFractional')
      .where(
        'equivalence."tenantId" = :tenantId AND equivalence."productId" = :id',
        { tenantId, id },
      )
      .andWhere(
        'equivalence."baseUnitId" = :baseUnitId AND equivalence."use" = :use AND equivalence."isActive"',
        {
          baseUnitId,
          use: UnitUse.CONSUMPTION,
        },
      )
      .orderBy('lower(unit.name)', 'ASC')
      .addOrderBy('unit.id', 'ASC');
    if (unitId) alternatives.andWhere('unit.id = :unitId', { unitId });
    return [
      ...(unitId ? [] : [baseOption]),
      ...(await alternatives.getRawMany<UnitOption>()),
    ];
  }

  private async amounts(
    manager: EntityManager,
    component: Product,
    fields: ProductComponentFieldsDto,
  ) {
    const [unit] = await this.availableUnits(manager, component, fields.unitId);
    if (!unit)
      throw new BadRequestException(
        'Usa la unidad base activa o una equivalencia activa de Consumo del componente.',
      );
    if (
      !/[1-9]/.test(fields.quantity) ||
      (!unit.allowsFractional && /\.[0-9]*[1-9]/.test(fields.quantity))
    ) {
      throw new BadRequestException(
        'Ingresa una cantidad positiva que respete la configuración de fracciones.',
      );
    }
    return {
      unitId: unit.id,
      baseUnitId: component.baseUnitId,
      equivalenceId: unit.equivalenceId,
      factor: unit.factor,
      quantity: fields.quantity,
    };
  }

  private record(
    manager: EntityManager,
    scope: ProductConfigurationScope,
    after: ProductComponent,
    action: 'CREATED' | 'UPDATED' | 'ACTIVATED' | 'DEACTIVATED',
    before: ProductComponent | null,
  ) {
    return this.audit.log(
      after.tenantId,
      scope.userId,
      'PRODUCT_COMPONENT_' + action,
      ProductComponent.name,
      after.id,
      { productId: after.productId, before, after },
      manager,
      after.productId,
    );
  }
}
