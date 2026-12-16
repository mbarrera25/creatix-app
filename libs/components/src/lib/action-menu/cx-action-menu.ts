import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, ElementRef, OnDestroy, computed, inject, input, output, signal, viewChild,
} from '@angular/core';
import { CxDropdown } from '../dropdown/cx-dropdown';

export interface CxMenuAction {
  id: string;
  label: string;
  description?: string;
  icon?: string;
  separatorBefore?: boolean;
  disabled?: boolean;
  destructive?: boolean;
  hidden?: boolean;
}

@Component({
  selector: 'cx-action-menu',
  imports: [CxDropdown],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button #trigger type="button" class="trigger" [id]="menuId() + '-trigger'"
      [attr.aria-label]="label()" aria-haspopup="menu" [attr.aria-expanded]="open()"
      [attr.aria-controls]="menuId()" (click)="toggle()" (keydown)="onTriggerKey($event)">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="5" r="1.5" /><circle cx="12" cy="12" r="1.5" /><circle cx="12" cy="19" r="1.5" />
      </svg>
    </button>
    <cx-dropdown [floating]="true" [panelId]="menuId()" [labelledBy]="menuId() + '-trigger'">
      @for (action of visibleActions(); track action.id; let first = $first) {
          @if (action.separatorBefore && !first) { <hr role="separator" /> }
          <button type="button" role="menuitem" tabindex="-1" class="item"
            [class.destructive]="action.destructive" [attr.aria-disabled]="action.disabled || null"
            [attr.aria-label]="action.label"
            [attr.aria-describedby]="action.description ? menuId() + '-' + action.id + '-description' : null"
            (click)="select(action)">
            @if (action.icon) {
              <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="action.icon" /></svg>
            }
            <span class="item-copy">
              {{ action.label }}
              @if (action.description) {
                <small [id]="menuId() + '-' + action.id + '-description'">{{ action.description }}</small>
              }
            </span>
          </button>
      }
    </cx-dropdown>
  `,
  styles: [`
    :host { display: inline-flex }
    .trigger { width: 40px; min-height: 40px; display: grid; place-items: center; color: #64748b;
      background: #fff; border: 1px solid var(--cx-border); border-radius: 8px }
    .trigger:hover, .trigger[aria-expanded="true"] { background: #f3ecff; border-color: #c4b5fd; color: var(--cx-primary) }
    .trigger svg { width: 19px; height: 19px; fill: currentColor }
    .item { width: 100%; min-height: 42px; display: flex; align-items: center; gap: 10px;
      border: 0; border-radius: 7px; color: #334155; background: #fff; padding: 8px 10px; text-align: left }
    .item-copy { display: grid; gap: 3px }
    .item-copy small { color: #475569; font-size: 11px }
    .item:hover, .item:focus-visible { background: #f5f3ff }
    .item.destructive { color: #b91c1c }
    .item[aria-disabled="true"] { opacity: .55; cursor: not-allowed }
    .item svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.8;
      stroke-linecap: round; stroke-linejoin: round; flex-shrink: 0 }
    hr { border: 0; border-top: 1px solid #eef0f5; margin: 4px }
  `],
})
export class CxActionMenu implements OnDestroy {
  readonly menuId = input.required<string>();
  readonly label = input('Acciones');
  readonly actions = input.required<readonly CxMenuAction[]>();
  readonly selected = output<string>();
  readonly open = signal(false);
  readonly visibleActions = computed(() => this.actions().filter((action) => !action.hidden));

  private readonly document = inject(DOCUMENT);
  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  private readonly dropdown = viewChild.required(CxDropdown);
  private listeners?: AbortController;

  toggle() {
    if (this.open()) this.close(true);
    else this.show();
  }

  onTriggerKey(event: KeyboardEvent) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    this.show(event.key === 'ArrowUp');
  }

  select(action: CxMenuAction) {
    if (action.disabled) return;
    this.close(true);
    this.selected.emit(action.id);
  }

  ngOnDestroy() {
    this.listeners?.abort();
  }

  private show(last = false) {
    const menu = this.dropdown();
    const anchor = this.trigger().nativeElement;
    const items = this.items();
    if (!items.length) return;
    if (!this.open()) {
      menu.showAt(anchor);
      this.open.set(true);
      this.listeners = new AbortController();
      const options = { signal: this.listeners.signal };
      const outside = (event: Event) => {
        if (event.target instanceof Node && !menu.element.contains(event.target) && !anchor.contains(event.target)) {
          this.close(false);
        }
      };
      this.document.addEventListener('pointerdown', outside, options);
      this.document.addEventListener('focusin', outside, options);
      this.document.addEventListener('scroll', (event) => {
        if (event.target !== menu.element) this.close(true);
      }, { ...options, capture: true });
      menu.element.addEventListener('keydown', (event) => this.onMenuKey(event), options);
      this.document.defaultView?.addEventListener('resize', () => menu.positionAt(anchor), options);
    }
    items[last ? items.length - 1 : 0].focus({ preventScroll: true });
  }

  private items() {
    return Array.from(this.dropdown().element.querySelectorAll<HTMLButtonElement>('[role=menuitem]'));
  }

  private close(restoreFocus: boolean) {
    this.listeners?.abort();
    this.dropdown().hide();
    this.open.set(false);
    if (restoreFocus) this.trigger().nativeElement.focus({ preventScroll: true });
  }

  private onMenuKey(event: KeyboardEvent) {
    if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') event.preventDefault();
      this.close(true);
      return;
    }
    const items = this.items();
    const current = items.indexOf(this.document.activeElement as HTMLButtonElement);
    const next = {
      ArrowDown: (current + 1) % items.length,
      ArrowUp: (current - 1 + items.length) % items.length,
      Home: 0,
      End: items.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    items[next]?.focus();
  }
}
