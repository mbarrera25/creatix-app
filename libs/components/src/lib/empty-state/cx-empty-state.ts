import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
@Component({selector:'cx-empty-state',standalone:true,changeDetection:ChangeDetectionStrategy.OnPush,template:`<div class="empty"><strong>{{title}}</strong><p>{{description}}</p></div>`,styles:[`.empty{display:grid;place-items:center;min-height:180px;text-align:center;padding:24px}.empty strong{font-size:14px}.empty p{margin:6px 0 0;color:var(--cx-text-secondary);font-size:12px}`]})
export class CxEmptyState {@Input() title='No hay resultados';@Input() description=''}
