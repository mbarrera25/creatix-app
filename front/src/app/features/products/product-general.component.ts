import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { CxBadge, CxCard } from '@creatix/components';
import { inventoryControls, productCapabilities, supplyPreferences } from '../../core/services/products.service';
import { ProductDetailComponent } from './product-detail.component';

@Component({
  selector: 'app-product-general',
  imports: [CxBadge, CxCard],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (product(); as item) {
      <div class="general">
        <cx-card>
          <section aria-labelledby="product-information">
            <h2 id="product-information">Información del producto</h2>
            <dl>
              <div><dt>Categoría</dt><dd>{{ item.category?.name || 'Sin categoría' }}
                @if (item.category && !item.category.isActive) { <cx-badge tone="neutral">Inactiva</cx-badge> }
              </dd></div>
              <div><dt>Material</dt><dd>{{ item.material || 'Sin especificar' }}</dd></div>
              <div><dt>Unidad base</dt><dd>{{ item.baseUnit.name }} ({{ item.baseUnit.symbol }})
                @if (!item.baseUnit.isActive) { <cx-badge tone="neutral">Inactiva</cx-badge> }
              </dd></div>
              <div><dt>Descripción</dt><dd>{{ item.description || 'Sin descripción' }}</dd></div>
            </dl>
          </section>
        </cx-card>
        <cx-card>
          <section aria-labelledby="product-operations">
            <h2 id="product-operations">Operación</h2>
            <dl>
              <div><dt>Abastecimiento preferido</dt><dd>{{ supplyPreferences[item.supplyPreference] }}</dd></div>
              <div><dt>Control de inventario</dt><dd>{{ inventoryControls[item.inventoryControl] }}</dd></div>
              @for (capability of capabilities; track capability) {
                <div><dt>{{ capabilityLabels[capability] }}</dt><dd>{{ item[capability] ? 'Sí' : 'No' }}</dd></div>
              }
            </dl>
          </section>
        </cx-card>
      </div>
    }
  `,
  styles: [`
    .general { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 16px }
    section { padding: 20px; overflow-wrap: anywhere }
    h2 { margin: 0 0 16px; font-size: 17px }
    dl { margin: 0; display: grid; gap: 12px }
    dl div { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 8px; font-size: 14px }
    dt { color: var(--cx-text-secondary) }
    dd { margin: 0; white-space: pre-line }
    @media (max-width: 700px) { .general { grid-template-columns: minmax(0, 1fr) } }
  `],
})
export class ProductGeneralComponent {
  readonly product = inject(ProductDetailComponent).product;
  readonly supplyPreferences = supplyPreferences;
  readonly inventoryControls = inventoryControls;
  readonly capabilityLabels = productCapabilities;
  readonly capabilities = Object.keys(productCapabilities) as (keyof typeof productCapabilities)[];
}
