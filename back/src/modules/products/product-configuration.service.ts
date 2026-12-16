import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DataSource,
  EntityManager,
  EntityTarget,
  In,
  IsNull,
  QueryFailedError,
} from 'typeorm';
import { CatalogAccessService } from '../catalogs/catalog-access.service';
import { catalogPage } from '../catalogs/catalog-page.dto';
import { CustomizationLocation } from '../catalogs/customization-location.entity';
import { PersonalizationTechnique } from '../catalogs/personalization-technique.entity';
import {
  ProductAttribute,
  ProductAttributeType,
} from '../catalogs/product-attribute.entity';
import { ProductAttributeValue } from '../catalogs/product-attribute-value.entity';
import { ProductColor } from '../catalogs/product-color.entity';
import {
  UnitDimension,
  UnitOfMeasure,
  UnitOrigin,
} from '../catalogs/unit-of-measure.entity';
import { AuditService } from '../tenants/audit.service';
import { TenantPermission } from '../tenants/tenant-authorization.service';
import {
  AttributeAssignmentFieldsDto,
  ConfigurationQueryDto,
  ConfigurationSection,
  CreateAttributeAssignmentDto,
  CreateUnitEquivalenceDto,
  CustomizationFieldsDto,
  CustomizationDimensionsDto,
  UnitEquivalenceFieldsDto,
  exactDecimalPattern,
} from './product-configuration.dto';
import {
  AttributePurpose,
  EquivalenceKind,
  ProductAttributeAssignment,
  ProductAttributeAssignmentValue,
  ProductConfiguration,
  ProductCustomization,
  ProductUnitEquivalence,
} from './product-configuration.entity';
import { Product, ProductVariant } from './product.entity';

export interface ProductConfigurationScope {
  userId: string;
  tenantId?: string;
  productId: string;
}

const sectionDefinitions = {
  [ConfigurationSection.ATTRIBUTES]: {
    entity: ProductAttributeAssignment,
    audit: 'PRODUCT_ATTRIBUTE_ASSIGNMENT',
    label: 'atributo',
  },
  [ConfigurationSection.CUSTOMIZATIONS]: {
    entity: ProductCustomization,
    audit: 'PRODUCT_CUSTOMIZATION',
    label: 'par de ubicación y técnica',
  },
  [ConfigurationSection.DIMENSIONS]: {
    entity: ProductCustomization,
    audit: 'PRODUCT_CUSTOMIZATION_DIMENSIONS',
    label: 'conjunto de dimensiones',
  },
  [ConfigurationSection.UNITS]: {
    entity: ProductUnitEquivalence,
    audit: 'PRODUCT_UNIT_EQUIVALENCE',
    label: 'equivalencia de unidad y uso',
  },
};

const valueModes = {
  [ProductAttributeType.SELECT]: 'selection',
  [ProductAttributeType.COLOR]: 'color',
};
const dimensionFields = [
  'minWidth',
  'maxWidth',
  'minHeight',
  'maxHeight',
] as const;

@Injectable()
export class ProductConfigurationService {
  constructor(
    private readonly db: DataSource,
    private readonly access: CatalogAccessService,
    private readonly audit: AuditService,
  ) {}

