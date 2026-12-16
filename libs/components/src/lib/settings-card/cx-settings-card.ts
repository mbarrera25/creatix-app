import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'cx-settings-card',
  standalone: true,
  imports: [NgTemplateOutlet, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (route && !disabled) {
      <a class="tile" [routerLink]="route"><ng-container *ngTemplateOutlet="content" /></a>
    } @else {
      <button type="button" class="tile" [disabled]="disabled" (click)="clicked.emit()">
        <ng-container *ngTemplateOutlet="content" />
      </button>
    }
    <ng-template #content>
      <span class="icon" aria-hidden="true"><ng-content /></span>
      <span class="copy"><strong>{{ title }}</strong><small>{{ description }}</small></span>
      <span class="arrow" aria-hidden="true">→</span>
    </ng-template>
  `,
  styles: [`
    :host{display:block;min-width:0}
    .tile{
      position:relative;isolation:isolate;overflow:hidden;
      display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-rows:auto 1fr;
      gap:10px;align-items:start;width:100%;height:100%;min-height:150px;
      padding:16px;border:1px solid var(--cx-border);border-radius:16px;
      text-align:left;text-decoration:none;color:var(--cx-dark);background:var(--cx-surface);
      box-shadow:0 5px 15px #242b570b;
    }
    .tile::after{
      content:'';position:absolute;z-index:-1;right:-26px;bottom:-34px;width:95px;height:66px;
      border-radius:50%;transform:rotate(-28deg);background:var(--settings-decoration,#eee4ff);
    }
    .tile:not(:disabled){cursor:pointer}
    .tile:not(:disabled):hover{border-color:#bda0f8;box-shadow:0 8px 18px #5b36ad18}
    .tile:focus-visible{outline:2px solid var(--cx-primary);outline-offset:2px}
    .tile:disabled{opacity:.72}
    .icon{
      grid-column:1;display:grid;place-items:center;width:42px;height:42px;
      border-radius:12px;color:var(--settings-icon,var(--cx-primary));background:var(--settings-icon-bg,#f1eaff);
    }
    .copy{grid-column:1/-1;overflow-wrap:anywhere}
    strong,small{display:block}
    strong{font-size:16px;line-height:1.3}
    small{margin-top:5px;color:var(--cx-text-secondary);font-size:13px;line-height:1.4}
    .arrow{grid-column:2;grid-row:1;align-self:center;color:var(--cx-primary);font-size:18px}
    @media(max-width:900px){
      .tile{min-height:66px;grid-template-columns:auto minmax(0,1fr) auto;grid-template-rows:1fr;align-items:center;padding:10px}
      .copy{grid-column:2}
      .arrow{grid-column:3}
      strong{font-size:14px}
    }
  `],
})
export class CxSettingsCard {
  @Input() title = '';
  @Input() description = '';
  @Input() route?: string;
  @Input() disabled = false;
  @Output() clicked = new EventEmitter<void>();
}
