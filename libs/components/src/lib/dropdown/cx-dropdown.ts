import { ChangeDetectionStrategy, Component, ElementRef, Input, viewChild } from '@angular/core';

@Component({
  selector: 'cx-dropdown',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div #panel class="menu" [class.open]="open" [class.floating]="floating"
      [attr.popover]="floating ? 'manual' : null" [attr.role]="floating ? 'menu' : null"
      [attr.id]="panelId" [attr.aria-labelledby]="labelledBy"><ng-content /></div>
  `,
  styles: [`
    :host { position: relative }
    .menu { position: absolute; right: var(--cx-dropdown-right, auto); z-index: 70; min-width: 180px; padding: 6px;
      border: 1px solid var(--cx-border); border-radius: 12px; background: #fff;
      box-shadow: var(--cx-shadow); opacity: 0; visibility: hidden; transform: translateY(-4px); transition: .15s }
    .menu.open { opacity: 1; visibility: visible; transform: translateY(0) }
    .menu:not(.floating):not(.open) { display: none }
    .menu.floating { position: fixed; inset: auto; margin: 0; color: var(--cx-dark);
      width: max-content; min-width: min(224px, calc(100vw - 16px)); max-width: calc(100vw - 16px);
      max-height: calc(100dvh - 16px); overflow: auto; opacity: 1; visibility: visible; transform: none; transition: none }
  `],
})
export class CxDropdown {
  @Input() open = false;
  @Input() floating = false;
  @Input() panelId?: string;
  @Input() labelledBy?: string;
  private readonly panel = viewChild.required<ElementRef<HTMLDivElement>>('panel');

  get element() {
    return this.panel().nativeElement;
  }

  showAt(anchor: HTMLElement) {
    this.element.showPopover();
    this.positionAt(anchor);
  }

  positionAt(anchor: HTMLElement) {
    const margin = 8;
    const gap = 6;
    const rect = anchor.getBoundingClientRect();
    const viewport = this.element.ownerDocument.documentElement;
    const { offsetWidth: width, offsetHeight: height } = this.element;
    const left = Math.max(margin, Math.min(rect.right - width, viewport.clientWidth - width - margin));
    const preferredTop = rect.bottom + gap + height <= viewport.clientHeight - margin
      ? rect.bottom + gap : rect.top - height - gap;
    const top = Math.max(margin, Math.min(preferredTop, viewport.clientHeight - height - margin));
    Object.assign(this.element.style, { left: `${left}px`, top: `${top}px` });
  }

  hide() {
    this.element.hidePopover();
  }
}