  list(
    scope: ProductConfigurationScope,
    section: ConfigurationSection,
    query: ConfigurationQueryDto,
  ) {
    return this.read(scope, async (manager, product) => {
      const rows = manager
        .createQueryBuilder<ProductConfiguration>(
          sectionDefinitions[section].entity,
          'setting',
        )
        .where(
          'setting."tenantId" = :tenantId AND setting."productId" = :productId',
          {
            tenantId: product.tenantId,
            productId: product.id,
          },
        );
      let name: string;
      switch (section) {
        case ConfigurationSection.ATTRIBUTES:
          rows.innerJoin(
            ProductAttribute,
            'master',
            'master.id = setting."attributeId" AND master."tenantId" = setting."tenantId"',
          );
          name = 'master.name';
          break;
        case ConfigurationSection.CUSTOMIZATIONS:
        case ConfigurationSection.DIMENSIONS:
          rows
            .innerJoin(
              CustomizationLocation,
              'location',
              'location.id = setting."locationId" AND location."tenantId" = setting."tenantId"',
            )
            .innerJoin(
              PersonalizationTechnique,
              'technique',
              'technique.id = setting."techniqueId" AND technique."tenantId" = setting."tenantId"',
            );
          name =
            section === ConfigurationSection.DIMENSIONS
              ? "location.name || ' ' || technique.name || ' ' || coalesce(setting.\"dimensionNotes\", '')"
              : "location.name || ' ' || technique.name";
          break;
        case ConfigurationSection.UNITS:
          rows
            .innerJoin(UnitOfMeasure, 'unit', 'unit.id = setting."unitId"')
            .innerJoin(UnitOfMeasure, 'base', 'base.id = setting."baseUnitId"');
          name = "unit.name || ' ' || base.name || ' ' || unit.symbol";
      }
      if (query.search)
        rows.andWhere(`strpos(lower(${name}), lower(:search)) > 0`, {
          search: query.search,
        });
      if (query.status)
        rows.andWhere('setting."isActive" = :isActive', {
          isActive: query.status === 'active',
        });
      const page = catalogPage(query, await rows.getCount());
      const direction = query.sort === '-name' ? 'DESC' : 'ASC';
      const records = await rows
        .orderBy(`lower(${name})`, direction)
        .addOrderBy('setting.id', direction)
        .offset((page.page - 1) * page.pageSize)
        .limit(page.pageSize)
        .getMany();
      return {
        ...page,
        items: await this.describe(manager, product, section, records),
      };
    });
  }

  options(scope: ProductConfigurationScope, section: ConfigurationSection) {
    return this.read(scope, async (manager, product) => {
      const tenantId = product.tenantId;
      const where = { tenantId, isActive: true };
      const order = { name: 'ASC', id: 'ASC' } as const;
      switch (section) {
        case ConfigurationSection.DIMENSIONS:
          return {
            units: await manager.find(UnitOfMeasure, {
              where: [
                {
                  origin: UnitOrigin.STANDARD,
                  tenantId: IsNull(),
                  isActive: true,
                  dimension: UnitDimension.LENGTH,
                },
                {
                  origin: UnitOrigin.COMPANY,
                  ...where,
                  dimension: UnitDimension.LENGTH,
                },
              ],
              order,
            }),
          };
        case ConfigurationSection.ATTRIBUTES:
          return {
            attributes: await manager.find(ProductAttribute, { where, order }),
          };
        case ConfigurationSection.CUSTOMIZATIONS:
          return {
            locations: await manager.find(CustomizationLocation, {
              where,
              order,
            }),
            techniques: await manager.find(PersonalizationTechnique, {
              where,
              order,
            }),
          };
        case ConfigurationSection.UNITS:
          return {
            baseUnit: await this.unit(manager, product, product.baseUnitId),
            units: await manager.find(UnitOfMeasure, {
              where: [
                {
                  origin: UnitOrigin.STANDARD,
                  tenantId: IsNull(),
                  isActive: true,
                },
                { origin: UnitOrigin.COMPANY, ...where },
              ],
              order,
            }),
          };
      }
    });
  }

  attributeValues(scope: ProductConfigurationScope, attributeId: string) {
    return this.read(scope, async (manager, product) => {
      const tenantId = product.tenantId;
      const master = await this.requireRecord(manager, ProductAttribute, {
        id: attributeId,
        tenantId,
      });
      if (master.type === ProductAttributeType.SELECT) {
        return manager.find(ProductAttributeValue, {
          where: { tenantId, attributeId, isActive: true },
          order: { displayOrder: 'ASC', name: 'ASC', id: 'ASC' },
        });
      }
      if (master.type === ProductAttributeType.COLOR) {
        return manager.find(ProductColor, {
          where: { tenantId, isActive: true },
          order: { name: 'ASC', id: 'ASC' },
        });
      }
      return [];
    });
  }

