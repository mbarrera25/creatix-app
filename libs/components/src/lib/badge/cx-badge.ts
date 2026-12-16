import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

@Component({
  selector: 'cx-badge',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span [class]="'cx-badge cx-badge--' + tone"><ng-content /></span>`,
  styles: [`
    .cx-badge { display: inline-flex; align-items: center; min-height: 26px; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 800 }
    .cx-badge--success { color: #06785b; background: #d1fae5 }
    .cx-badge--warning { color: #9a6700; background: #fef3c7 }
    .cx-badge--error { color: #b91c1c; background: #fee2e2 }
    .cx-badge--info { color: #4338ca; background: #e0e7ff }
    .cx-badge--neutral { color: #475569; background: #f1f5f9 }
    .cx-badge--primary { color: #6d28d9; background: #f1eaff }
  `],
})
export class CxBadge {
  @Input() tone: 'success' | 'warning' | 'error' | 'info' | 'neutral' | 'primary' = 'info';
}
