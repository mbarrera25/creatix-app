import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TenantsModule } from '../tenants/tenants.module';
import { InventoryBalance } from './inventory-balance.entity';
import { InventoryBalancesController } from './inventory-balances.controller';
import {
  InventoryBalancesLocationBlocker,
  InventoryBalancesService,
  InventoryBalancesWarehouseBlocker,
} from './inventory-balances.service';
import { InventoryAdjustmentsController } from './inventory-adjustments.controller';
import { InventoryAdjustmentsService } from './inventory-adjustments.service';
import { InventoryConsumptionsController } from './inventory-consumptions.controller';
import { InventoryConsumptionsService } from './inventory-consumptions.service';
import { InventoryKardexController } from './inventory-kardex.controller';
import { InventoryKardexService } from './inventory-kardex.service';
import { INVENTORY_MOVEMENT_HOOKS } from './inventory-movement-hooks';
import {
  InventoryMovement,
  InventoryMovementLine,
} from './inventory-movement.entity';
import { InventoryMovementsController } from './inventory-movements.controller';
import { InventoryMovementsService } from './inventory-movements.service';
import { InventoryOpeningsController } from './inventory-openings.controller';
import { InventoryOpeningsService } from './inventory-openings.service';
import { InventoryStockController } from './inventory-stock.controller';
import { InventoryStockService } from './inventory-stock.service';
import {
  WAREHOUSE_DEACTIVATION_CHECKS,
  WarehouseDeactivationRestrictions,
} from './warehouse-deactivation-restrictions';
import {
  WAREHOUSE_LOCATION_DEACTIVATION_CHECKS,
  WarehouseLocationDeactivationRestrictions,
} from './warehouse-location-deactivation-restrictions';
import { WarehouseLocation } from './warehouse-location.entity';
import { WarehouseLocationsController } from './warehouse-locations.controller';
import { WarehouseLocationsService } from './warehouse-locations.service';
import { Warehouse } from './warehouse.entity';
import { WarehousesController } from './warehouses.controller';
import { WarehousesService } from './warehouses.service';

@Module({
  imports: [
    TenantsModule,
    TypeOrmModule.forFeature([
      Warehouse,
      WarehouseLocation,
      InventoryBalance,
      InventoryMovement,
      InventoryMovementLine,
    ]),
  ],
  controllers: [
    WarehousesController,
    WarehouseLocationsController,
    InventoryBalancesController,
    InventoryMovementsController,
    InventoryOpeningsController,
    InventoryAdjustmentsController,
    InventoryConsumptionsController,
    InventoryKardexController,
    InventoryStockController,
  ],
  providers: [
    {
      provide: WAREHOUSE_DEACTIVATION_CHECKS,
      useFactory: () => [new InventoryBalancesWarehouseBlocker()],
    },
    {
      provide: WAREHOUSE_LOCATION_DEACTIVATION_CHECKS,
      useFactory: () => [new InventoryBalancesLocationBlocker()],
    },
    {
      provide: INVENTORY_MOVEMENT_HOOKS,
      useValue: [],
    },
    WarehouseDeactivationRestrictions,
    WarehouseLocationDeactivationRestrictions,
    WarehouseLocationsService,
    WarehousesService,
    InventoryBalancesService,
    InventoryMovementsService,
    InventoryOpeningsService,
    InventoryAdjustmentsService,
    InventoryConsumptionsService,
    InventoryKardexService,
    InventoryStockService,
  ],
  exports: [
    WarehousesService,
    WarehouseLocationsService,
    InventoryBalancesService,
    InventoryMovementsService,
    InventoryOpeningsService,
    InventoryAdjustmentsService,
    InventoryConsumptionsService,
    InventoryKardexService,
    InventoryStockService,
    WAREHOUSE_DEACTIVATION_CHECKS,
    WAREHOUSE_LOCATION_DEACTIVATION_CHECKS,
    INVENTORY_MOVEMENT_HOOKS,
  ],
})
export class InventoryModule {}
