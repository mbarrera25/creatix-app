import { catalogTemplateEntities } from './templates/catalog-template.entity';
import { CatalogTemplatesController, TemplateApplicationsController } from './templates/catalog-templates.controller';
import { CatalogTemplatesService } from './templates/catalog-templates.service';
import { TemplateCatalogs } from './templates/template-catalogs';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TenantsModule } from '../tenants/tenants.module';
import { CatalogAccessService } from './catalog-access.service';
import { CurrenciesController } from './currencies.controller';
import { CurrenciesService } from './currencies.service';
import { Currency } from './currency.entity';
import { ExchangeRatesController } from './exchange-rates/exchange-rates.controller';
import { ExchangeRatesService } from './exchange-rates/exchange-rates.service';
import { ExchangeRateSyncService } from './exchange-rates/exchange-rate-sync.service';
import { ExchangeRateScheduler } from './exchange-rates/exchange-rate.scheduler';
import { BcvRateProvider, BinanceRateProvider, ExchangeRateProviders } from './exchange-rates/exchange-rate.providers';
import {
  CURRENCY_FINANCIAL_CHECKS,
  CurrencyFinancialRestrictions,
} from './currency-financial-restrictions';
import { TenantCurrency } from './tenant-currency.entity';
import { CustomizationLocation } from './customization-location.entity';
import { DeliveryMethodsService } from './delivery-methods.service';
import { DeliveryMethodsController } from './delivery-methods.controller';
import { DeliveryMethod } from './delivery-method.entity';
import { SalesChannelsService } from './sales-channels.service';
import { SalesChannelsController } from './sales-channels.controller';
import { SalesChannel } from './sales-channel.entity';
import { CancellationReturnReasonsService } from './cancellation-return-reasons.service';
import { CancellationReturnReasonsController } from './cancellation-return-reasons.controller';
import { CancellationReturnReason } from './cancellation-return-reason.entity';
import { CustomizationLocationsController } from './customization-locations.controller';
import { CustomizationLocationsService } from './customization-locations.service';
import { PersonalizationTechnique } from './personalization-technique.entity';
import { PersonalizationTechniquesController } from './personalization-techniques.controller';
import { PersonalizationTechniquesService } from './personalization-techniques.service';
import { ProductAttributeValue } from './product-attribute-value.entity';
import { ProductAttributeValuesController } from './product-attribute-values.controller';
import { ProductAttributeValuesService } from './product-attribute-values.service';
import { ProductAttribute } from './product-attribute.entity';
import { ProductAttributesController } from './product-attributes.controller';
import { ProductAttributesService } from './product-attributes.service';
import { ProductCategoriesController } from './product-categories.controller';
import { ProductCategoriesService } from './product-categories.service';
import { ProductCategory } from './product-category.entity';
import { ProductColor } from './product-color.entity';
import { ProductColorsController } from './product-colors.controller';
import { ProductColorsService } from './product-colors.service';
import { UnitOfMeasure } from './unit-of-measure.entity';
import { UnitsOfMeasureController } from './units-of-measure.controller';
import { UnitsOfMeasureService } from './units-of-measure.service';

@Module({
  imports: [
    TenantsModule,
    TypeOrmModule.forFeature([
      ...catalogTemplateEntities,
      ProductCategory,
      ProductAttribute,
      ProductAttributeValue,
      ProductColor,
      PersonalizationTechnique,
      UnitOfMeasure,
      CustomizationLocation,
      DeliveryMethod,
      SalesChannel,
      CancellationReturnReason,
      Currency,
      TenantCurrency,
    ]),
  ],
  controllers: [
    ProductCategoriesController,
    CatalogTemplatesController,
    TemplateApplicationsController,
    ProductAttributesController,
    ProductAttributeValuesController,
    ProductColorsController,
    PersonalizationTechniquesController,
    UnitsOfMeasureController,
    CustomizationLocationsController,
    DeliveryMethodsController,
    SalesChannelsController,
    CancellationReturnReasonsController,
    CurrenciesController,
    ExchangeRatesController,
  ],
  providers: [
    CatalogAccessService,
    CatalogTemplatesService,
    TemplateCatalogs,
    ProductCategoriesService,
    ProductAttributesService,
    ProductAttributeValuesService,
    ProductColorsService,
    PersonalizationTechniquesService,
    UnitsOfMeasureService,
    CustomizationLocationsService,
    DeliveryMethodsService,
    SalesChannelsService,
    CancellationReturnReasonsService,
    CurrenciesService,
    ExchangeRatesService,
    ExchangeRateSyncService,
    ExchangeRateScheduler,
    ExchangeRateProviders,
    BcvRateProvider,
    BinanceRateProvider,
    CurrencyFinancialRestrictions,
    { provide: CURRENCY_FINANCIAL_CHECKS, useValue: [] },
  ],
  exports: [CatalogAccessService, UnitsOfMeasureService, ExchangeRatesService],
})
export class CatalogsModule {}
