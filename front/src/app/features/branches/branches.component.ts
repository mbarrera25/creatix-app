import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { CxCard } from '@creatix/components';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { environment } from '../../../environments/environment';

interface Branch { id:string; name:string; address:string|null; phone:string|null; isActive:boolean }

@Component({
  selector: 'app-branches',
  imports: [CxCard, ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="heading"><div><p>Operaciones empresariales</p><h1>Sucursales</h1></div></section>
    <cx-card><form [formGroup]="form" (ngSubmit)="create()" novalidate><div class="grid"><label>Nombre<input formControlName="name"></label><label>Dirección<input formControlName="address"></label><label>Teléfono<input formControlName="phone"></label></div><button [disabled]="form.invalid">Agregar sucursal</button></form></cx-card>
    <cx-card><div class="list">@for (branch of branches(); track branch.id){<div class="row"><span><b>{{branch.name}}</b><small>{{branch.address || 'Sin dirección'}}</small></span><span>{{branch.phone || '-'}}</span><button type="button" (click)="deactivate(branch)">Desactivar</button></div>}@empty{<p class="empty">No hay sucursales activas</p>}</div></cx-card>
  `,
  styles:[`.heading p{color:var(--cx-primary);font-size:12px;font-weight:800}.heading h1{font-family:Poppins;font-size:34px}form{display:grid;gap:14px;padding:20px}.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}.grid label{display:grid;gap:7px;color:var(--cx-text-secondary);font-size:12px;font-weight:800}input{height:42px;border:1px solid var(--cx-border);border-radius:10px;padding:0 10px}form button{justify-self:end;min-height:42px;border:0;border-radius:10px;padding:0 14px;color:#fff;background:var(--cx-gradient);font-weight:800}.list{padding:8px 20px}.row{display:grid;grid-template-columns:1fr 1fr auto;gap:10px;align-items:center;min-height:66px;border-bottom:1px solid var(--cx-border)}.row span:first-child{display:grid}.row small{color:var(--cx-text-secondary)}.row button{border:0;background:none;color:var(--cx-error);font-weight:800}.empty{padding:20px;color:var(--cx-text-secondary)}@media(max-width:680px){.grid{grid-template-columns:1fr}.row{grid-template-columns:1fr}}`],
})
export class BranchesComponent implements OnInit {
  private readonly http=inject(HttpClient); private readonly auth=inject(AuthService); private readonly fb=inject(FormBuilder);
  readonly branches=signal<Branch[]>([]);
  readonly form=this.fb.nonNullable.group({name:['',[Validators.required,Validators.maxLength(150)]],address:['',Validators.maxLength(300)],phone:['',Validators.maxLength(30)]});
  private headers(){const token=this.auth.getAccessToken();return token?new HttpHeaders({Authorization:`Bearer ${token}`}):undefined}
  async ngOnInit(){await this.reload()}
  async reload(){this.branches.set(await firstValueFrom(this.http.get<Branch[]>(`${environment.apiUrl}/tenants/active/branches`,{headers:this.headers()})))}
  async create(){if(this.form.invalid)return;await firstValueFrom(this.http.post<Branch>(`${environment.apiUrl}/tenants/active/branches`,this.form.getRawValue(),{headers:this.headers()}));this.form.reset({name:'',address:'',phone:''});await this.reload()}
  async deactivate(branch:Branch){await firstValueFrom(this.http.patch(`${environment.apiUrl}/tenants/active/branches/${branch.id}/deactivate`,{}, {headers:this.headers()}));await this.reload()}
}
