import { catalogTemplateEntities } from '../modules/catalogs/templates/catalog-template.entity';
import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { Tenant } from '../modules/tenants/tenant.entity';
import { User } from '../modules/tenants/user.entity';
import { RefreshToken } from '../modules/auth/refresh-token.entity';
import { TenantMembership } from '../modules/tenants/tenant-membership.entity';
import { Branch } from '../modules/tenants/branch.entity';
import { AuditLog } from '../modules/tenants/audit-log.entity';
import { ProductCategory } from '../modules/catalogs/product-category.entity';
import { ProductAttribute } from '../modules/catalogs/product-attribute.entity';
import { ProductAttributeValue } from '../modules/catalogs/product-attribute-value.entity';
import { ProductColor } from '../modules/catalogs/product-color.entity';
import { PersonalizationTechnique } from '../modules/catalogs/personalization-technique.entity';
import { UnitOfMeasure } from '../modules/catalogs/unit-of-measure.entity';
import { CustomizationLocation } from '../modules/catalogs/customization-location.entity';
import { DeliveryMethod } from '../modules/catalogs/delivery-method.entity';
import { SalesChannel } from '../modules/catalogs/sales-channel.entity';
import { CancellationReturnReason } from '../modules/catalogs/cancellation-return-reason.entity';

import { Currency } from '../modules/catalogs/currency.entity';
import { TenantCurrency } from '../modules/catalogs/tenant-currency.entity';
import { Product, ProductVariant } from '../modules/products/product.entity';
import { productConfigurationEntities } from '../modules/products/product-configuration.entity';
import { ProductVariantIdentifier } from '../modules/products/product-identifier.entity';
import { ProductImage } from '../modules/products/product-image.entity';
import { ProductComponent } from '../modules/products/product-component.entity';
import { Warehouse } from '../modules/inventory/warehouse.entity';
import { WarehouseLocation } from '../modules/inventory/warehouse-location.entity';
import { InventoryBalance } from '../modules/inventory/inventory-balance.entity';
import {
  InventoryMovement,
  InventoryMovementLine,
} from '../modules/inventory/inventory-movement.entity';
import {
  Client,
  ClientAddress,
  ClientContact,
} from '../modules/commercial/client.entity';
import { CourierAgency } from '../modules/commercial/courier-agency.entity';
import { Campaign } from '../modules/commercial/campaign.entity';
import {
  Order,
  OrderDocumentSequence,
  OrderEvent,
  OrderLine,
} from '../modules/commercial/order.entity';
import {
  OrderCustomizationAttachment,
  OrderLineCustomization,
} from '../modules/commercial/order-customization.entity';
import {
  OrderDelivery,
  OrderDeliveryLine,
  OrderPayment,
} from '../modules/commercial/order-operations.entity';
import {
  Supplier,
  SupplierContact,
} from '../modules/purchasing/supplier.entity';
import {
  Purchase,
  PurchaseDocumentSequence,
  PurchaseEvent,
  PurchaseLine,
} from '../modules/purchasing/purchase.entity';
import {
  PurchaseOrderAllocation,
  PurchaseReception,
  PurchaseReceptionLine,
  PurchaseReceptionSequence,
} from '../modules/purchasing/purchase-operations.entity';
import {
  Expense,
  ExpenseDocumentSequence,
  PurchasePayment,
} from '../modules/purchasing/expense-payment.entity';
import { OrderCost } from '../modules/purchasing/order-cost.entity';

export default new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST ?? 'localhost',
  port: Number(process.env.DB_PORT ?? 5432),
  username: process.env.DB_USERNAME ?? 'creatix',
  password: process.env.DB_PASSWORD,
  database: process.env.DB_DATABASE ?? 'creatix',
  entities: [
    ...catalogTemplateEntities,
    Tenant,
    User,
    RefreshToken,
    TenantMembership,
    Branch,
    AuditLog,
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
    Product,
    ProductVariant,
    ...productConfigurationEntities,
    ProductVariantIdentifier,
    ProductImage,
    ProductComponent,
    Warehouse,
    WarehouseLocation,
    InventoryBalance,
    InventoryMovement,
    InventoryMovementLine,
    Client,
    ClientAddress,
    ClientContact,
    CourierAgency,
    Campaign,
    OrderDocumentSequence,
    Order,
    OrderLine,
    OrderEvent,
    OrderLineCustomization,
    OrderCustomizationAttachment,
    OrderPayment,
    OrderDelivery,
    OrderDeliveryLine,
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
  ],
  migrations: ['src/database/migrations/*.ts'],
  synchronize: false,
});
