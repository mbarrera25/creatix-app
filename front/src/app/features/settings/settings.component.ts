import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { CxBreadcrumb, CxEmptyState, CxSettingsCard } from '@creatix/components';
import { catchError, defer, map, of, startWith, switchMap } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { TenantPermissions, TenantUsersService } from '../../core/services/tenant-users.service';
import { homeBreadcrumb } from '../../shared/home-breadcrumb';
import { authorizedSettings, searchSettings, SettingsGroup } from './settings-directory';
import { SettingsIcon, settingsIcons } from './settings-icons';

interface SettingsAccess {
  tenantId: string | undefined;
  status: 'loading' | 'ready' | 'error';
  permissions: TenantPermissions | null;
}

@Component({
  selector: 'app-settings',
  imports: [NgTemplateOutlet, CxBreadcrumb, CxEmptyState, CxSettingsCard],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './settings.component.html',
  styleUrl: './settings.component.scss',
})
export class SettingsComponent {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthService);
  private readonly users = inject(TenantUsersService);
  private readonly tenantId = computed(() => this.auth.tenant()?.id);
  private readonly retry = signal(0);
  private readonly access = toSignal(toObservable(computed(() => ({
    tenantId: this.tenantId(), attempt: this.retry(),
  }))).pipe(
    switchMap(({ tenantId }) => {
      if (!tenantId) return of<SettingsAccess>({ tenantId, status: 'ready', permissions: null });
      return defer(() => this.users.permissions()).pipe(
        map((permissions): SettingsAccess => ({ tenantId, status: 'ready', permissions })),
        catchError(() => of<SettingsAccess>({ tenantId, status: 'error', permissions: null })),
        startWith<SettingsAccess>({ tenantId, status: 'loading', permissions: null }),
      );
    }),
  ));
  private readonly params = toSignal(this.route.queryParamMap, { requireSync: true });

  readonly icons = settingsIcons;
  readonly mobileCollapsed = signal(false);
  readonly query = computed(() => this.params().get('buscar') ?? '');
  readonly searching = computed(() => this.query().trim().length > 0);
  readonly loading = computed(() => {
    const access = this.access();
    return !access || access.tenantId !== this.tenantId() || access.status === 'loading';
  });
  readonly failed = computed(() => !this.loading() && this.access()?.status === 'error');
  readonly groups = computed(() => this.loading() ? [] : authorizedSettings(this.access()?.permissions ?? null));
  readonly selected = computed<SettingsGroup | undefined>(() => {
    const groups = this.groups();
    const id = this.params().get('grupo') ?? 'productos';
    return groups.find(group => group.id === id) ?? groups[0];
  });
  readonly results = computed(() => searchSettings(this.groups(), this.query()));
  readonly resultCount = computed(() => this.results().reduce((sum, group) => sum + group.options.length, 0));
  readonly breadcrumbs = computed(() => {
    const current = this.searching() ? 'Búsqueda' : this.selected()?.label;
    const root = { label: 'Configuración', route: '/configuracion' };
    return current ? [homeBreadcrumb, root, { label: current }] : [homeBreadcrumb, root];
  });

  iconPath(icon: SettingsIcon) {
    return settingsIcons[icon];
  }

  selectGroup(group: SettingsGroup, toggle = false) {
    const isOpen = group.id === this.selected()?.id && !this.mobileCollapsed();
    this.mobileCollapsed.set(toggle && isOpen);
    this.updateLocation(group.id, '');
  }

  search(value: string) {
    this.mobileCollapsed.set(false);
    this.updateLocation(this.params().get('grupo'), value);
  }

  retryAccess() {
    this.retry.update(attempt => attempt + 1);
  }

  private updateLocation(group: string | null, query: string) {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { grupo: group, buscar: query || null },
      replaceUrl: true,
    });
  }
}
