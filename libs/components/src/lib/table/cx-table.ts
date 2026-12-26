import { ChangeDetectionStrategy, Component } from '@angular/core';
@Component({
  selector: 'cx-table',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="scroll"><ng-content /></div>`,
  styles: [`
    :host { display: block; width: 100%; min-width: 0; }
    .scroll {
      width: 100%;
      height: var(--cx-table-height, 420px);
      overflow: auto;
      border-bottom: 1px solid #eef0f5;
    }
  `],
})
export class CxTable {}
