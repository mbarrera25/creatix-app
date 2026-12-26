import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CatalogsModule } from '../catalogs/catalogs.module';
import { InventoryModule } from '../inventory/inventory.module';
import { TenantsModule } from '../tenants/tenants.module';
import {
  Expense,
  ExpenseDocumentSequence,
  PurchasePayment,
} from './expense-payment.entity';
import { ExpensesController } from './expenses.controller';
import { ExpensesService } from './expenses.service';
import { OrderCost } from './order-cost.entity';
import { OrderCostsController } from './order-costs.controller';
import { OrderCostsService } from './order-costs.service';
import { PayablesController } from './payables.controller';
import {
  PurchaseOrderAllocation,
  PurchaseReception,
  PurchaseReceptionLine,
  PurchaseReceptionSequence,
} from './purchase-operations.entity';
import { PurchaseOperationsService } from './purchase-operations.service';
import { PurchasePaymentsService } from './purchase-payments.service';
import {
  Purchase,
  PurchaseDocumentSequence,
  PurchaseEvent,
  PurchaseLine,
} from './purchase.entity';
import { PurchasesController } from './purchases.controller';
import { PurchasingDashboardService } from './purchasing-dashboard.service';
import { PurchasesService } from './purchases.service';
import { Supplier, SupplierContact } from './supplier.entity';
import { SuppliersController } from './suppliers.controller';
import { SuppliersService } from './suppliers.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Supplier,
      SupplierContact,
      PurchaseDocumentSequence,
      Purchase,
      PurchaseLine,
      PurchaseEvent,
      PurchaseOrderAllocation,
      PurchaseReceptionSequence,
      PurchaseReception,
      PurchaseReceptionLine,
      ExpenseDocumentSequence,
      Expense,
      PurchasePayment,
      OrderCost,
    ]),
    TenantsModule,
    CatalogsModule,
    InventoryModule,
  ],
  controllers: [
    SuppliersController,
    PurchasesController,
    ExpensesController,
    PayablesController,
    OrderCostsController,
  ],
  providers: [
    SuppliersService,
    PurchasesService,
    PurchasingDashboardService,
    PurchaseOperationsService,
    ExpensesService,
    PurchasePaymentsService,
    OrderCostsService,
  ],
  exports: [
    SuppliersService,
    PurchasesService,
    PurchasingDashboardService,
    PurchaseOperationsService,
    ExpensesService,
    PurchasePaymentsService,
    OrderCostsService,
  ],
})
export class PurchasingModule {}
