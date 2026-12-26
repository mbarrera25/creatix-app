import { catalogTemplatesRoute } from './core/services/catalog-templates.service';
import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { currenciesRoute } from './core/services/currencies.service';
import { exchangeRatesRoute } from './core/services/exchange-rates.service';
import { customizationLocationsRoute } from './core/services/customization-locations.service';
import { deliveryMethodsRoute } from './core/services/delivery-methods.service';
import { salesChannelsRoute } from './core/services/sales-channels.service';
import { cancellationReturnReasonsRoute } from './core/services/cancellation-return-reasons.service';
import { personalizationTechniquesRoute } from './core/services/personalization-techniques.service';
import { unitsOfMeasureRoute } from './core/services/units-of-measure.service';
import { productColorsRoute } from './core/services/product-colors.service';
import { warehousesRoute } from './core/services/warehouses.service';
import { warehouseLocationsRoute } from './core/services/warehouse-locations.service';
import { inventoryBalancesRoute } from './core/services/inventory-balances.service';
import { inventoryMovementsRoute } from './core/services/inventory-movements.service';
import {
  inventoryAdjustmentsRoute,
  inventoryConsumptionsRoute,
  inventoryKardexRoute,
  inventoryOpeningsRoute,
  inventoryOverviewRoute,
  inventoryStockRoute,
} from './core/services/inventory-operations.service';
import { clientsRoute } from './core/services/clients.service';
import { campaignsRoute } from './core/services/campaigns.service';
import { ordersRoute } from './core/services/orders.service';
import { purchasingBaseRoute, suppliersRoute } from './core/services/suppliers.service';
import {
  newPurchaseRoute,
  purchasesRoute,
  purchasingOverviewRoute,
} from './core/services/purchases.service';
import { expensesRoute, payablesRoute } from './core/services/expenses-payables.service';