  saveAttribute(
    scope: ProductConfigurationScope,
    fields: CreateAttributeAssignmentDto | AttributeAssignmentFieldsDto,
    id?: string,
  ) {
    return this.mutate(
      scope,
      ConfigurationSection.ATTRIBUTES,
      async (manager, product) => {
        const keys = { tenantId: product.tenantId, productId: product.id };
        const previous = id
          ? await this.requireRecord(manager, ProductAttributeAssignment, {
              ...keys,
              id,
            })
          : null;
        const attributeId =
          previous?.attributeId ??
          (fields as CreateAttributeAssignmentDto).attributeId;
        const master = await this.requireRecord(manager, ProductAttribute, {
          tenantId: keys.tenantId,
          id: attributeId,
        });
        if (!previous && !master.isActive)
          throw new BadRequestException('Selecciona un atributo activo.');
        if (
          !previous &&
          (await manager.existsBy(ProductAttributeAssignment, {
            ...keys,
            attributeId,
          }))
        ) {
          throw new ConflictException(
            'Este atributo ya está configurado en el producto.',
          );
        }
        const existingValues = previous
          ? await manager.findBy(ProductAttributeAssignmentValue, {
              tenantId: keys.tenantId,
              assignmentId: previous.id,
            })
          : [];
        const previousSelection = existingValues
          .filter((value) => value.isActive)
          .map((value) => this.valueId(value));
        const selected = fields.valueIds ?? previousSelection;
        const freeValue =
          fields.freeValue === undefined
            ? (previous?.freeValue ?? null)
            : fields.freeValue?.trim() || null;
        const variant = fields.purpose === AttributePurpose.VARIANT;
        const mode = valueModes[master.type as keyof typeof valueModes];
        if (
          variant &&
          (!mode || !master.generatesVariants || !selected.length)
        ) {
          throw new BadRequestException(
            'Para generar variantes, elige un atributo de Selección o Color habilitado y agrega valores.',
          );
        }
        if ((mode && freeValue) || (!mode && selected.length)) {
          throw new BadRequestException(
            'Los valores no corresponden al tipo de atributo.',
          );
        }
        this.validateFreeValue(master, freeValue);
        const addsValues = selected.some(
          (valueId) => !previousSelection.includes(valueId),
        );
        const changesPurpose = previous && previous.purpose !== fields.purpose;
        const changesVariant =
          (variant && (!previous || changesPurpose)) ||
          (previous?.purpose === AttributePurpose.VARIANT &&
            (changesPurpose ||
              previousSelection.some(
                (valueId) => !selected.includes(valueId),
              )));
        if (changesVariant)
          await this.requireNoExplicitVariants(manager, product);
        if (
          !master.isActive &&
          (addsValues || changesPurpose || freeValue !== previous?.freeValue)
        ) {
          throw new BadRequestException(
            'Activa primero el atributo maestro para cambiar su configuración.',
          );
        }
        for (const valueId of selected.filter(
          (valueId) => !previousSelection.includes(valueId),
        )) {
          await this.requireActiveAttributeValue(manager, master, valueId);
        }

        const row = await manager.save(
          manager.create(ProductAttributeAssignment, {
            ...keys,
            ...previous,
            attributeId,
            purpose: fields.purpose,
            freeValue,
            attributeDefinition:
              master.type + ':' + (master.unitOfMeasureId ?? master.unit ?? ''),
          }),
        );
        const previousById = new Map(
          existingValues.map((value) => [this.valueId(value), value]),
        );
        for (const value of existingValues) {
          const active = selected.includes(this.valueId(value));
          if (value.isActive !== active)
            await manager.update(ProductAttributeAssignmentValue, value.id, {
              isActive: active,
            });
        }
        for (const valueId of selected.filter(
          (valueId) => !previousById.has(valueId),
        )) {
          await manager.insert(ProductAttributeAssignmentValue, {
            tenantId: keys.tenantId,
            attributeId,
            assignmentId: row.id,
            attributeValueId: mode === 'selection' ? valueId : null,
            colorId: mode === 'color' ? valueId : null,
          });
        }
        await this.record(
          manager,
          scope,
          ConfigurationSection.ATTRIBUTES,
          row,
          previous,
          {
            beforeValues: previousSelection,
            afterValues: selected,
          },
        );
        return row;
      },
    );
  }

