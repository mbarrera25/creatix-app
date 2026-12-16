import { ChangeDetectionStrategy, Component, Input, Output, EventEmitter } from '@angular/core';

export interface CxNavItem { label: string; icon: string; route: string }

@Component({
  selector: 'cx-bottom-navigation',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="cx-bottom-nav" aria-label="Navegación principal">
      @for (item of items; track item.route) {
        <button type="button" [class.active]="item.route === active" (click)="select.emit(item.route)" [attr.aria-current]="item.route === active ? 'page' : null">
          <span class="icon" aria-hidden="true">{{ item.icon }}</span>
          <span>{{ item.label }}</span>
        </button>
      }
    </nav>
  `,
  styles: [`
    :host { position: fixed; z-index: 50; left: 24px; right: 24px; bottom: var(--cx-bottom-nav-offset, 18px); display: block; pointer-events:none }
    .cx-bottom-nav { max-width: 900px; height: var(--cx-bottom-nav-height, 72px); margin: auto; display: grid; grid-template-columns: repeat(7, 1fr); align-items: center; padding: 7px 10px; border: 1px solid rgba(255,255,255,.22); border-radius: 28px; background: var(--cx-gradient); box-shadow: 0 18px 40px rgba(15,23,42,.22); pointer-events:auto }
    button { height: 58px; border: 0; border-radius: 20px; color: rgba(255,255,255,.82); background: transparent; display: grid; place-content: center; gap: 3px; font-size: 11px; font-weight: 800; cursor: pointer; transition: .2s ease }
    button.active { color: #fff; background: rgba(255,255,255,.16); transform: translateY(-3px) }
    .icon { font-size: 19px; line-height: 1 }
    @media (max-width: 680px) { :host { left: 8px; right: 8px; bottom: var(--cx-bottom-nav-offset, calc(8px + env(safe-area-inset-bottom))); } .cx-bottom-nav { height:var(--cx-bottom-nav-height, 68px); grid-template-columns:repeat(7,1fr); border-radius:22px; padding:6px } button{height:56px;font-size:9px;border-radius:16px}.icon{font-size:17px} }
  `],
})
export class CxBottomNavigation {
  @Input() items: CxNavItem[] = [];
  @Input() active = '';
  @Output() select = new EventEmitter<string>();
}
