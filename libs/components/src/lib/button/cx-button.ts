import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

@Component({
  selector: 'cx-button',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<button [type]="type" [attr.form]="formId || null" [disabled]="disabled" [class]="'cx-button cx-button--' + variant"><ng-content /></button>`,
  styles: [`
    :host { display: inline-block }
    .cx-button { min-height: 44px; border: 0; border-radius: 14px; padding: 0 18px; font-weight: 800; cursor: pointer; transition: .2s ease }
    .cx-button:disabled { opacity: .65; cursor: wait }
    .cx-button--primary { width: 100%; color: #fff; background: var(--cx-gradient); box-shadow: 0 12px 24px rgba(124,58,237,.18) }
    .cx-button--secondary { color: var(--cx-primary); background: var(--cx-primary-soft); }
  `],
})
export class CxButton {
  @Input() type: 'button' | 'submit' = 'button';
  @Input() formId = '';
  @Input() variant: 'primary' | 'secondary' = 'primary';
  @Input() disabled = false;
}