  saveCustomization(
    scope: ProductConfigurationScope,
    fields: CustomizationFieldsDto,
    id?: string,
  ) {
    return this.mutate(
      scope,
      ConfigurationSection.CUSTOMIZATIONS,
      async (manager, product) => {
        const keys = { tenantId: product.tenantId, productId: product.id };
        const previous = id
          ? await this.requireRecord(manager, ProductCustomization, {
              ...keys,
              id,
            })
          : null;
        if (
          previous?.locationId === fields.locationId &&
          previous.techniqueId === fields.techniqueId
        )
          return previous;
        if (
          await manager.existsBy(ProductCustomization, { ...keys, ...fields })
        ) {
          throw new ConflictException(
            'Este par ya existe en el producto. Puedes reactivarlo desde su fila.',
          );
        }
        await this.requireActivePair(manager, product, fields);
        if (previous?.isActive) {
          const retired = await manager.save(
            Object.assign(manager.create(ProductCustomization, previous), {
              isActive: false,
            }),
          );
          await this.record(
            manager,
            scope,
            ConfigurationSection.CUSTOMIZATIONS,
            retired,
            previous,
          );
        }
        const row = await manager.save(
          manager.create(ProductCustomization, { ...keys, ...fields }),
        );
        await this.record(
          manager,
          scope,
          ConfigurationSection.CUSTOMIZATIONS,
          row,
          null,
          { replacesId: previous?.id },
        );
        return row;
      },
    );
  }

  saveUnit(
    scope: ProductConfigurationScope,
    fields: CreateUnitEquivalenceDto | UnitEquivalenceFieldsDto,
    id?: string,
  ) {
    return this.mutate(
      scope,
      ConfigurationSection.UNITS,
      async (manager, product) => {
        const keys = { tenantId: product.tenantId, productId: product.id };
        const previous = id
          ? await this.requireRecord(manager, ProductUnitEquivalence, {
              ...keys,
              id,
            })
          : null;
        const { unitId, use } =
          previous ?? (fields as CreateUnitEquivalenceDto);
        const baseUnitId = previous?.baseUnitId ?? product.baseUnitId;
        if (unitId === baseUnitId)
          throw new BadRequestException(
            'Selecciona una unidad distinta de la unidad base.',
          );
        const base = await this.unit(manager, product, baseUnitId);
        const alternative = await this.unit(manager, product, unitId);
        if (!previous && (!base.isActive || !alternative.isActive)) {
          throw new BadRequestException(
            'Selecciona unidades activas para crear la equivalencia.',
          );
        }
        if (
          !previous &&
          (await manager.existsBy(ProductUnitEquivalence, {
            ...keys,
            baseUnitId,
            unitId,
            use,
          }))
        ) {
          throw new ConflictException(
            'Ya existe esta equivalencia para la unidad base, la alternativa y el uso.',
          );
        }

        const factor =
          fields.kind === EquivalenceKind.DIMENSIONAL
            ? this.dimensionalFactor(alternative, base)
            : fields.factor;
        if (
          !factor ||
          !exactDecimalPattern.test(factor) ||
          !/[1-9]/.test(factor)
        ) {
          throw new BadRequestException(
            'Ingresa un factor positivo de hasta 18 enteros y 12 decimales.',
          );
        }
        const row = await manager.save(
          manager.create(ProductUnitEquivalence, {
            ...keys,
            ...previous,
            baseUnitId,
            unitId,
            use,
            factor,
            kind: fields.kind,
            allowsFractional: fields.allowsFractional,
          }),
        );
        await this.record(
          manager,
          scope,
          ConfigurationSection.UNITS,
          row,
          previous,
        );
        return row;
      },
    );
  }

