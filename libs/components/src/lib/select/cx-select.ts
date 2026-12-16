import { ChangeDetectionStrategy, Component, Input, forwardRef } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';

@Component({
  selector: 'cx-select',
  standalone: true,
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => CxSelect), multi:true }],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <label class="cx-field"><span>{{ label }}</span>
      <select [disabled]="disabled" [value]="value" (change)="onChange($event)">
        <ng-content />
      </select>
      @if (hint) { <small>{{ hint }}</small> }
    </label>
  `,
  styles: [`
    .cx-field { display:grid; gap:8px; color:var(--cx-dark); font-size:14px; font-weight:700 }
    select { width:100%; min-height:44px; border:1px solid var(--cx-border); border-radius:10px; padding:10px 12px; background:#fff; color:var(--cx-dark) }
    select:focus { outline:2px solid #a78bfa; outline-offset:2px }
    small { color:var(--cx-error); font-size:12px }
  `],
})
export class CxSelect implements ControlValueAccessor {
  @Input() label=''; @Input() hint=''; @Input() disabled=false; value='';
  private fn=(value:string)=>{};
  writeValue(value:string){this.value=value ?? ''}
  registerOnChange(fn:(value:string)=>void){this.fn=fn}
  registerOnTouched(){}
  onChange(event:Event){const value=(event.target as HTMLSelectElement).value;this.value=value;this.fn(value)}
}
