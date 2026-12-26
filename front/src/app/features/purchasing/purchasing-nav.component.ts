import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  expensesRoute,
  payablesRoute,
} from '../../core/services/expenses-payables.service';
import {
  purchasesRoute,
  purchasingOverviewRoute,
} from '../../core/services/purchases.service';
import { suppliersRoute } from '../../core/services/suppliers.service';

export type PurchasingNavSection =
  | 'overview'
  | 'purchases'
  | 'suppliers'
  | 'expenses'
  | 'payables';

@Component({
  selector: 'app-purchasing-nav',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="purchasing-tabs" aria-label="Navegación de Compras y gastos">
      <a [routerLink]="overviewPath" [class.active]="section() === 'overview'" [attr.aria-current]="section() === 'overview' ? 'page' : null">
        Resumen
      </a>
      <a [routerLink]="purchasesPath" [class.active]="section() === 'purchases'" [attr.aria-current]="section() === 'purchases' ? 'page' : null">
        Compras
      </a>
      <a [routerLink]="suppliersPath" [class.active]="section() === 'suppliers'" [attr.aria-current]="section() === 'suppliers' ? 'page' : null">
        Proveedores
      </a>
      <a [routerLink]="expensesPath" [class.active]="section() === 'expenses'" [attr.aria-current]="section() === 'expenses' ? 'page' : null">
        Gastos
      </a>
      <a [routerLink]="payablesPath" [class.active]="section() === 'payables'" [attr.aria-current]="section() === 'payables' ? 'page' : null">
        Cuentas por pagar
      </a>
    </nav>
  `,
  styles: `
    .purchasing-tabs {
      display: flex;
      gap: 20px;
      border-bottom: 1px solid var(--cx-border);
      margin-bottom: 16px;
      overflow-x: auto;
    }
    .purchasing-tabs a,
    .purchasing-tabs .tab-soon {
      padding: 10px 4px;
      font-weight: 700;
      font-size: 14px;
      text-decoration: none;
      border-bottom: 2px solid transparent;
      white-space: nowrap;
    }
    .purchasing-tabs a {
      color: var(--cx-text-secondary);
    }
    .purchasing-tabs a:hover {
      color: var(--cx-dark);
    }
    .purchasing-tabs a.active {
      color: var(--cx-primary);
      border-bottom-color: var(--cx-primary);
    }
    .purchasing-tabs .tab-soon {
      color: #94a3b8;
      cursor: default;
    }
  `,
})
export class PurchasingNavComponent {
  readonly section = input.required<PurchasingNavSection>();
  readonly overviewPath = purchasingOverviewRoute;
  readonly purchasesPath = purchasesRoute;
  readonly suppliersPath = suppliersRoute;
  readonly expensesPath = expensesRoute;
  readonly payablesPath = payablesRoute;
}