export const routes: Routes = [
  { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
  { path: 'login', loadComponent: () => import('./features/auth/login/login.component').then(m => m.LoginComponent) },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./layouts/main-layout/main-layout.component').then(m => m.MainLayoutComponent),
    children: [
      { path: 'dashboard', loadComponent: () => import('./features/dashboard/dashboard.component').then(m => m.DashboardComponent) },
      { path: 'productos', loadComponent: () => import('./features/products/products.component').then(m => m.ProductsComponent) },
      {
        path: 'productos/:id',
        loadComponent: () => import('./features/products/product-detail.component').then(m => m.ProductDetailComponent),
        children: [
          { path: '', pathMatch: 'full', redirectTo: 'general' },
          { path: 'general', loadComponent: () => import('./features/products/product-general.component').then(m => m.ProductGeneralComponent) },
          { path: 'atributos', data: { section: 'attributes' }, loadComponent: () => import('./features/products/product-configuration.component').then(m => m.ProductConfigurationComponent) },
          { path: 'personalizacion', data: { section: 'customizations' }, loadComponent: () => import('./features/products/product-configuration.component').then(m => m.ProductConfigurationComponent) },
          { path: 'dimensiones', data: { section: 'dimensions' }, loadComponent: () => import('./features/products/product-configuration.component').then(m => m.ProductConfigurationComponent) },
          { path: 'variantes', loadComponent: () => import('./features/products/product-variants.component').then(m => m.ProductVariantsComponent) },
          { path: 'sku-codigos', loadComponent: () => import('./features/products/product-identifiers.component').then(m => m.ProductIdentifiersComponent) },
          { path: 'imagenes', loadComponent: () => import('./features/products/product-images.component').then(m => m.ProductImagesComponent) },
          { path: 'unidades', data: { section: 'units' }, loadComponent: () => import('./features/products/product-configuration.component').then(m => m.ProductConfigurationComponent) },
          { path: 'componentes', loadComponent: () => import('./features/products/product-components.component').then(m => m.ProductComponentsComponent) },
          { path: 'historial', loadComponent: () => import('./features/products/product-history.component').then(m => m.ProductHistoryComponent) },
        ],
      },
      { path: ordersRoute.slice(1), loadComponent: () => import('./features/commercial/orders.component').then(m => m.OrdersComponent) },
      { path: `${ordersRoute.slice(1)}/nuevo`, loadComponent: () => import('./features/commercial/order-editor.component').then(m => m.OrderEditorComponent) },
      { path: `${ordersRoute.slice(1)}/:id/editar`, loadComponent: () => import('./features/commercial/order-editor.component').then(m => m.OrderEditorComponent) },
      { path: `${ordersRoute.slice(1)}/:id`, loadComponent: () => import('./features/commercial/order-detail.component').then(m => m.OrderDetailComponent) },
      { path: 'produccion', loadComponent: () => import('./features/placeholder/placeholder.component').then(m => m.PlaceholderComponent), data: { title: 'Producción', icon: 'PR' } },
      { path: 'inventario', pathMatch: 'full', redirectTo: 'inventario/existencias' },
      { path: inventoryOverviewRoute.slice(1), loadComponent: () => import('./features/inventory/inventory-overview.component').then(m => m.InventoryOverviewComponent) },
      { path: inventoryStockRoute.slice(1), loadComponent: () => import('./features/inventory/inventory-stock.component').then(m => m.InventoryStockComponent) },
      { path: inventoryBalancesRoute.slice(1), loadComponent: () => import('./features/inventory/inventory-balances.component').then(m => m.InventoryBalancesComponent) },
      { path: inventoryMovementsRoute.slice(1), loadComponent: () => import('./features/inventory/inventory-movements.component').then(m => m.InventoryMovementsComponent) },
      { path: inventoryOpeningsRoute.slice(1), loadComponent: () => import('./features/inventory/inventory-openings.component').then(m => m.InventoryOpeningsComponent) },
      { path: inventoryAdjustmentsRoute.slice(1), loadComponent: () => import('./features/inventory/inventory-adjustments.component').then(m => m.InventoryAdjustmentsComponent) },
      { path: inventoryConsumptionsRoute.slice(1), loadComponent: () => import('./features/inventory/inventory-consumptions.component').then(m => m.InventoryConsumptionsComponent) },
      { path: inventoryKardexRoute.slice(1), loadComponent: () => import('./features/inventory/inventory-kardex.component').then(m => m.InventoryKardexComponent) },
      { path: 'ventas', pathMatch: 'full', redirectTo: clientsRoute.slice(1) },
      { path: clientsRoute.slice(1), loadComponent: () => import('./features/commercial/clients.component').then(m => m.ClientsComponent) },
      { path: `${clientsRoute.slice(1)}/:id`, loadComponent: () => import('./features/commercial/client-detail.component').then(m => m.ClientDetailComponent) },
      { path: campaignsRoute.slice(1), loadComponent: () => import('./features/commercial/campaigns.component').then(m => m.CampaignsComponent) },
      { path: purchasingBaseRoute.slice(1), pathMatch: 'full', redirectTo: purchasingOverviewRoute.slice(1) },
      { path: purchasingOverviewRoute.slice(1), loadComponent: () => import('./features/purchasing/purchasing-dashboard.component').then(m => m.PurchasingDashboardComponent) },
      { path: purchasesRoute.slice(1), loadComponent: () => import('./features/purchasing/purchases.component').then(m => m.PurchasesComponent) },
      { path: newPurchaseRoute.slice(1), loadComponent: () => import('./features/purchasing/purchase-editor.component').then(m => m.PurchaseEditorComponent) },
      { path: suppliersRoute.slice(1), loadComponent: () => import('./features/purchasing/suppliers.component').then(m => m.SuppliersComponent) },
      { path: `${suppliersRoute.slice(1)}/:id`, loadComponent: () => import('./features/purchasing/supplier-detail.component').then(m => m.SupplierDetailComponent) },
      { path: expensesRoute.slice(1), loadComponent: () => import('./features/purchasing/expenses.component').then(m => m.ExpensesComponent) },
      { path: payablesRoute.slice(1), loadComponent: () => import('./features/purchasing/payables.component').then(m => m.PayablesComponent) },
      { path: `${purchasingBaseRoute.slice(1)}/:id/editar`, loadComponent: () => import('./features/purchasing/purchase-editor.component').then(m => m.PurchaseEditorComponent) },
      { path: `${purchasingBaseRoute.slice(1)}/:id`, loadComponent: () => import('./features/purchasing/purchase-detail.component').then(m => m.PurchaseDetailComponent) },
      { path: 'reportes', loadComponent: () => import('./features/placeholder/placeholder.component').then(m => m.PlaceholderComponent), data: { title: 'Reportes', icon: 'R' } },
      { path: 'mi-empresa', loadComponent: () => import('./features/my-company/my-company.component').then(m => m.MyCompanyComponent) },
      { path: 'usuarios', loadComponent: () => import('./features/team/team.component').then(m => m.TeamComponent) },
      { path: 'perfil', loadComponent: () => import('./features/profile/profile.component').then(m => m.ProfileComponent) },
      { path: 'sucursales', loadComponent: () => import('./features/branches/branches.component').then(m => m.BranchesComponent) },
      { path: 'auditoria', loadComponent: () => import('./features/audit/audit.component').then(m => m.AuditComponent) },
      { path: 'configuracion', loadComponent: () => import('./features/settings/settings.component').then(m => m.SettingsComponent) },
      { path: 'configuracion/catalogos/productos/categorias', loadComponent: () => import('./features/product-categories/product-categories.component').then(m => m.ProductCategoriesComponent) },
      { path: 'configuracion/catalogos/productos/atributos', loadComponent: () => import('./features/product-attributes/product-attributes.component').then(m => m.ProductAttributesComponent) },
      { path: 'configuracion/catalogos/productos/atributos/valores', loadComponent: () => import('./features/product-attribute-values/product-attribute-values.component').then(m => m.ProductAttributeValuesComponent) },
      { path: productColorsRoute.slice(1), loadComponent: () => import('./features/product-colors/product-colors.component').then(m => m.ProductColorsComponent) },
      { path: personalizationTechniquesRoute.slice(1), loadComponent: () => import('./features/personalization-techniques/personalization-techniques.component').then(m => m.PersonalizationTechniquesComponent) },
      { path: unitsOfMeasureRoute.slice(1), loadComponent: () => import('./features/units-of-measure/units-of-measure.component').then(m => m.UnitsOfMeasureComponent) },
      { path: currenciesRoute.slice(1), loadComponent: () => import('./features/currencies/currencies.component').then(m => m.CurrenciesComponent) },
      { path: exchangeRatesRoute.slice(1), loadComponent: () => import('./features/exchange-rates/exchange-rates.component').then(m => m.ExchangeRatesComponent) },
      { path: customizationLocationsRoute.slice(1), loadComponent: () => import('./features/customization-locations/customization-locations.component').then(m => m.CustomizationLocationsComponent) },
      { path: deliveryMethodsRoute.slice(1), loadComponent: () => import('./features/delivery-methods/delivery-methods.component').then(m => m.DeliveryMethodsComponent) },
      { path: salesChannelsRoute.slice(1), loadComponent: () => import('./features/sales-channels/sales-channels.component').then(m => m.SalesChannelsComponent) },
      { path: cancellationReturnReasonsRoute.slice(1), loadComponent: () => import('./features/cancellation-return-reasons/cancellation-return-reasons.component').then(m => m.CancellationReturnReasonsComponent) },
      { path: catalogTemplatesRoute.slice(1), loadComponent: () => import('./features/catalog-templates/catalog-templates.component').then(m => m.CatalogTemplatesComponent) },
      { path: warehousesRoute.slice(1), loadComponent: () => import('./features/warehouses/warehouses.component').then(m => m.WarehousesComponent) },
      { path: warehouseLocationsRoute.slice(1), loadComponent: () => import('./features/warehouse-locations/warehouse-locations.component').then(m => m.WarehouseLocationsComponent) },
      { path: 'roles-permisos', loadComponent: () => import('./features/roles-permissions/roles-permissions.component').then(m => m.RolesPermissionsComponent) },
    ],
  },
  { path: '**', redirectTo: 'dashboard' },
];