  preview(scope: ProductConfigurationScope, id: string, quantity: string) {
    return this.read(scope, async (manager, product) => {
      const row = await this.requireRecord(manager, ProductUnitEquivalence, {
        tenantId: product.tenantId,
        productId: product.id,
        id,
      });
      if (
        !product.isActive ||
        !row.isActive ||
        !(await this.unit(manager, product, row.unitId)).isActive ||
        !(await this.unit(manager, product, row.baseUnitId)).isActive
      ) {
        throw new BadRequestException(
          'La equivalencia y sus unidades deben estar activas.',
        );
      }
      const units = this.scaled(quantity);
      if (
        units <= 0n ||
        (!row.allowsFractional && units % 1000000000000n !== 0n)
      ) {
        throw new BadRequestException(
          'Ingresa una cantidad positiva que respete la configuración de fracciones.',
        );
      }
      return {
        baseQuantity: this.formatDecimal(units * this.scaled(row.factor), 24),
      };
    });
  }

  saveDimensions(
    scope: ProductConfigurationScope,
    id: string,
    fields: CustomizationDimensionsDto,
  ) {
    return this.mutate(
      scope,
      ConfigurationSection.DIMENSIONS,
      async (manager, product) => {
        const previous = await this.requireRecord(
          manager,
          ProductCustomization,
          {
            tenantId: product.tenantId,
            productId: product.id,
            id,
          },
        );
        if (!previous.isActive)
          throw new BadRequestException(
            'Activa la asociación de personalización antes de editar sus dimensiones.',
          );
        const row = manager.merge<ProductCustomization>(
          ProductCustomization,
          manager.create(ProductCustomization, previous),
          fields,
        );
        if (fields.dimensionNotes !== undefined)
          row.dimensionNotes = fields.dimensionNotes?.trim() || null;
        for (const field of dimensionFields) {
          if (row[field] !== null) {
            if (this.scaled(row[field]) <= 0n)
              throw new BadRequestException('Los límites deben ser positivos.');
            row[field] = this.formatDecimal(this.scaled(row[field]), 12);
          }
        }
        for (const [min, max] of [
          [row.minWidth, row.maxWidth],
          [row.minHeight, row.maxHeight],
        ]) {
          if (
            min !== null &&
            max !== null &&
            this.scaled(min) > this.scaled(max)
          ) {
            throw new BadRequestException(
              'El mínimo debe ser menor o igual al máximo.',
            );
          }
        }
        const hasBounds = dimensionFields.some((field) => row[field] !== null);
        if (hasBounds && !row.dimensionUnitId)
          throw new BadRequestException(
            'Selecciona una unidad de longitud para los límites.',
          );
        const boundsChanged = dimensionFields.some((field) => {
          const before = previous[field];
          const after = row[field];
          return before === null || after === null
            ? before !== after
            : this.scaled(before) !== this.scaled(after);
        });
        const unitChanged = previous.dimensionUnitId !== row.dimensionUnitId;
        if (row.dimensionUnitId && (boundsChanged || unitChanged)) {
          const unit = await this.unit(manager, product, row.dimensionUnitId);
          if (!unit.isActive || unit.dimension !== UnitDimension.LENGTH) {
            throw new BadRequestException(
              'Selecciona una unidad de longitud activa.',
            );
          }
        }
        if (
          !boundsChanged &&
          !unitChanged &&
          previous.dimensionNotes === row.dimensionNotes
        )
          return previous;
        await manager.save(row);
        await this.record(
          manager,
          scope,
          ConfigurationSection.DIMENSIONS,
          row,
          previous,
        );
        return row;
      },
    );
  }

  setStatus(
    scope: ProductConfigurationScope,
    section: ConfigurationSection,
    id: string,
    isActive: boolean,
  ) {
    if (section === ConfigurationSection.DIMENSIONS) {
      throw new BadRequestException(
        'El estado se gestiona desde la asociación de personalización.',
      );
    }
    return this.mutate(scope, section, async (manager, product) => {
      const entity = sectionDefinitions[section].entity;
      const previous = await this.requireRecord(manager, entity, {
        tenantId: product.tenantId,
        productId: product.id,
        id,
      });
      if (previous.isActive === isActive) return previous;
      if (isActive)
        await this.validateActivation(manager, product, section, previous);
      if (
        !isActive &&
        section === ConfigurationSection.ATTRIBUTES &&
        'purpose' in previous &&
        previous.purpose === AttributePurpose.VARIANT
      ) {
        await this.requireNoExplicitVariants(manager, product);
      }
      const row = await manager.save(
        manager.create(entity as EntityTarget<ProductConfiguration>, {
          ...previous,
          isActive,
        }),
      );
      await this.record(manager, scope, section, row, previous);
      return row;
    });
  }

