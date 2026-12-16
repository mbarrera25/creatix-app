import { HttpErrorResponse } from '@angular/common/http';
import { afterRenderEffect, ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { CxBadge, CxBreadcrumb, CxButton, CxCard, CxEmptyState, CxPageHeader } from '@creatix/components';
import { filter, map } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { ProductDetail, ProductsService, productTypes, productsRoute } from '../../core/services/products.service';
import { isProductSectionAvailable, productSections, productsBreadcrumbs } from './product-navigation';

@Component({
  selector: 'app-product-detail',
  imports: [RouterLink, RouterLinkActive, RouterOutlet, CxBadge, CxBreadcrumb, CxButton, CxCard, CxEmptyState, CxPageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <cx-breadcrumb [items]="breadcrumbs()" />
    @if (product(); as item) {
      <cx-page-header class="stack-on-mobile" [title]="item.name" [description]="item.code + ' · ' + types[item.type]">
        <cx-badge [tone]="item.isActive ? 'success' : 'neutral'">{{ item.isActive ? 'Activo' : 'Inactivo' }}</cx-badge>
      </cx-page-header>
      <nav #sectionNav aria-label="Secciones de la ficha">
        @for (section of sections(); track section.path) {
          <a [routerLink]="section.path" [attr.data-section]="section.path" routerLinkActive="active" ariaCurrentWhenActive="page">{{ section.label }}</a>
        }
      </nav>
      @if (unavailableSection(); as section) {
        <cx-card>
          <cx-empty-state [title]="section === 'historial' ? 'Historial restringido' : 'Composición disponible para kits'"
            [description]="section === 'historial' ? 'Se requiere rol OWNER o ADMIN en la empresa activa.' : 'El tipo Kit permite asociar productos o variantes.'" />
        </cx-card>
      } @else {
        <router-outlet />
      }
    } @else {
      <cx-page-header title="Ficha de producto" />
      <cx-card>
        @if (error()) {
          <div role="alert"><cx-empty-state title="No se pudo abrir la ficha" [description]="error()" /></div>
          <div class="retry"><cx-button variant="secondary" (click)="retry()">Volver a intentar</cx-button></div>
        } @else {
          <div role="status"><cx-empty-state title="Cargando producto…" /></div>
        }
      </cx-card>
    }
  `,
  styles: [`
    :host { display: block; max-width: 1150px; margin-inline: auto }
    nav { display: flex; gap: 8px; overflow-x: auto; border-bottom: 1px solid var(--cx-border); margin-bottom: 20px }
    nav a { display: flex; align-items: center; flex: 0 0 auto; min-height: 44px; box-sizing: border-box; padding: 9px 16px; border-bottom: 3px solid transparent; color: var(--cx-text-secondary); font-size: 14px; font-weight: 700; text-decoration: none }
    nav a.active { border-bottom: 3px solid var(--cx-primary); color: var(--cx-primary) }
    nav a:focus-visible { outline: 2px solid var(--cx-primary); outline-offset: -3px }
    .retry { display: flex; justify-content: center; padding: 0 14px 18px }
  `],
})
export class ProductDetailComponent {
  private readonly auth = inject(AuthService);
  private readonly api = inject(ProductsService);
  private readonly route = inject(ActivatedRoute);
  private readonly params = toSignal(this.route.paramMap);
  private readonly sectionNav = viewChild<ElementRef<HTMLElement>>('sectionNav');
  private readonly sectionPath = toSignal(inject(Router).events.pipe(
    filter((event) => event instanceof NavigationEnd),
    map(() => this.route.firstChild?.routeConfig?.path),
  ), { initialValue: this.route.firstChild?.routeConfig?.path });
  private readonly refresh = signal(0);
  private readonly loaded = signal<{ tenantId: string; product: ProductDetail } | null>(null);
  readonly product = computed(() => {
    const loaded = this.loaded();
    return loaded?.tenantId === this.auth.tenant()?.id && loaded?.product.id === this.params()?.get('id')
      ? loaded?.product : null;
  });

  readonly types = productTypes;
  readonly sections = computed(() => {
    const product = this.product();
    return product ? productSections.filter((section) => isProductSectionAvailable(section, product)) : [];
  });
  private readonly currentSection = computed(() => productSections.find(({ path }) => path === this.sectionPath()));
  readonly unavailableSection = computed(() => {
    const item = this.product();
    const section = this.currentSection();
    return item && section && !isProductSectionAvailable(section, item) ? section.path : null;
  });
  readonly error = signal('');
  readonly breadcrumbs = computed(() => {
    const item = this.product();
    const section = this.currentSection();
    if (!item || !section || section.path === 'general') {
      return [...productsBreadcrumbs, { label: item?.name ?? 'Ficha' }];
    }
    return [
      ...productsBreadcrumbs,
      { label: item.name, route: `${productsRoute}/${item.id}/general` },
      { label: section.label },
    ];
  });

  constructor() {
    afterRenderEffect({
      earlyRead: () => {
        const section = this.sectionPath();
        const nav = this.sectionNav()?.nativeElement;
        const active = nav?.querySelector<HTMLElement>(`[data-section="${section}"]`);
        if (!nav || !active) return undefined;
        const viewport = nav.getBoundingClientRect();
        const tab = active.getBoundingClientRect();
        const offset = tab.left < viewport.left
          ? tab.left - viewport.left
          : Math.max(0, tab.right - viewport.right);
        return offset ? { nav, left: nav.scrollLeft + offset } : undefined;
      },
      write: (measurement) => {
        const position = measurement();
        if (position) position.nav.scrollLeft = position.left;
      },
    });
    effect((onCleanup) => {
      const tenantId = this.auth.tenant()?.id;
      const id = this.params()?.get('id');
      this.refresh();
      this.loaded.set(null);
      this.error.set('');
      if (!tenantId || !id) {
        this.error.set('Selecciona una empresa activa para consultar el producto.');
        return;
      }
      let current = true;
      onCleanup(() => { current = false; });
      const isCurrent = () => current && this.auth.tenant()?.id === tenantId && this.params()?.get('id') === id;
      void this.api.find(id).then((product) => {
        if (isCurrent()) this.loaded.set({ tenantId, product });
      }).catch((error: unknown) => {
        if (!isCurrent()) return;
        let message = 'No fue posible consultar el producto.';
        if (error instanceof HttpErrorResponse) {
          if (error.status === 403) message = 'Tu rol no tiene permiso para consultar productos.';
          if (error.status === 404) message = 'Producto no encontrado en la empresa activa.';
        }
        this.error.set(message);
      });
    });
  }

  retry() {
    this.refresh.update((value) => value + 1);
  }
}
