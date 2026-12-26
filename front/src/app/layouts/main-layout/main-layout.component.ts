import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterOutlet } from '@angular/router';
import { CxAvatar, CxBottomNavigation, CxDropdown, CxNavItem } from '@creatix/components';
import { AuthService } from '../../core/services/auth.service';
import { catalogTemplatesRoute } from '../../core/services/catalog-templates.service';
import { currenciesRoute } from '../../core/services/currencies.service';
import { exchangeRatesRoute } from '../../core/services/exchange-rates.service';
import { customizationLocationsRoute } from '../../core/services/customization-locations.service';
import { deliveryMethodsRoute } from '../../core/services/delivery-methods.service';
import { salesChannelsRoute } from '../../core/services/sales-channels.service';
import { cancellationReturnReasonsRoute } from '../../core/services/cancellation-return-reasons.service';
import { personalizationTechniquesRoute } from '../../core/services/personalization-techniques.service';
import { unitsOfMeasureRoute } from '../../core/services/units-of-measure.service';
import { productsRoute } from '../../core/services/products.service';
import { clientsRoute } from '../../core/services/clients.service';
import { campaignsRoute } from '../../core/services/campaigns.service';
import { purchasingBaseRoute } from '../../core/services/suppliers.service';

@Component({
  selector: 'app-main-layout',
  imports: [RouterOutlet, RouterLink, CxAvatar, CxBottomNavigation, CxDropdown],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header>
      <a class="logo" routerLink="/dashboard" aria-label="Creatix"><img src="/branding/creatix-logo.png" alt=""></a>
      <button class="tenant" routerLink="/mi-empresa"><span class="tenant-dot"></span><span><small>Empresa activa</small><b>{{ auth.tenant()?.name ?? 'Sin empresa' }}</b></span><i>⌄</i></button>
      <label class="search"><span>⌕</span><input aria-label="Búsqueda global" placeholder="Buscar pedidos, clientes..."></label>
      <button class="icon-button" aria-label="Notificaciones">♢<b></b></button>
      <div class="profile-menu">
        <button type="button" class="profile-trigger" aria-haspopup="menu" [attr.aria-expanded]="profileOpen()" (click)="profileOpen.set(!profileOpen())">
          <cx-avatar [name]="fullName()" />
          <span><small>{{ auth.user()?.email }}</small><strong>{{ profileName() }}</strong></span>
          <i aria-hidden="true">⌄</i>
        </button>
        <cx-dropdown [open]="profileOpen()">
          <button type="button" (click)="openProfile()">Mi perfil</button>
          <button type="button" (click)="openCompany()">Mi empresa</button>
          <button type="button" class="logout" (click)="auth.logout()">Cerrar sesión</button>
        </cx-dropdown>
      </div>
    </header>
    <main class="content" [class.bounded-content]="reserveNavigationSpace()" [attr.tabindex]="reserveNavigationSpace() ? 0 : null"><router-outlet /></main>
    <cx-bottom-navigation [items]="navItems" [active]="activeRoute()" (select)="navigate($event)" />
  `,
  styles: [`
    :host { display:block; min-height:100vh; --cx-header-height:76px; --cx-bottom-nav-height:72px; --cx-bottom-nav-offset:18px }
    header { height:var(--cx-header-height); position:sticky; z-index:40; top:0; display:grid; grid-template-columns:auto 220px minmax(220px,1fr) auto auto; gap:18px; align-items:center; padding:0 32px; border-bottom:1px solid var(--cx-border); background:rgba(255,255,255,.94); backdrop-filter:blur(16px)}
    .logo { display:flex; align-items:center }.logo img{height:54px;width:auto;max-width:132px;object-fit:contain}
    .tenant{height:48px;display:flex;align-items:center;gap:9px;border:1px solid var(--cx-border);border-radius:14px;padding:0 12px;background:#fff;text-align:left}.tenant-dot{width:34px;height:34px;border-radius:10px;background:var(--cx-gradient)}.tenant span{display:grid}.tenant small{color:var(--cx-text-secondary);font-size:10px}.tenant b{font-size:13px}.tenant i{margin-left:auto}
    .search{height:44px;display:flex;align-items:center;gap:8px;max-width:480px;width:100%;justify-self:end;border:1px solid var(--cx-border);border-radius:14px;padding:0 12px;color:var(--cx-text-secondary)}.search input{width:100%;border:0;outline:0;background:transparent}
    .icon-button{position:relative;width:42px;height:42px;border:1px solid var(--cx-border);border-radius:12px;background:#fff}.icon-button b{position:absolute;width:7px;height:7px;right:8px;top:8px;border-radius:50%;background:var(--cx-error)}
    .profile-menu{position:relative}.profile-trigger{height:48px;display:flex;align-items:center;gap:8px;border:0;background:none;text-align:left}.profile-trigger span{display:grid}.profile-trigger small{max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--cx-text-secondary);font-size:10px}.profile-trigger strong{font-size:12px}.profile-trigger i{color:var(--cx-text-secondary)}
    .profile-menu>cx-dropdown{position:absolute;right:0;top:54px;--cx-dropdown-right:0}cx-dropdown button{width:100%;border:0;border-radius:8px;background:#fff;padding:10px;text-align:left;font-size:12px}cx-dropdown button:hover{background:#f8fafc}cx-dropdown .logout{color:var(--cx-error)}
    .content{padding:28px 32px 118px;max-width:1500px;margin:auto}
    .content.bounded-content{height:calc(100dvh - var(--cx-header-height) - var(--cx-bottom-nav-height) - var(--cx-bottom-nav-offset) - 8px);overflow:auto;padding-bottom:20px}
    @media(max-width:900px){:host{--cx-header-height:68px}header{grid-template-columns:auto 1fr auto;padding:0 16px}.tenant,.search,.profile-trigger small{display:none}.icon-button{justify-self:end}.content{padding:20px 16px 112px}}
    @media(max-width:680px){:host{--cx-bottom-nav-height:68px;--cx-bottom-nav-offset:calc(8px + env(safe-area-inset-bottom))}}
  `],
})
export class MainLayoutComponent {
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly profileOpen = signal(false);
  readonly navItems: CxNavItem[] = [
    { label: 'Inicio', icon: '⌂', route: '/dashboard' },
    { label: 'Pedidos', icon: '▣', route: '/pedidos' },
    { label: 'Producción', icon: '◫', route: '/produccion' },
    { label: 'Inventario', icon: '▤', route: '/inventario' },
    { label: 'Ventas', icon: '◇', route: '/ventas' },
    { label: 'Compras', icon: '⊞', route: purchasingBaseRoute },
    { label: 'Configuración', icon: '⚙', route: '/configuracion' },
  ];
  activeRoute() {
    const route=this.router.url.split('?')[0];
    if (
      route === clientsRoute ||
      route.startsWith(clientsRoute + '/') ||
      route === campaignsRoute ||
      route.startsWith(campaignsRoute + '/')
    ) {
      return '/ventas';
    }
    if (route === '/pedidos' || route.startsWith('/pedidos/')) return '/pedidos';
    if (route === purchasingBaseRoute || route.startsWith(purchasingBaseRoute + '/')) return purchasingBaseRoute;
    if (route.startsWith('/inventario/')) return '/inventario';
    return route.startsWith('/configuracion/') || route === productsRoute || route.startsWith(productsRoute + '/')
      || ['/mi-empresa','/usuarios','/perfil','/sucursales','/auditoria','/configuracion','/roles-permisos'].includes(route)
      ? '/configuracion' : route;
  }
  reserveNavigationSpace() {
    return [personalizationTechniquesRoute, unitsOfMeasureRoute, customizationLocationsRoute, currenciesRoute,
      exchangeRatesRoute, deliveryMethodsRoute, salesChannelsRoute, cancellationReturnReasonsRoute, catalogTemplatesRoute, productsRoute]
      .includes(this.router.url.split(/[?#]/, 1)[0]);
  }
  navigate(route: string) { void this.router.navigate([route]); }
  fullName(){const user=this.auth.user();return `${user?.firstName ?? ''}${user?.lastName?' '+user.lastName:''}`.trim()}
  profileName(){return this.auth.user()?.firstName ?? 'Perfil'}
  openProfile(){this.profileOpen.set(false);void this.router.navigate(['/perfil'])}
  openCompany(){this.profileOpen.set(false);void this.router.navigate(['/mi-empresa'])}
  initials() {
    const user = this.auth.user();
    return `${user?.firstName?.[0] ?? 'M'}${user?.lastName?.[0] ?? 'G'}`;
  }
}
