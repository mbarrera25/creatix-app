import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  CxBreadcrumb,
  CxBreadcrumbItem,
  CxCard,
  CxPageHeader,
} from '@creatix/components';
import { inventoryMovementsRoute } from '../../core/services/inventory-movements.service';
import {
  inventoryAdjustmentsRoute,
  inventoryConsumptionsRoute,
  inventoryKardexRoute,
  inventoryOpeningsRoute,
  inventoryStockRoute,
} from '../../core/services/inventory-operations.service';
import { homeBreadcrumb } from '../../shared/home-breadcrumb';
import { InventoryNavComponent } from './inventory-nav.component';

@Component({
  selector: 'app-inventory-overview',
  imports: [
    RouterLink,
    CxBreadcrumb,
    CxPageHeader,
    CxCard,
    InventoryNavComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <cx-breadcrumb [items]="breadcrumbs" />
    <app-inventory-nav section="overview" />
    <cx-page-header
      title="Resumen de inventario"
      description="Vista general de acceso rápido al módulo de inventario. Los indicadores consolidados se incorporarán en Ola 5 (CREAT-39)."
    />
    <cx-card>
      <div class="quick-grid">
        <a class="quick-link" [routerLink]="stockRoute">
          <strong>Existencias actuales</strong>
          <span>Consulta existencias por producto, variante, almacén y ubicación.</span>
        </a>
        <a class="quick-link" [routerLink]="movementsRoute">
          <strong>Movimientos</strong>
          <span>Registra entradas, salidas y reversiones compensatorias.</span>
        </a>
        <a class="quick-link" [routerLink]="openingsRoute">
          <strong>Inventario inicial</strong>
          <span>Carga existencias de apertura sin duplicar identidades operadas.</span>
        </a>
        <a class="quick-link" [routerLink]="adjustmentsRoute">
          <strong>Ajustes y consumos</strong>
          <span>Regulariza diferencias y registra consumos manuales o periódicos.</span>
        </a>
        <a class="quick-link" [routerLink]="consumptionsRoute">
          <strong>Consumos por modalidad</strong>
          <span>Control exacto, estimado y revisiones periódicas.</span>
        </a>
        <a class="quick-link" [routerLink]="kardexRoute">
          <strong>Kardex</strong>
          <span>Historial cronológico y saldo acumulado por variante.</span>
        </a>
      </div>
    </cx-card>
  `,
  styles: `
    .quick-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
      gap: 12px;
      padding: 16px;
    }
    .quick-link {
      display: grid;
      gap: 4px;
      padding: 14px;
      border: 1px solid var(--cx-border);
      border-radius: 12px;
      text-decoration: none;
      color: var(--cx-text);
      transition: border-color 0.15s ease;
    }
    .quick-link:hover {
      border-color: var(--cx-primary);
    }
    .quick-link span {
      font-size: 13px;
      color: var(--cx-text-secondary);
    }
  `,
})
export class InventoryOverviewComponent {
  readonly breadcrumbs: CxBreadcrumbItem[] = [
    homeBreadcrumb,
    { label: 'Inventario', route: inventoryStockRoute },
    { label: 'Resumen' },
  ];
  readonly stockRoute = inventoryStockRoute;
  readonly movementsRoute = inventoryMovementsRoute;
  readonly openingsRoute = inventoryOpeningsRoute;
  readonly adjustmentsRoute = inventoryAdjustmentsRoute;
  readonly consumptionsRoute = inventoryConsumptionsRoute;
  readonly kardexRoute = inventoryKardexRoute;
}
