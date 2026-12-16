import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { campaignsRoute } from '../../core/services/campaigns.service';
import { clientsRoute } from '../../core/services/clients.service';

export type CommercialNavSection = 'clients' | 'campaigns';

@Component({
  selector: 'app-commercial-nav',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="commercial-tabs" aria-label="Navegación comercial">
      <a [routerLink]="clientsPath" [class.active]="section() === 'clients'">Clientes</a>
      <a [routerLink]="campaignsPath" [class.active]="section() === 'campaigns'">Campañas</a>
    </nav>
  `,
  styles: `
    .commercial-tabs {
      display: flex;
      gap: 20px;
      border-bottom: 1px solid var(--cx-border);
      margin-bottom: 16px;
      overflow-x: auto;
    }
    .commercial-tabs a {
      padding: 10px 4px;
      font-weight: 700;
      color: var(--cx-text-secondary);
      text-decoration: none;
      border-bottom: 2px solid transparent;
      white-space: nowrap;
    }
    .commercial-tabs a.active {
      color: var(--cx-primary);
      border-bottom-color: var(--cx-primary);
    }
  `,
})
export class CommercialNavComponent {
  readonly section = input.required<CommercialNavSection>();
  readonly clientsPath = clientsRoute;
  readonly campaignsPath = campaignsRoute;
}