  private async validateActivation(
    manager: EntityManager,
    product: Product,
    section: ConfigurationSection,
    row: ProductConfiguration,
  ) {
    if (section === ConfigurationSection.CUSTOMIZATIONS) {
      return this.requireActivePair(
        manager,
        product,
        row as ProductCustomization,
      );
    }
    if (section === ConfigurationSection.UNITS) {
      const equivalence = row as ProductUnitEquivalence;
      if (
        product.baseUnitId !== equivalence.baseUnitId ||
        !(await this.unit(manager, product, equivalence.unitId)).isActive ||
        !(await this.unit(manager, product, equivalence.baseUnitId)).isActive
      ) {
        throw new BadRequestException(
          'La equivalencia debe usar la unidad base actual y unidades activas.',
        );
      }
      return;
    }
    const assignment = row as ProductAttributeAssignment;
    const master = await this.requireRecord(manager, ProductAttribute, {
      tenantId: product.tenantId,
      id: assignment.attributeId,
    });
    if (
      !master.isActive ||
      (assignment.purpose === AttributePurpose.VARIANT &&
        !master.generatesVariants)
    ) {
      throw new BadRequestException(
        'El atributo maestro no está disponible para esta finalidad.',
      );
    }
    if (assignment.purpose === AttributePurpose.VARIANT)
      await this.requireNoExplicitVariants(manager, product);
    const values = await manager.findBy(ProductAttributeAssignmentValue, {
      tenantId: product.tenantId,
      assignmentId: row.id,
      isActive: true,
    });
    for (const value of values)
      await this.requireActiveAttributeValue(
        manager,
        master,
        this.valueId(value),
      );
  }

  private async describe(
    manager: EntityManager,
    product: Product,
    section: ConfigurationSection,
    rows: ProductConfiguration[],
  ) {
    const tenantId = product.tenantId;
    if (!rows.length) return [];
    const index = <T extends { id: string }>(items: T[]) =>
      new Map(items.map((item) => [item.id, item]));
    if (
      section === ConfigurationSection.CUSTOMIZATIONS ||
      section === ConfigurationSection.DIMENSIONS
    ) {
      const entries = rows as ProductCustomization[];
      const locations = index(
        await manager.findBy(CustomizationLocation, {
          tenantId,
          id: In(entries.map((item) => item.locationId)),
        }),
      );
      const techniques = index(
        await manager.findBy(PersonalizationTechnique, {
          tenantId,
          id: In(entries.map((item) => item.techniqueId)),
        }),
      );
      const unitIds = In(entries.flatMap((row) => row.dimensionUnitId ?? []));
      const units =
        section === ConfigurationSection.DIMENSIONS
          ? index(
              await manager.findBy(UnitOfMeasure, [
                {
                  id: unitIds,
                  origin: UnitOrigin.STANDARD,
                  tenantId: IsNull(),
                },
                { id: unitIds, origin: UnitOrigin.COMPANY, tenantId },
              ]),
            )
          : undefined;
      return entries.map((row) => ({
        ...row,
        location: locations.get(row.locationId),
        technique: techniques.get(row.techniqueId),
        dimensionUnit: row.dimensionUnitId
          ? units?.get(row.dimensionUnitId)
          : null,
      }));
    }
    if (section === ConfigurationSection.UNITS) {
      const entries = rows as ProductUnitEquivalence[];
      const id = In(entries.flatMap((row) => [row.unitId, row.baseUnitId]));
      const units = index(
        await manager.findBy(UnitOfMeasure, [
          { id, origin: UnitOrigin.STANDARD, tenantId: IsNull() },
          { id, origin: UnitOrigin.COMPANY, tenantId },
        ]),
      );
      return entries.map((row) => ({
        ...row,
        unit: units.get(row.unitId),
        baseUnit: units.get(row.baseUnitId),
      }));
    }
    const entries = rows as ProductAttributeAssignment[];
    const attributes = index(
      await manager.findBy(ProductAttribute, {
        tenantId,
        id: In(entries.map((row) => row.attributeId)),
      }),
    );
    const references = await manager.findBy(ProductAttributeAssignmentValue, {
      tenantId,
      assignmentId: In(entries.map((row) => row.id)),
      isActive: true,
    });
    const choices = await manager.findBy(ProductAttributeValue, {
      tenantId,
      id: In(references.flatMap((ref) => ref.attributeValueId ?? [])),
    });
    const colors = await manager.findBy(ProductColor, {
      tenantId,
      id: In(references.flatMap((ref) => ref.colorId ?? [])),
    });
    const values = index([...choices, ...colors]);
    return entries.map((row) => {
      const selected = references
        .filter(({ assignmentId }) => assignmentId === row.id)
        .map((ref) => values.get(this.valueId(ref)))
        .filter((value) => value !== undefined)
        .sort((left, right) => left.name.localeCompare(right.name, 'es'))
        .map(({ id, name, isActive }) => ({ id, name, isActive }));
      return {
        ...row,
        attribute: attributes.get(row.attributeId),
        values: selected,
      };
    });
  }

