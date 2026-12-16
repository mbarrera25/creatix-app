import { Injectable } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { Brackets, EntityManager, EntityTarget } from 'typeorm';
import { CatalogProvisioningContext } from '../catalog-access.service';
import { CreateCancellationReturnReasonDto } from '../cancellation-return-reason.dto';
import { CancellationReturnReason } from '../cancellation-return-reason.entity';
import { CancellationReturnReasonsService } from '../cancellation-return-reasons.service';
import { CreateCustomizationLocationDto } from '../customization-location.dto';
import { CustomizationLocation } from '../customization-location.entity';
import { CustomizationLocationsService } from '../customization-locations.service';
import { CreateDeliveryMethodDto } from '../delivery-method.dto';
import { DeliveryMethod } from '../delivery-method.entity';
import { DeliveryMethodsService } from '../delivery-methods.service';
import { StandardCatalogRecordDto } from '../catalog-record.dto';
import { PersonalizationTechnique } from '../personalization-technique.entity';
import { PersonalizationTechniquesService } from '../personalization-techniques.service';
import { CreateProductAttributeValueDto } from '../product-attribute-value.dto';
import { ProductAttributeValue } from '../product-attribute-value.entity';
import { ProductAttributeValuesService } from '../product-attribute-values.service';
import { CreateProductAttributeDto } from '../product-attribute.dto';
import { ProductAttribute } from '../product-attribute.entity';
import { ProductAttributesService } from '../product-attributes.service';
import { CreateProductCategoryDto } from '../product-category.dto';
import { ProductCategory } from '../product-category.entity';
import { ProductCategoriesService } from '../product-categories.service';
import { CreateProductColorDto } from '../product-color.dto';
import { ProductColor } from '../product-color.entity';
import { ProductColorsService } from '../product-colors.service';
import { CreateSalesChannelDto } from '../sales-channel.dto';
import { SalesChannel } from '../sales-channel.entity';
import { SalesChannelsService } from '../sales-channels.service';
import { UnitOfMeasureFieldsDto } from '../unit-of-measure.dto';
import { UnitOfMeasure, UnitOrigin } from '../unit-of-measure.entity';
import { UnitsOfMeasureService } from '../units-of-measure.service';
import { CatalogTemplateItem, CatalogType } from './catalog-template.entity';

export interface CatalogTarget {
  id: string;
  name: string;
  code: string;
  isActive: boolean;
  type?: string;
  origin?: UnitOrigin;
  parentId?: string | null;
  unitOfMeasureId?: string | null;
  dimension?: string;
  conversionFactor?: string;
}

const entities: Record<CatalogType, EntityTarget<CatalogTarget>> = {
  [CatalogType.Categories]: ProductCategory,
  [CatalogType.Attributes]: ProductAttribute,
  [CatalogType.AttributeValues]: ProductAttributeValue,
  [CatalogType.Techniques]: PersonalizationTechnique,
  [CatalogType.Locations]: CustomizationLocation,
  [CatalogType.Units]: UnitOfMeasure,
  [CatalogType.Delivery]: DeliveryMethod,
  [CatalogType.Channels]: SalesChannel,
  [CatalogType.Reasons]: CancellationReturnReason,
  [CatalogType.Colors]: ProductColor,
};

