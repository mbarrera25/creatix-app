import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CatalogsModule } from '../catalogs/catalogs.module';
import { TenantsModule } from '../tenants/tenants.module';
import { Product, ProductVariant } from './product.entity';
import { ProductComponent } from './product-component.entity';
import { ProductComponentsController } from './product-components.controller';
import { ProductComponentsService } from './product-components.service';
import { ProductVariantIdentifier } from './product-identifier.entity';
import { ProductIdentifiersController } from './product-identifiers.controller';
import { ProductIdentifiersService } from './product-identifiers.service';
import { ProductImage } from './product-image.entity';
import { ProductImagesController } from './product-images.controller';
import { ProductImagesService } from './product-images.service';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';
import { ProductConfigurationController } from './product-configuration.controller';
import { productConfigurationEntities } from './product-configuration.entity';
import { ProductConfigurationService } from './product-configuration.service';
import { ProductVariantsController } from './product-variants.controller';
import { ProductVariantsService } from './product-variants.service';

@Module({
  imports: [
    CatalogsModule,
    TenantsModule,
    TypeOrmModule.forFeature([
      Product,
      ProductVariant,
      ...productConfigurationEntities,
      ProductVariantIdentifier,
      ProductImage,
      ProductComponent,
    ]),
  ],
  controllers: [
    ProductsController,
    ProductConfigurationController,
    ProductVariantsController,
    ProductIdentifiersController,
    ProductImagesController,
    ProductComponentsController,
  ],
  providers: [
    ProductsService,
    ProductConfigurationService,
    ProductVariantsService,
    ProductIdentifiersService,
    ProductImagesService,
    ProductComponentsService,
  ],
})
export class ProductsModule {}
