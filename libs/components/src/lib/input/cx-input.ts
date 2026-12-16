import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

@Component({
  selector: 'cx-input',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <label class="cx-field">
      <span>{{ label }}</span>
      <ng-content />
      @if (hint) { <small>{{ hint }}</small> }
    </label>
  `,
  styles: [`
    .cx-field { display: grid; gap: 8px; color: var(--cx-dark); font-weight: 700; font-size: 14px }
    .cx-field small { color: var(--cx-error); font-weight: 700 }
  `],
})
export class CxInput {
  @Input() label = '';
  @Input() hint = '';
}
