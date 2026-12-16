import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, ElementRef, EventEmitter, HostListener, Input, OnChanges,
  OnDestroy, Output, SimpleChanges, inject,
} from '@angular/core';

@Component({
  selector:'cx-drawer',
  standalone:true,
  changeDetection:ChangeDetectionStrategy.OnPush,
  template:`
    @if(open){<div class="backdrop" (click)="requestClose()"></div>
    <aside class="drawer" [class.centered]="centered" role="dialog" aria-modal="true" [attr.aria-label]="title" tabindex="-1" (keydown)="trapFocus($event)">
      <header>
        <ng-content select="[drawer-icon]" />
        <div class="heading">@if(eyebrow){<small>{{ eyebrow }}</small>}<h2>{{ title }}</h2></div>
        <button type="button" class="close" (click)="requestClose()" aria-label="Cerrar">×</button>
      </header>
      <div class="body"><ng-content /></div>
      <footer><ng-content select="[drawer-footer]" /></footer>
    </aside>}
  `,
  styles:[`
    .backdrop{position:fixed;z-index:80;inset:0;background:rgba(15,23,42,.38)}
    .drawer{position:fixed;z-index:81;top:0;right:0;width:min(var(--cx-drawer-width,440px),100%);height:100dvh;display:flex;flex-direction:column;background:#fff;box-shadow:-10px 0 30px rgba(15,23,42,.12)}
    .drawer.centered{inset:50% auto auto 50%;transform:translate(-50%,-50%);width:min(400px,calc(100% - 32px));height:auto;max-height:calc(100dvh - 32px);border-radius:14px}
    header{min-height:82px;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:18px 24px;border-bottom:1px solid var(--cx-border)}
    .heading{flex:1;min-width:0;overflow-wrap:anywhere}
    small{color:var(--cx-primary);font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.08em}
    h2{margin:4px 0 0;font-family:Poppins,sans-serif;font-size:21px}
    .close{flex:0 0 36px;height:36px;border:1px solid var(--cx-border);border-radius:9px;background:#fff;font-size:22px}
    .body{flex:var(--cx-drawer-body-flex,0 1 auto);overflow-y:auto;padding:24px}
    footer{flex-shrink:0;padding:14px 24px;border-top:1px solid var(--cx-border)}
    footer:empty{display:none}
  `],
})
export class CxDrawer implements OnChanges, OnDestroy {
  @Input() open = false;
  @Input() title = '';
  @Input() eyebrow = '';
  @Input() centered = false;
  @Output() closed = new EventEmitter<void>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly document = inject(DOCUMENT);
  private opener?: HTMLElement;
  private focusTimer?: ReturnType<typeof setTimeout>;

  @HostListener('document:keydown.escape')
  escape() {
    if (this.open) this.requestClose();
  }

  ngOnChanges(changes: SimpleChanges) {
    if (!changes['open'] && !(changes['centered'] && this.open)) return;
    clearTimeout(this.focusTimer);
    if (this.open) {
      if (changes['open']) {
        const active = this.document.activeElement;
        this.opener = active instanceof HTMLElement ? active : undefined;
      }
      this.focusTimer = setTimeout(() => {
        const panel = this.host.nativeElement.querySelector<HTMLElement>('.drawer');
        (panel?.querySelector<HTMLElement>('[data-drawer-focus]') ?? panel)?.focus();
      });
    } else {
      this.restoreFocus();
    }
  }

  ngOnDestroy() {
    clearTimeout(this.focusTimer);
    this.restoreFocus();
  }

  requestClose() {
    this.closed.emit();
  }

  trapFocus(event: KeyboardEvent) {
    if (event.key !== 'Tab') return;
    const panel = event.currentTarget as HTMLElement;
    const elements = Array.from(panel.querySelectorAll<HTMLElement>(
      'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]',
    )).filter((element) => element.getClientRects().length);
    const first = elements.at(0);
    const last = elements.at(-1);
    const active = this.document.activeElement;
    if (event.shiftKey ? active === first || active === panel : active === last) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    }
  }

  private restoreFocus() {
    if (this.opener?.isConnected) this.opener.focus({ preventScroll: true });
    this.opener = undefined;
  }
}
