import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { inventoryBalancesRoute } from '../../core/services/inventory-balances.service';
import { inventoryMovementsRoute } from '../../core/services/inventory-movements.service';
import {
  inventoryAdjustmentsRoute,
  inventoryConsumptionsRoute,
  inventoryKardexRoute,
  inventoryOpeningsRoute,
  inventoryOverviewRoute,
  inventoryStockRoute,
} from '../../core/services/inventory-operations.service';

export type InventoryNavSection =
  | 'overview'
  | 'stock'
  | 'movements'
  | 'adjustments'
  | 'kardex';

@Component({
  selector: 'app-inventory-nav',
  imports: [RouterLink, RouterLinkActive],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="inventory-tabs" aria-label="Navegación principal de inventario">
      <a [routerLink]="overviewRoute" [class.active]="section() === 'overview'">Resumen</a>
      <a [routerLink]="stockRoute" [class.active]="section() === 'stock'">Existencias</a>
      <a [routerLink]="movementsRoute" [class.active]="section() === 'movements'">Movimientos</a>
      <a [routerLink]="adjustmentsRoute" [class.active]="section() === 'adjustments'">Ajustes</a>
      <a [routerLink]="kardexRoute" [class.active]="section() === 'kardex'">Kardex</a>
    </nav>

    @if (section() === 'stock') {
      <nav class="inventory-subtabs" aria-label="Vistas de existencias">
        <a [routerLink]="stockRoute" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }">Existencias</a>
        <a [routerLink]="balancesRoute" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }">Modelo de saldos</a>
      </nav>
    } @else if (section() === 'movements') {
      <nav class="inventory-subtabs" aria-label="Operaciones de movimientos">
        <a [routerLink]="movementsRoute" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }">Movimientos</a>
        <a [routerLink]="openingsRoute" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }">Inventario inicial</a>
      </nav>
    } @else if (section() === 'adjustments') {
      <nav class="inventory-subtabs" aria-label="Operaciones de ajustes">
        <a [routerLink]="adjustmentsRoute" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }">Ajustes</a>
        <a [routerLink]="consumptionsRoute" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }">Consumos</a>
      </nav>
    }
  `,
  styles: `
    .inventory-tabs {
      display: flex;
      gap: 20px;
      border-bottom: 1px solid var(--cx-border);
      margin-bottom: 10px;
      overflow-x: auto;
    }
    .inventory-tabs a {
      padding: 10px 4px;
      font-weight: 700;
      color: var(--cx-text-secondary);
      text-decoration: none;
      border-bottom: 2px solid transparent;
      white-space: nowrap;
    }
    .inventory-tabs a.active {
      color: var(--cx-primary);
      border-bottom-color: var(--cx-primary);
    }
    .inventory-subtabs {
      display: flex;
      gap: 16px;
      border-bottom: 1px solid var(--cx-border);
      margin-bottom: 16px;
      overflow-x: auto;
    }
    .inventory-subtabs a {
      padding: 8px 2px;
      font-size: 13px;
      font-weight: 600;
      color: var(--cx-text-secondary);
      text-decoration: none;
      border-bottom: 2px solid transparent;
      white-space: nowrap;
    }
    .inventory-subtabs a.active {
      color: var(--cx-primary);
      border-bottom-color: var(--cx-primary);
      font-weight: 700;
    }
  `,
})
export class InventoryNavComponent {
  readonly section = input.required<InventoryNavSection>();
  readonly overviewRoute = inventoryOverviewRoute;
  readonly stockRoute = inventoryStockRoute;
  readonly balancesRoute = inventoryBalancesRoute;
  readonly movementsRoute = inventoryMovementsRoute;
  readonly openingsRoute = inventoryOpeningsRoute;
  readonly adjustmentsRoute = inventoryAdjustmentsRoute;
  readonly consumptionsRoute = inventoryConsumptionsRoute;
  readonly kardexRoute = inventoryKardexRoute;
}
