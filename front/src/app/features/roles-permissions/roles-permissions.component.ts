import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { CxBadge, CxBreadcrumb, CxCard, CxEmptyState, CxPageHeader } from '@creatix/components';
import { TenantPermissions, TenantUsersService } from '../../core/services/tenant-users.service';
import { homeBreadcrumb } from '../../shared/home-breadcrumb';

@Component({
  selector:'app-roles-permissions',
  imports:[CxBadge,CxBreadcrumb,CxCard,CxEmptyState,CxPageHeader],
  changeDetection:ChangeDetectionStrategy.OnPush,
  template:`
    <cx-breadcrumb [items]="breadcrumbs" />
    <cx-page-header title="Roles y permisos" description="Consulta el control de acceso empresarial." />

    @if (loading()) {
      <cx-card><cx-empty-state title="Cargando permisos" description="Consultando la matriz empresarial." /></cx-card>
    } @else if (error()) {
      <cx-card><cx-empty-state title="No fue posible cargar los permisos" [description]="error()" /></cx-card>
    } @else if (data(); as permissions) {
      <cx-card>
        <div class="current-role">
          <div><small>Tu rol empresarial</small><h2>{{ roleLabel(permissions.role) }}</h2></div>
          <cx-badge tone="info">{{ permissions.role }}</cx-badge>
        </div>
      </cx-card>

      <section class="matrix" aria-label="Matriz de roles y permisos">
        <cx-card>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Permiso</th><th>Propietario</th><th>Administrador</th><th>Miembro</th><th>Solo lectura</th></tr></thead>
              <tbody>
                @for (permission of permissionLabels; track permission.key) {
                  <tr>
                    <td><strong>{{ permission.label }}</strong><small>{{ permission.key }}</small></td>
                    @for (role of roles; track role) {
                      <td>
                        @if (hasPermission(role, permission.key)) { <span class="allowed" aria-label="Permitido">✓</span> }
                        @else { <span class="denied" aria-label="No permitido">—</span> }
                      </td>
                    }
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </cx-card>
      </section>
    }
  `,
  styles:[`
    .current-role{display:flex;justify-content:space-between;align-items:center;padding:20px}.current-role small{color:var(--cx-text-secondary);font-size:12px}.current-role h2{margin:4px 0 0;font-family:Poppins,sans-serif;font-size:22px}.matrix{margin-top:14px}.table-wrap{width:100%;height:var(--cx-table-height,420px);overflow:auto}table{width:100%;min-width:760px;border-collapse:collapse;text-align:left;font-size:13px}th{position:sticky;top:0;z-index:2;height:44px;padding:12px;background:#fafafd;color:var(--cx-text-secondary);font-size:12px;box-shadow:inset 0 -1px 0 #f0f0f5}td{height:68px;padding:12px;border-top:1px solid #f0f0f5;text-align:center}td:first-child{text-align:left}td strong{display:block;font-size:13px}td small{display:block;margin-top:3px;color:var(--cx-text-secondary);font-size:10px}.allowed{width:28px;height:28px;display:inline-grid;place-items:center;border-radius:50%;color:#047857;background:#dcfce7;font-weight:900}.denied{color:#94a3b8;font-weight:800}
    @media(max-width:680px){.current-role{padding:16px}}
  `],
})
export class RolesPermissionsComponent implements OnInit {
  private readonly usersApi=inject(TenantUsersService);
  readonly breadcrumbs = [homeBreadcrumb, { label: 'Configuración', route: '/configuracion' }, { label: 'Roles y permisos' }];
  readonly loading=signal(true);
  readonly error=signal('');
  readonly data=signal<TenantPermissions|null>(null);
  readonly roles=['OWNER','ADMIN','MEMBER','VIEWER'];
  readonly permissionLabels=[
    {key:'TENANT_VIEW',label:'Ver empresa'},
    {key:'TENANT_EDIT',label:'Editar empresa'},
    {key:'USERS_VIEW',label:'Ver usuarios'},
    {key:'USERS_MANAGE',label:'Gestionar usuarios'},
    {key:'OPERATIONS_VIEW',label:'Ver operaciones'},
    {key:'OPERATIONS_MANAGE',label:'Gestionar operaciones'},
    {key:'CATALOGS_VIEW',label:'Ver catálogos'},
    {key:'CATALOGS_MANAGE',label:'Gestionar catálogos'},
  ];

  async ngOnInit(){
    try{this.data.set(await this.usersApi.permissions())}
    catch{this.error.set('Verifica tu sesión y vuelve a intentarlo.')}
    finally{this.loading.set(false)}
  }

  roleLabel(role:string){return ({OWNER:'Propietario',ADMIN:'Administrador',MEMBER:'Miembro',VIEWER:'Solo lectura'} as Record<string,string>)[role]||role}
  hasPermission(role:string,permission:string){return (this.data()?.matrix?.[role] ?? []).includes(permission)}
}