  private validateFreeValue(master: ProductAttribute, value: string | null) {
    if (!value) return;
    if (
      [ProductAttributeType.NUMBER, ProductAttributeType.MEASURE].includes(
        master.type,
      ) &&
      !exactDecimalPattern.test(value.replace(/^-/, ''))
    ) {
      throw new BadRequestException('Ingresa un valor decimal válido.');
    }
    if (
      master.type === ProductAttributeType.BOOLEAN &&
      value !== 'true' &&
      value !== 'false'
    ) {
      throw new BadRequestException(
        'Selecciona Sí o No para el atributo lógico.',
      );
    }
  }

  private valueId(value: ProductAttributeAssignmentValue) {
    return (value.colorId ?? value.attributeValueId)!;
  }

  private async requireActiveAttributeValue(
    manager: EntityManager,
    master: ProductAttribute,
    id: string,
  ) {
    const where = { tenantId: master.tenantId, id, isActive: true };
    const active =
      master.type === ProductAttributeType.COLOR
        ? await manager.existsBy(ProductColor, where)
        : await manager.existsBy(ProductAttributeValue, {
            ...where,
            attributeId: master.id,
          });
    if (!active)
      throw new BadRequestException(
        'Los valores nuevos deben estar activos y pertenecer al atributo o catálogo de colores de tu empresa.',
      );
  }

  private async requireNoExplicitVariants(
    manager: EntityManager,
    product: Product,
  ) {
    if (
      await manager
        .createQueryBuilder(ProductVariant, 'variant')
        .where(
          'variant."tenantId" = :tenantId AND variant."productId" = :productId',
          {
            tenantId: product.tenantId,
            productId: product.id,
          },
        )
        .andWhere('variant."combinationKey" <> \'\'')
        .getExists()
    ) {
      throw new ConflictException(
        'Conserva la configuración utilizada por variantes existentes.',
      );
    }
  }

  private async requireActivePair(
    manager: EntityManager,
    product: Product,
    fields: CustomizationFieldsDto,
  ) {
    const where = { tenantId: product.tenantId, isActive: true };
    if (
      !(await manager.existsBy(CustomizationLocation, {
        ...where,
        id: fields.locationId,
      })) ||
      !(await manager.existsBy(PersonalizationTechnique, {
        ...where,
        id: fields.techniqueId,
      }))
    ) {
      throw new BadRequestException(
        'Selecciona una ubicación y una técnica activas de tu empresa.',
      );
    }
  }

  private async unit(manager: EntityManager, product: Product, id: string) {
    const unit = await manager.findOne(UnitOfMeasure, {
      where: [
        { id, origin: UnitOrigin.STANDARD, tenantId: IsNull() },
        { id, origin: UnitOrigin.COMPANY, tenantId: product.tenantId },
      ],
    });
    if (!unit)
      throw new BadRequestException(
        'Selecciona una unidad disponible en tu empresa.',
      );
    return unit;
  }