async function validated<T extends object>(type: new () => T, fields: object) {
  const dto = plainToInstance(type, fields);
  const errors = await validate(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  if (errors.length) {
    throw new Error(
      type.name +
        ': ' +
        errors
          .flatMap(({ constraints }) => Object.values(constraints ?? {}))
          .join(', '),
    );
  }
  return dto;
}

@Injectable()
export class TemplateCatalogs {
  constructor(
    private readonly categories: ProductCategoriesService,
    private readonly attributes: ProductAttributesService,
    private readonly values: ProductAttributeValuesService,
    private readonly techniques: PersonalizationTechniquesService,
    private readonly locations: CustomizationLocationsService,
    private readonly units: UnitsOfMeasureService,
    private readonly delivery: DeliveryMethodsService,
    private readonly channels: SalesChannelsService,
    private readonly reasons: CancellationReturnReasonsService,
    private readonly colors: ProductColorsService,
  ) {}

  visible(manager: EntityManager, tenantId: string, type: CatalogType) {
    const query = manager.createQueryBuilder<CatalogTarget>(
      entities[type],
      'record',
    );
    if (type === CatalogType.Units) {
      return query.where(
        '(record."tenantId" = :tenantId OR record.origin = :origin)',
        {
          tenantId,
          origin: UnitOrigin.STANDARD,
        },
      );
    }
    return query.where('record."tenantId" = :tenantId', { tenantId });
  }

  candidates(
    manager: EntityManager,
    tenantId: string,
    item: CatalogTemplateItem,
    parentId?: string,
  ) {
    const {
      catalogType,
      itemData: { name, code, type, standard },
    } = item;
    const query = this.visible(manager, tenantId, catalogType);
    if (standard) {
      return query
        .andWhere('record.origin = :standard AND record.code = :code', {
          standard: UnitOrigin.STANDARD,
          code,
        })
        .getMany();
    }
    if (catalogType === CatalogType.AttributeValues) {
      if (!parentId) return Promise.resolve([]);
      query.andWhere('record."attributeId" = :parentId', { parentId });
    }
    if (catalogType === CatalogType.Reasons) {
      query.andWhere('record.type = :type', { type });
    }
    return query
      .andWhere(
        new Brackets((where) => {
          where.where('lower(record.code) = lower(:code)');
          where.orWhere(
            catalogType === CatalogType.Categories
              ? '(record."parentId" IS NULL AND lower(record.name) = lower(:name))'
              : 'lower(record.name) = lower(:name)',
          );
        }),
        { name, code },
      )
      .getMany();
  }

  compatible(
    item: CatalogTemplateItem,
    record: CatalogTarget,
    dependencyId?: string,
  ) {
    const {
      catalogType,
      itemData: { name, code, type, standard, dimension, conversionFactor },
    } = item;
    if (standard)
      return (
        record.origin === UnitOrigin.STANDARD &&
        record.isActive &&
        record.code === code
      );
    if (
      record.code.toLowerCase() !== code.toLowerCase() ||
      record.name.toLowerCase() !== name.toLowerCase()
    )
      return false;
    if (type && type !== record.type) return false;
    if (catalogType === CatalogType.Categories) return record.parentId === null;
    if (catalogType === CatalogType.Attributes && item.dependencyKey)
      return record.unitOfMeasureId === dependencyId;
    if (catalogType === CatalogType.Units) {
      // A sheet is one count. Compare decimal strings without rounding.
      return (
        record.origin === UnitOrigin.COMPANY &&
        record.dimension === dimension &&
        record.conversionFactor?.replace(/(\.\d*?[1-9])0+$|\.0+$/, '$1') ===
          conversionFactor
      );
    }
    return true;
  }

  async create(
    context: CatalogProvisioningContext,
    tenantId: string,
    userId: string,
    item: CatalogTemplateItem,
    dependencyId?: string,
  ) {
    const { catalogType, itemData } = item;
    switch (catalogType) {
      case CatalogType.Categories:
        return this.categories.create(
          userId,
          tenantId,
          await validated(CreateProductCategoryDto, itemData),
          context,
        );
      case CatalogType.Attributes: {
        const fields = dependencyId
          ? { ...itemData, unitOfMeasureId: dependencyId }
          : itemData;
        return this.attributes.create(
          userId,
          tenantId,
          await validated(CreateProductAttributeDto, fields),
          context,
        );
      }
      case CatalogType.AttributeValues: {
        if (!dependencyId) throw new Error('Falta el atributo de selección.');
        const { max } = (await context.manager
          .createQueryBuilder(ProductAttributeValue, 'value')
          .select('max(value."displayOrder")', 'max')
          .where(
            'value."tenantId" = :tenantId AND value."attributeId" = :attributeId',
            {
              tenantId,
              attributeId: dependencyId,
            },
          )
          .getRawOne<{ max: number | null }>())!;
        const dto = await validated(CreateProductAttributeValueDto, {
          ...itemData,
          displayOrder: (max ?? 0) + 1,
        });
        return this.values.create(userId, tenantId, dependencyId, dto, context);
      }
      case CatalogType.Techniques:
        return this.techniques.create(
          userId,
          tenantId,
          await validated(StandardCatalogRecordDto, itemData),
          context,
        );
      case CatalogType.Locations:
        return this.locations.create(
          userId,
          tenantId,
          await validated(CreateCustomizationLocationDto, itemData),
          context,
        );
      case CatalogType.Units:
        return this.units.create(
          userId,
          tenantId,
          await validated(UnitOfMeasureFieldsDto, itemData),
          context,
        );
      case CatalogType.Delivery:
        return this.delivery.create(
          userId,
          tenantId,
          await validated(CreateDeliveryMethodDto, itemData),
          context,
        );
      case CatalogType.Channels:
        return this.channels.create(
          userId,
          tenantId,
          await validated(CreateSalesChannelDto, itemData),
          context,
        );
      case CatalogType.Reasons:
        return this.reasons.create(
          userId,
          tenantId,
          await validated(CreateCancellationReturnReasonDto, itemData),
          context,
        );
      case CatalogType.Colors:
        return this.colors.create(
          userId,
          tenantId,
          await validated(CreateProductColorDto, itemData),
          context,
        );
    }
  }
}
