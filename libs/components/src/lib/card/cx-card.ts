import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

@Component({
  selector: 'cx-card',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<section [class]="'cx-card cx-card--' + tone"><ng-content /></section>`,
  styles: [`
    :host { display: block; min-width: 0; }
    .cx-card { height: 100%; box-sizing: border-box; background: var(--cx-surface); border: 1px solid var(--cx-border); border-radius: var(--cx-radius-lg); box-shadow: var(--cx-shadow); }
  `],
})
export class CxCard {
  @Input() tone = 'default';
}
