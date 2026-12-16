import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TenantsModule } from '../tenants/tenants.module';
import {
  WAREHOUSE_DEACTIVATION_CHECKS,
  WarehouseDeactivationRestrictions,
} from './warehouse-deactivation-restrictions';
import { Warehouse } from './warehouse.entity';
import { WarehousesController } from './warehouses.controller';
import { WarehousesService } from './warehouses.service';

@Module({
  imports: [TenantsModule, TypeOrmModule.forFeature([Warehouse])],
  controllers: [WarehousesController],
  providers: [
    { provide: WAREHOUSE_DEACTIVATION_CHECKS, useValue: [] },
    WarehouseDeactivationRestrictions,
    WarehousesService,
  ],
  exports: [WarehousesService, WAREHOUSE_DEACTIVATION_CHECKS],
})
export class InventoryModule {}
