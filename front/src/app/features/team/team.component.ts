import { ChangeDetectionStrategy, Component, OnInit, inject, signal, computed } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import {
  CxAvatar, CxBadge, CxBreadcrumb, CxButton, CxCard, CxDrawer, CxDropdown,
  CxEmptyState, CxInput, CxPageHeader, CxPagination, CxStatCard, CxTable,
  CxTableToolbar,
} from '@creatix/components';
import { TenantPermissions, TenantUsersService, TenantUser } from '../../core/services/tenant-users.service';
import { homeBreadcrumb } from '../../shared/home-breadcrumb';

@Component({
  selector:'app-team',
  imports:[CxAvatar,CxBadge,CxBreadcrumb,CxButton,CxCard,CxDrawer,CxDropdown,CxEmptyState,CxInput,CxPageHeader,CxPagination,CxStatCard,CxTable,CxTableToolbar,ReactiveFormsModule],
  changeDetection:ChangeDetectionStrategy.OnPush,
  template:`
    <cx-breadcrumb [items]="breadcrumb" />
    <cx-page-header title="Usuarios" description="Administra los miembros de tu equipo.">
      <cx-button type="button" (click)="openCreate()">＋ Nuevo usuario</cx-button>
    </cx-page-header>

    <section class="stats" aria-label="Resumen de usuarios">
      <cx-stat-card label="Total usuarios" [value]="users().length"><span icon>♙</span></cx-stat-card>
      <cx-stat-card label="Activos" [value]="activeCount()" tone="success"><span icon>✓</span></cx-stat-card>
      <cx-stat-card label="Inactivos" [value]="inactiveCount()" tone="neutral"><span icon>○</span></cx-stat-card>
    </section>

    <cx-card>
      <cx-table-toolbar>
        <label class="search"><span aria-hidden="true">⌕</span><input [value]="search()" (input)="setSearch($event)" aria-label="Buscar usuario" placeholder="Buscar usuario..."></label>
        <select [value]="roleFilter()" (change)="setRoleFilter($event)" aria-label="Filtrar por rol">
          <option value="">Todos los roles</option>
          <option value="OWNER">Propietario</option>
          <option value="ADMIN">Administrador</option>
          <option value="MEMBER">Miembro</option>
          <option value="VIEWER">Solo lectura</option>
        </select>
        <select [value]="statusFilter()" (change)="setStatusFilter($event)" aria-label="Filtrar por estado">
          <option value="">Todos los estados</option>
          <option value="active">Activo</option>
          <option value="inactive">Inactivo</option>
        </select>
      </cx-table-toolbar>

      @if (loading()) {
        <cx-empty-state title="Cargando usuarios" description="Obteniendo el equipo de la empresa." />
      } @else {
        <cx-table>
          <table>
            <thead><tr><th>Usuario</th><th>Correo electrónico</th><th>Rol</th><th>Estado</th><th><span class="sr-only">Acciones</span></th></tr></thead>
            <tbody>
              @for (user of pagedUsers(); track user.id) {
                <tr>
                  <td><div class="person"><cx-avatar [name]="fullName(user)" /><strong>{{ fullName(user) }}</strong></div></td>
                  <td>{{ user.email }}</td>
                  <td><cx-badge [tone]="user.role === 'OWNER' ? 'info' : 'info'">{{ roleLabel(user.role) }}</cx-badge></td>
                  <td><cx-badge [tone]="user.isActive ? 'success' : 'error'">{{ user.isActive ? 'Activo' : 'Inactivo' }}</cx-badge></td>
                  <td class="actions">
                    @if (user.role !== 'OWNER') {
                      <button type="button" class="dots" [attr.aria-label]="'Acciones para ' + fullName(user)" (click)="toggleMenu(user.id)">⋯</button>
                      <cx-dropdown [open]="menuUserId() === user.id">
                        <button type="button" (click)="openEdit(user)">Editar usuario</button>
                        <button type="button" class="danger" (click)="deactivate(user)">Desactivar</button>
                      </cx-dropdown>
                    } @else { <span class="owner-action">—</span> }
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="5"><cx-empty-state title="No hay usuarios que coincidan" description="Prueba cambiar la búsqueda o los filtros." /></td></tr>
              }
            </tbody>
          </table>
        </cx-table>
        <cx-pagination [summary]="paginationSummary()" [page]="page()" [totalPages]="totalPages()" (pageChange)="page.set($event)" />
      }
    </cx-card>

    <p class="security-note">Los usuarios únicamente tienen acceso a las empresas y funciones autorizadas.</p>

    <cx-drawer [open]="drawerOpen()" [title]="editing() ? 'Editar usuario' : 'Nuevo usuario'" eyebrow="Gestión de equipo" (closed)="closeDrawer()">
      <form [formGroup]="form" (ngSubmit)="save()" novalidate class="drawer-form">
        <div class="context"><strong>Acceso empresarial</strong><p>El rol determina las funciones disponibles para este usuario.</p></div>
        <cx-input label="Nombre" [hint]="submitted() && form.controls.firstName.invalid ? 'Ingresa un nombre' : ''">
          <input formControlName="firstName" maxlength="100" placeholder="Ej. María">
        </cx-input>
        <cx-input label="Apellido">
          <input formControlName="lastName" maxlength="100" placeholder="Ej. Pérez">
        </cx-input>
        <cx-input label="Correo electrónico" [hint]="submitted() && form.controls.email.invalid ? 'Ingresa un correo válido' : ''">
          <input formControlName="email" type="email" placeholder="usuario@correo.com">
        </cx-input>
        @if (!editing()) {
          <cx-input label="Contraseña temporal" [hint]="submitted() && form.controls.password.invalid ? 'Mínimo 8 caracteres' : ''">
            <input formControlName="password" type="password" minlength="8" placeholder="Mínimo 8 caracteres">
          </cx-input>
        }
        @if (!editing() || editing()?.role !== 'OWNER') {
          <label class="role-field">Rol empresarial
            <select formControlName="role">
              <option value="ADMIN">Administrador</option>
              <option value="MEMBER">Miembro</option>
              <option value="VIEWER">Solo lectura</option>
            </select>
          </label>
        }
        @if (error()) { <p class="drawer-error" role="alert">{{ error() }}</p> }
        <div class="drawer-actions">
          <button type="button" class="secondary" (click)="closeDrawer()">Cancelar</button>
          <cx-button type="submit" [disabled]="saving() || submitted() && form.invalid">{{ saving() ? 'Guardando...' : 'Guardar usuario' }}</cx-button>
        </div>
      </form>
    </cx-drawer>
  `,
  styles:[`
    :host{display:block}.stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-bottom:20px}
    cx-table-toolbar input, cx-table-toolbar select{min-height:44px;border:1px solid var(--cx-border);border-radius:9px;background:#fff;color:var(--cx-dark);padding:10px 12px}.search{flex:1;display:flex;align-items:center;gap:6px;min-width:140px}.search input{width:100%;border:0!important;padding-left:2px!important}.search:focus-within{outline:2px solid #a78bfa;outline-offset:2px;border-radius:9px}
    table{width:100%;min-width:760px;border-collapse:collapse;text-align:left;font-size:13px}th{height:44px;padding:12px;background:#fafafd;color:var(--cx-text-secondary);font-size:12px;font-weight:700}td{height:68px;padding:14px 12px;border-top:1px solid #f0f0f5}.person{display:flex;align-items:center;gap:9px}.person strong{font-size:13px}.actions{position:relative}.dots{width:36px;height:36px;border:1px solid var(--cx-border);border-radius:9px;background:#fff;font-size:18px}.owner-action{color:#94a3b8}cx-dropdown{right:0;top:42px}cx-dropdown button{width:100%;border:0;border-radius:8px;background:#fff;padding:9px 10px;text-align:left;font-size:12px}cx-dropdown button:hover{background:#f8fafc}cx-dropdown .danger{color:var(--cx-error)}.security-note{margin:15px 0 0;color:var(--cx-text-secondary);font-size:11px}.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
    .drawer-form{display:grid;gap:18px}.drawer-form cx-input{display:block}.drawer-form cx-input input,.role-field select{width:100%;height:44px;border:1px solid var(--cx-border);border-radius:10px;padding:0 12px}.context{padding:14px;border:1px solid #ede9fe;border-radius:12px;background:#faf7ff}.context strong{color:#6d28d9}.context p{margin:4px 0 0;color:var(--cx-text-secondary);font-size:12px}.role-field{display:grid;gap:8px;font-size:14px;font-weight:700}.drawer-error{margin:0;color:var(--cx-error);font-size:12px}.drawer-actions{display:flex;justify-content:flex-end;gap:10px;margin-top:8px}.drawer-actions .secondary{min-height:44px;border:1px solid var(--cx-border);border-radius:12px;background:#fff;padding:0 16px;font-weight:800;color:var(--cx-text-secondary)}
    @media(max-width:900px){.stats{grid-template-columns:repeat(3,minmax(0,1fr))}}
    @media(max-width:680px){.stats{gap:6px}.stats cx-stat-card{min-width:0}.stats cx-stat-card strong{font-size:20px}cx-page-header{align-items:flex-start}cx-page-header cx-button{font-size:12px}.security-note{margin-bottom:8px}}
  `],
})
export class TeamComponent implements OnInit {
  private readonly api=inject(TenantUsersService); private readonly fb=inject(FormBuilder);
  readonly breadcrumb = [homeBreadcrumb, { label: 'Configuración', route: '/configuracion' }, { label: 'Usuarios' }];
  readonly users=signal<TenantUser[]>([]); readonly loading=signal(true); readonly saving=signal(false); readonly submitted=signal(false); readonly error=signal('');
  readonly drawerOpen=signal(false); readonly editing=signal<TenantUser|null>(null); readonly menuUserId=signal<string|null>(null);
  readonly search=signal(''); readonly roleFilter=signal(''); readonly statusFilter=signal(''); readonly page=signal(1);
  readonly permissions=signal<TenantPermissions|null>(null);
  readonly form=this.fb.nonNullable.group({
    firstName:['',[Validators.required,Validators.maxLength(100)]],
    lastName:['',Validators.maxLength(100)],
    email:['',[Validators.required,Validators.email]],
    password:['',[Validators.required,Validators.minLength(8)]],
    role:['MEMBER' as 'ADMIN'|'MEMBER'|'VIEWER',Validators.required],
  });
  readonly filteredUsers=computed(()=>this.users().filter(user=>{
    const query=this.search().trim().toLowerCase();
    const matchesQuery=!query||[this.fullName(user),user.email].join(' ').toLowerCase().includes(query);
    const matchesRole=!this.roleFilter()||user.role===this.roleFilter();
    const matchesStatus=!this.statusFilter()||(this.statusFilter()==='active'?user.isActive:!user.isActive);
    return matchesQuery&&matchesRole&&matchesStatus;
  }));
  readonly totalPages=computed(()=>Math.max(1,Math.ceil(this.filteredUsers().length/8)));
  readonly pagedUsers=computed(()=>this.filteredUsers().slice((this.page()-1)*8,this.page()*8));
  readonly activeCount=computed(()=>this.users().filter(user=>user.isActive).length);
  readonly inactiveCount=computed(()=>this.users().filter(user=>!user.isActive).length);