  private dimensionalFactor(alternative: UnitOfMeasure, base: UnitOfMeasure) {
    if (alternative.dimension !== base.dimension) {
      throw new BadRequestException(
        'Una conversión dimensional requiere unidades de la misma magnitud.',
      );
    }
    const denominator = this.scaled(base.conversionFactor);
    const numerator =
      this.scaled(alternative.conversionFactor) * 1000000000000n;
    return this.formatDecimal((numerator + denominator / 2n) / denominator, 12);
  }

  private scaled(value: string) {
    const [whole, fraction = ''] = value.split('.');
    return BigInt(whole + fraction.padEnd(12, '0'));
  }

  private formatDecimal(value: bigint, scale: number) {
    const digits = value.toString().padStart(scale + 1, '0');
    const fraction = digits.slice(-scale).replace(/0+$/, '');
    return digits.slice(0, -scale) + (fraction ? '.' + fraction : '');
  }

  private async requireRecord<T extends object>(
    manager: EntityManager,
    entity: EntityTarget<T>,
    where: import('typeorm').FindOptionsWhere<T>,
  ) {
    const record = await manager.findOneBy(entity, where);
    if (!record)
      throw new NotFoundException(
        'Registro no encontrado en el ámbito del producto.',
      );
    return record;
  }

  private read<T>(
    scope: ProductConfigurationScope,
    operation: (manager: EntityManager, product: Product) => Promise<T>,
  ) {
    return this.db.transaction('REPEATABLE READ', async (manager) => {
      const tenant = await this.access.requireTenant(
        manager,
        scope.userId,
        scope.tenantId,
        TenantPermission.CATALOGS_VIEW,
      );
      return operation(
        manager,
        await this.requireRecord(manager, Product, {
          id: scope.productId,
          tenantId: tenant.id,
        }),
      );
    });
  }

  private async mutate<T>(
    scope: ProductConfigurationScope,
    section: ConfigurationSection,
    operation: (manager: EntityManager, product: Product) => Promise<T>,
  ) {
    try {
      return await this.db.transaction(async (manager) => {
        const tenant = await this.access.requireTenant(
          manager,
          scope.userId,
          scope.tenantId,
          TenantPermission.CATALOGS_MANAGE,
          true,
        );
        return operation(
          manager,
          await this.requireRecord(manager, Product, {
            id: scope.productId,
            tenantId: tenant.id,
          }),
        );
      });
    } catch (error) {
      if (error instanceof QueryFailedError) {
        const { code, constraint } = error.driverError as {
          code?: string;
          constraint?: string;
        };
        if (code === '23505')
          throw new ConflictException(
            'Ya existe este ' +
              sectionDefinitions[section].label +
              ' en el producto.',
          );
        if (
          constraint === 'CHK_equivalence_units' ||
          constraint === 'CHK_equivalence_dimension'
        ) {
          throw new BadRequestException(
            'La unidad seleccionada no es compatible con esta equivalencia.',
          );
        }
        if (constraint === 'CHK_customization_dimension_unit') {
          throw new BadRequestException(
            'Selecciona una unidad de longitud activa de tu empresa.',
          );
        }
        if (constraint === 'CHK_customization_active_masters') {
          throw new BadRequestException(
            'Selecciona una ubicación y una técnica activas de tu empresa.',
          );
        }
      }
      throw error;
    }
  }

  private record(
    manager: EntityManager,
    scope: ProductConfigurationScope,
    section: ConfigurationSection,
    after: ProductConfiguration,
    before: ProductConfiguration | null,
    metadata: object = {},
  ) {
    const action = before
      ? before.isActive === after.isActive
        ? 'UPDATED'
        : after.isActive
          ? 'ACTIVATED'
          : 'DEACTIVATED'
      : 'CREATED';
    const entity = sectionDefinitions[section];
    return this.audit.log(
      after.tenantId,
      scope.userId,
      entity.audit + '_' + action,
      entity.entity.name,
      after.id,
      { productId: after.productId, before, after, ...metadata },
      manager,
      after.productId,
    );
  }
}
