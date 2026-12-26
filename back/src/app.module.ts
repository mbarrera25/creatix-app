import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './modules/auth/auth.module';
import { TenantsModule } from './modules/tenants/tenants.module';
import { CatalogsModule } from './modules/catalogs/catalogs.module';
import { ProductsModule } from './modules/products/products.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { CommercialModule } from './modules/commercial/commercial.module';
import { PurchasingModule } from './modules/purchasing/purchasing.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env', '../.env'] }),
    ScheduleModule.forRoot(),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        host: config.get('DB_HOST', 'localhost'),
        port: config.get<number>('DB_PORT', 5432),
        username: config.get('DB_USERNAME', 'creatix'),
        password: config.getOrThrow<string>('DB_PASSWORD'),
        database: config.get('DB_DATABASE', 'creatix'),
        autoLoadEntities: true,
        synchronize: false,
        migrationsRun: config.get('DB_MIGRATIONS_RUN', 'false') === 'true',
        migrations: ['dist/database/migrations/*.js'],
      }),
    }),
    AuthModule,
    TenantsModule,
    CatalogsModule,
    ProductsModule,
    InventoryModule,
    CommercialModule,
    PurchasingModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
