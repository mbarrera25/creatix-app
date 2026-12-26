import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { CxCard } from '@creatix/components';
import { DatePipe } from '@angular/common';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { environment } from '../../../environments/environment';

interface Audit {id:string;action:string;entityType:string|null;entityId:string|null;createdAt:string}
@Component({
  selector:'app-audit',
  imports:[CxCard, DatePipe],
  changeDetection:ChangeDetectionStrategy.OnPush,
  template:`<section class="heading"><div><p>Seguridad y trazabilidad</p><h1>Auditoría</h1></div></section><cx-card><div class="list">@for(item of items();track item.id){<div class="row"><b>{{item.action}}</b><span>{{item.entityType || '-'}} · {{item.entityId || '-'}}</span><time>{{item.createdAt | date:'short'}}</time></div>}@empty{<p class="empty">No hay eventos registrados</p>}</div></cx-card>`,
  styles:[`.heading p{color:var(--cx-primary);font-size:12px;font-weight:800}.heading h1{font-family:Poppins;font-size:34px}.list{padding:8px 20px}.row{display:grid;grid-template-columns:1fr 1fr auto;gap:10px;align-items:center;min-height:62px;border-bottom:1px solid var(--cx-border);font-size:12px}.row span,time{color:var(--cx-text-secondary)}.empty{padding:20px;color:var(--cx-text-secondary)}@media(max-width:680px){.row{grid-template-columns:1fr}}`],
})
export class AuditComponent implements OnInit {
  private readonly http=inject(HttpClient); private readonly auth=inject(AuthService); readonly items=signal<Audit[]>([]);
  ngOnInit(){void this.reload()}
  async reload(){const token=this.auth.getAccessToken();const headers=token?new HttpHeaders({Authorization:`Bearer ${token}`}):undefined;this.items.set(await firstValueFrom(this.http.get<Audit[]>(`${environment.apiUrl}/tenants/active/audit`,{headers})));}
}
