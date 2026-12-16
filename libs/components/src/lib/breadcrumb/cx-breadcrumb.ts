import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Params, RouterLink } from '@angular/router';
import { cxChevronRightPath } from '../icons/cx-navigation-icons';

export interface CxBreadcrumbItem {
  label: string;
  route?: string;
  queryParams?: Params;
  icon?: 'home';
}

@Component({
  selector: 'cx-breadcrumb',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav aria-label="Ruta de navegación" [class.has-parent]="!!parent()">
      <ol class="trail">
        @for (item of items(); track $index; let last = $last) {
          <li>
            @if (!$first) {
              <svg class="separator" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path [attr.d]="chevronPath" />
              </svg>
            }
            @if (item.route && !last) {
              <a [routerLink]="item.route" [queryParams]="item.queryParams">
                @if (item.icon === 'home') {
                  <svg class="home" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                    <path d="m3 10 9-7 9 7M5 9v12h5v-6h4v6h5V9" />
                  </svg>
                }
                <span>{{ item.label }}</span>
              </a>
            } @else {
              <span [attr.aria-current]="last ? 'page' : null">{{ item.label }}</span>
            }
          </li>
        }
      </ol>
      @if (parent(); as item) {
        <div class="compact">
          <a [routerLink]="item.route" [queryParams]="item.queryParams">
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="m12 5-7 7 7 7m-7-7h14" />
            </svg>
            <span>Volver a {{ item.label }}</span>
          </a>
          <span class="screen-reader-text" aria-current="page">{{ current()?.label }}</span>
        </div>
      }
    </nav>
  `,
  styles: [`
    :host { display: block; min-width: 0; margin-bottom: 16px }
    nav { color: var(--cx-text-secondary); font-size: 13px; line-height: 20px }
    .trail { display: flex; flex-wrap: wrap; gap: 8px; margin: 0; padding: 0; list-style: none }
    li, a { display: flex; align-items: center; gap: 8px; min-width: 0; min-height: 24px }
    li > span, a > span { min-width: 0; overflow-wrap: anywhere }
    a { color: inherit; text-decoration: none; transition: color 160ms ease }
    a:hover, a:focus-visible { color: var(--cx-primary) }
    a:focus-visible { outline: 2px solid var(--cx-primary); outline-offset: 2px; border-radius: 2px }
    svg {
      width: 16px; height: 16px; flex: 0 0 16px;
      fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round;
    }
    .home { color: var(--cx-primary) }
    .separator { color: #94a3b8 }
    [aria-current='page'] { color: var(--cx-dark); font-weight: 600 }
    .compact { display: none }
    .screen-reader-text {
      position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0;
      overflow: hidden; clip-path: inset(50%); white-space: nowrap;
    }

    @media (max-width: 680px) {
      .has-parent .trail { display: none }
      .has-parent .compact { display: flex }
      .compact a { min-height: 44px; min-width: 44px; max-width: 100% }
    }

    @media (prefers-reduced-motion: reduce) {
      a { transition: none }
    }
  `],
})
export class CxBreadcrumb {
  readonly chevronPath = cxChevronRightPath;
  readonly items = input<readonly CxBreadcrumbItem[]>([]);
  readonly current = computed(() => this.items().at(-1));
  readonly parent = computed(() => this.items().slice(0, -1).reverse().find((item) => !!item.route));
}
