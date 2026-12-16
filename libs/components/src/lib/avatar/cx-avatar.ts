import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

@Component({
  selector: 'cx-avatar',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="avatar" [attr.aria-label]="name">{{ initials }}</span>`,
  styles: [`
    .avatar { width:33px; height:33px; display:grid; place-items:center; flex-shrink:0; border-radius:50%; color:#6d28d9; background:#ede9fe; font-size:12px; font-weight:800 }
  `],
})
export class CxAvatar {
  @Input() name='';
  get initials(){return this.name.split(/\s+/).filter(Boolean).slice(0,2).map(part=>part[0]).join('').toUpperCase()}
}
