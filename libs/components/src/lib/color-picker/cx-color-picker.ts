import { ChangeDetectionStrategy, Component, computed, forwardRef, input, signal } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { cxColorHexPattern } from '../color-swatch/cx-color-swatch';

@Component({
  selector: 'cx-color-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => CxColorPicker), multi: true }],
  template: `
    <div class="pair">
      <input #picker type="color" [attr.aria-label]="'Selector de color: ' + label()" [value]="pickerValue()"
        [disabled]="disabled()" (input)="setHex(picker.value)" (blur)="touch()" />
      <input #hex type="text" [attr.aria-label]="label()" placeholder="#RRGGBB" spellcheck="false" autocomplete="off"
        [value]="value()" [disabled]="disabled()" (input)="setHex(hex.value)" (blur)="touch()" />
    </div>
  `,
  styles: [`
    :host { display:block; min-width:0 }
    .pair { display:flex; align-items:center; gap:8px }
    input { border:1px solid var(--cx-border); border-radius:9px; min-height:44px; color:var(--cx-dark); background:#fff; font:inherit }
    input[type=color] { width:54px; padding:3px; flex:0 0 auto }
    input[type=text] { padding:8px 10px; width:100%; min-width:0 }
    input:focus-visible { outline:2px solid var(--cx-primary); outline-offset:2px }
  `],
})
export class CxColorPicker implements ControlValueAccessor {
  readonly label = input('Código HEX');
  readonly value = signal('');
  readonly disabled = signal(false);
  readonly pickerValue = computed(() => {
    const hex = this.value().trim();
    return cxColorHexPattern.test(hex) ? hex.toLowerCase() : '#000000';
  });
  private change: (value: string) => void = () => {};
  private touched: () => void = () => {};

  writeValue(value: string | null) { this.value.set(value ?? ''); }
  registerOnChange(fn: (value: string) => void) { this.change = fn; }
  registerOnTouched(fn: () => void) { this.touched = fn; }
  setDisabledState(disabled: boolean) { this.disabled.set(disabled); }

  setHex(value: string) {
    this.value.set(value);
    this.change(value);
  }

  touch() { this.touched(); }
}