  async ngOnInit(){await this.reload();try{this.permissions.set(await this.api.permissions())}catch{this.permissions.set(null)}}
  async reload(){this.loading.set(true);try{this.users.set(await this.api.list())}catch{this.error.set('No fue posible cargar los usuarios')}finally{this.loading.set(false)}}
  fullName(user:TenantUser){return `${user.firstName}${user.lastName?' '+user.lastName:''}`.trim()}
  roleLabel(role:string){return ({OWNER:'Propietario',ADMIN:'Administrador',MEMBER:'Miembro',VIEWER:'Solo lectura'} as Record<string,string>)[role]||role}
  setSearch(event:Event){this.search.set((event.target as HTMLInputElement).value);this.page.set(1)}
  setRoleFilter(event:Event){this.roleFilter.set((event.target as HTMLSelectElement).value);this.page.set(1)}
  setStatusFilter(event:Event){this.statusFilter.set((event.target as HTMLSelectElement).value);this.page.set(1)}
  paginationSummary(){const total=this.filteredUsers().length;if(!total)return '0 usuarios';const start=(this.page()-1)*8+1;const end=Math.min(this.page()*8,total);return `Mostrando ${start}-${end} de ${total} usuarios`}
  openCreate(){
    this.editing.set(null);this.submitted.set(false);this.error.set('');this.form.reset({firstName:'',lastName:'',email:'',password:'',role:'MEMBER'});
    this.form.controls.password.setValidators([Validators.required,Validators.minLength(8)]);
    this.form.controls.password.updateValueAndValidity();this.drawerOpen.set(true);
  }
  openEdit(user:TenantUser){
    this.menuUserId.set(null);this.editing.set(user);this.submitted.set(false);this.error.set('');
    this.form.reset({firstName:user.firstName,lastName:user.lastName??'',email:user.email,password:'',role:user.role==='OWNER'?'MEMBER':user.role});
    this.form.controls.password.clearValidators();this.form.controls.password.updateValueAndValidity();this.drawerOpen.set(true);
  }
  closeDrawer(){if(!this.saving())this.drawerOpen.set(false)}
  toggleMenu(id:string){this.menuUserId.set(this.menuUserId()===id?null:id)}
  async save(){
    this.submitted.set(true);if(this.form.invalid||this.saving())return;
    this.saving.set(true);this.error.set('');
    try{
      const value=this.form.getRawValue();
      if(this.editing()){await this.api.updateRole(this.editing()!.id,{firstName:value.firstName,lastName:value.lastName,email:value.email, ...(value.role?{role:value.role}:{})})}
      else{await this.api.create({email:value.email,firstName:value.firstName,lastName:value.lastName,password:value.password,role:value.role})}
      await this.reload();this.drawerOpen.set(false);
    }catch(error){
      if(error instanceof HttpErrorResponse){const message=error.error?.message;this.error.set(Array.isArray(message)?message.join(', '):message||'No fue posible guardar el usuario')}
      else this.error.set('No fue posible guardar el usuario');
    }finally{this.saving.set(false)}
  }
  async deactivate(user:TenantUser){this.menuUserId.set(null);if(!confirm(`¿Desactivar a ${this.fullName(user)}?`))return;try{await this.api.deactivate(user.id);await this.reload()}catch{this.error.set('No fue posible desactivar el usuario')}}
}
