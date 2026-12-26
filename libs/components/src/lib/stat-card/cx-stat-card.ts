import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

@Component({
  selector: 'cx-stat-card',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article class="stat-card">
      <div class="icon" [class]="tone"><ng-content select="[icon]" /></div>
      <div><small>{{ label }}</small><strong>{{ value }}</strong></div>
    </article>
  `,
  styles: [`
    :host { display:block; min-width:0 }
    .stat-card { height:100%; box-sizing:border-box; min-height:96px; display:flex; align-items:center; gap:12px; padding:16px; border:1px solid var(--cx-border); border-radius:14px; background:var(--cx-surface) }
    .icon { width:39px; height:39px; display:grid; place-items:center; flex-shrink:0; border-radius:11px; color:var(--cx-primary); background:#f1eaff }
    .icon ::ng-deep svg { width:20px; height:20px; fill:none; stroke:currentColor; stroke-width:1.8; stroke-linecap:round; stroke-linejoin:round; display:block }
    .icon.success { color:#059669; background:#dcfce7 }
    .icon.warning { color:#d97706; background:#fef3c7 }
    .icon.neutral { color:var(--cx-text-secondary); background:#f1f5f9 }
    .icon.info { color:#4f46e5; background:#e0e7ff }
    small { display:block; color:var(--cx-text-secondary); font-size:12px }
    strong { display:block; margin-top:5px; font-family:Poppins,sans-serif; font-size:var(--cx-stat-value-size,25px); line-height:1 }
    @media (max-width:600px) {
      :host(.compact-mobile) .stat-card { min-height:104px; display:grid; gap:6px; padding:9px }
      :host(.compact-mobile) .icon { width:31px; height:31px }
      :host(.compact-mobile) small { font-size:11px; line-height:1.15 }
      :host(.compact-mobile) strong { font-size:var(--cx-stat-value-size,22px) }
    }
    :host(.uniform) { display:grid }
    :host(.uniform) .stat-card { align-items:start; align-content:start }
    :host(.uniform) .stat-card > :last-child { min-width:0; overflow-wrap:anywhere }
    :host(.uniform) small, :host(.uniform) strong { line-height:1.2; min-block-size:2lh }
  `],
})
export class CxStatCard { @Input() label=''; @Input() value: number|string=0; @Input() tone='primary'; }
