import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { CxBadge, CxCard } from '@creatix/components';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-dashboard',
  imports: [CxCard, CxBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="heading">
      <div><p>Empresa activa · {{ tenantName() }}</p><h1>¡Hola, {{ firstName() }}!</h1><span>Esto es lo que está pasando en tu negocio hoy</span></div>
      <div class="actions"><button class="date">Este mes⌄</button><button class="new">＋ Nuevo pedido</button></div>
    </section>

    <section class="kpis" aria-label="Indicadores">
      @for (kpi of kpis; track kpi.label) {
        <cx-card><div class="kpi"><div class="kpi-icon">{{ kpi.icon }}</div><div><span>{{ kpi.label }}</span><strong>{{ kpi.value }}</strong><small [class.up]="kpi.up">{{ kpi.trend }}</small></div></div></cx-card>
      }
    </section>

    <section class="dashboard-grid">
      <cx-card><div class="chart-card"><div class="card-heading"><div><span>Ingresos</span><h3>Evolución de ventas</h3></div><b>$12.480</b></div><div class="bars" aria-label="Gráfico de ventas"><i style="height:38%"></i><i style="height:55%"></i><i style="height:46%"></i><i style="height:72%"></i><i style="height:64%"></i><i style="height:88%"></i><i style="height:78%"></i></div></div></cx-card>
      <cx-card><div class="chart-card"><div class="card-heading"><div><span>Pedidos</span><h3>Por estado</h3></div></div><div class="donut"><div><strong>84</strong><span>totales</span></div></div><div class="legend"><span><i class="violet"></i>Producción 38</span><span><i class="teal"></i>Completados 31</span><span><i class="amber"></i>Por pagar 15</span></div></div></cx-card>
    </section>

    <section class="lower-grid">
      <cx-card>
        <div class="table-card"><div class="card-heading"><div><span>Recientes</span><h3>Pedidos</h3></div><button>Ver todos</button></div>
          <div class="table">
            <div class="thead"><b>Pedido</b><b>Cliente</b><b>Entrega</b><b>Estado</b><b>Total</b></div>
            @for (order of orders; track order.number) {
              <div class="row"><span><b>{{ order.number }}</b><small>{{ order.product }}</small></span><span>{{ order.client }}</span><span>{{ order.date }}</span><span><cx-badge [tone]="order.tone">{{ order.state }}</cx-badge></span><strong>{{ order.total }}</strong></div>
            }
          </div>
        </div>
      </cx-card>
      <cx-card><div class="alerts-card"><div class="card-heading"><div><span>Atención requerida</span><h3>Alertas</h3></div></div>
        @for (alert of alerts; track alert.title) { <div class="alert"><div [class]="'alert-icon ' + alert.kind">{{ alert.icon }}</div><div><b>{{ alert.title }}</b><small>{{ alert.detail }}</small></div><span>›</span></div> }
      </div></cx-card>
    </section>
  `,
  styles: [`
    .heading{display:flex;justify-content:space-between;align-items:flex-end;margin-bottom:24px}.heading p{margin:0 0 6px;color:var(--cx-primary);font-size:12px;font-weight:800}.heading h1{margin:0 0 4px;font-family:Poppins,sans-serif;font-size:34px}.heading span{color:var(--cx-text-secondary)}
    .actions{display:flex;gap:10px}.actions button{height:44px;border-radius:12px;padding:0 15px;font-weight:800}.date{border:1px solid var(--cx-border);background:#fff}.new{border:0;color:#fff;background:var(--cx-gradient)}
    .kpis{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin-bottom:14px}.kpi{min-height:112px;padding:20px;display:flex;align-items:center;gap:14px}.kpi-icon{width:48px;height:48px;display:grid;place-items:center;border-radius:14px;color:var(--cx-primary);background:var(--cx-primary-soft);font-size:20px}.kpi div:last-child{display:grid}.kpi span{color:var(--cx-text-secondary);font-size:12px;font-weight:700}.kpi strong{font-family:Poppins;font-size:23px}.kpi small{color:var(--cx-error);font-size:11px}.kpi small.up{color:var(--cx-success)}
    .dashboard-grid{display:grid;grid-template-columns:minmax(0,1.65fr) minmax(260px,.65fr);gap:14px;margin-bottom:14px}.chart-card,.table-card,.alerts-card{padding:20px}.card-heading{display:flex;justify-content:space-between;align-items:center}.card-heading span{color:var(--cx-text-secondary);font-size:11px}.card-heading h3{margin:2px 0;font-family:Poppins;font-size:16px}.card-heading>b{font-family:Poppins;font-size:20px}
    .bars{height:160px;margin-top:16px;display:flex;align-items:flex-end;gap:18px;border-bottom:1px solid var(--cx-border);background:linear-gradient(to bottom,var(--cx-border) 1px,transparent 1px);background-size:100% 40px}.bars i{flex:1;border-radius:8px 8px 2px 2px;background:var(--cx-gradient)}
    .donut{width:150px;height:150px;margin:12px auto;display:grid;place-items:center;border-radius:50%;background:conic-gradient(var(--cx-primary) 0 38%,var(--cx-accent) 38% 75%,#fbbf24 75%)}.donut:before{content:\"\";position:absolute;width:104px;height:104px;border-radius:50%;background:#fff}.donut div{z-index:1;display:grid;text-align:center}.donut strong{font-family:Poppins;font-size:24px}.donut span{color:var(--cx-text-secondary);font-size:11px}.legend{display:flex;justify-content:center;gap:12px;flex-wrap:wrap;font-size:10px}.legend i{display:inline-block;width:7px;height:7px;border-radius:50%;margin-right:4px}.violet{background:var(--cx-primary)}.teal{background:var(--cx-accent)}.amber{background:#fbbf24}
    .lower-grid{display:grid;grid-template-columns:minmax(0,1.65fr) minmax(260px,.65fr);gap:14px}.table-card .card-heading button{border:0;color:var(--cx-primary);background:none;font-weight:800}.table{margin-top:14px}.thead,.row{display:grid;grid-template-columns:1fr 1.2fr .9fr 1fr .7fr;align-items:center;gap:8px}.thead{padding:9px 8px;color:var(--cx-text-secondary);font-size:10px}.row{min-height:62px;padding:8px;border-top:1px solid var(--cx-border);font-size:12px}.row>span:first-child{display:grid}.row small{color:var(--cx-text-secondary)}
    .alert{display:grid;grid-template-columns:42px 1fr auto;align-items:center;gap:10px;padding:12px 0;border-top:1px solid var(--cx-border)}.alert:first-of-type{margin-top:10px}.alert-icon{width:40px;height:40px;display:grid;place-items:center;border-radius:12px}.alert-icon.red{background:#fee2e2}.alert-icon.amber{background:#fef3c7}.alert-icon.violet{background:#ede9fe}.alert b,.alert small{display:block}.alert small{margin-top:3px;color:var(--cx-text-secondary)}
    @media(max-width:1050px){.kpis{grid-template-columns:repeat(2,1fr)}.dashboard-grid,.lower-grid{grid-template-columns:1fr}.thead{display:none}.row{grid-template-columns:1fr 1fr}.row>span:nth-child(2),.row>span:nth-child(3){display:none}}
    @media(max-width:680px){.heading{align-items:flex-start}.heading h1{font-size:27px}.heading>div:first-child span{display:none}.actions .date{display:none}.kpis{grid-template-columns:1fr 1fr}.kpi{padding:12px}.kpi-icon{display:none}.kpi strong{font-size:18px}.dashboard-grid{grid-template-columns:1fr}.bars{gap:8px}.row{grid-template-columns:1.2fr 1fr}.row>span:nth-child(4){display:none}}
  `],
})
export class DashboardComponent {
  private readonly auth = inject(AuthService);
  firstName() { return this.auth.user()?.firstName ?? 'Mariana'; }
  tenantName() { return this.auth.tenant()?.name ?? 'Sin empresa'; }
  kpis = [
    { icon: '$', label: 'Ventas del mes', value: '$12.480', trend: '↑ 12.5% vs mes anterior', up: true },
    { icon: '▣', label: 'Pedidos activos', value: '84', trend: '↑ 8 nuevos esta semana', up: true },
    { icon: '◫', label: 'Pendientes por producir', value: '23', trend: '6 con prioridad alta', up: false },
    { icon: '✓', label: 'Pendientes por entregar', value: '15', trend: '4 para esta semana', up: false },
    { icon: '◉', label: 'Cuentas por cobrar', value: '$3.260', trend: '5 facturas pendientes', up: false },
    { icon: '↗', label: 'Ganancia estimada', value: '$4.820', trend: '↑ 9.2% estimado', up: true },
  ];
  orders = [
    { number:'#PED-084', product:'Taza personalizada', client:'Ana Rodríguez', date:'16 Dic', state:'Producción', tone:'info' as const, total:'$124' },
    { number:'#PED-083', product:'Camiseta DTF', client:'Luis Pérez', date:'17 Dic', state:'Pago pendiente', tone:'warning' as const, total:'$86' },
    { number:'#PED-082', product:'Bordado corporativo', client:'Hotel Luna', date:'18 Dic', state:'Completado', tone:'success' as const, total:'$340' },
  ];
  alerts = [
    { icon:'!', kind:'red', title:'Pedidos próximos a vencer', detail:'4 pedidos vencen en las próximas 48h' },
    { icon:'▤', kind:'amber', title:'Bajo inventario', detail:'Vinil negro y tazas quedan por debajo del mínimo' },
    { icon:'$', kind:'violet', title:'Pagos pendientes', detail:'5 cuentas por cobrar requieren seguimiento' },
  ];
}
