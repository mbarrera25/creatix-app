import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

@Component({
  selector: 'cx-page-header',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="cx-page-header">
      <div><h1>{{ title }}</h1><p>{{ description }}</p></div>
      <div class="actions"><ng-content /></div>
    </header>
  `,
  styles: [`
    .cx-page-header { display:flex; align-items:center; justify-content:space-between; gap:16px; margin:12px 0 22px }
    h1 { margin:0 0 4px; font-family:Poppins,sans-serif; font-size:30px; line-height:1.1; letter-spacing:-.6px }
    p { margin:0; color:var(--cx-text-secondary); line-height:1.5 }
    .actions { display:flex; align-items:center; gap:8px }
    @media(max-width:680px){.cx-page-header{align-items:flex-start}.actions{flex-shrink:0}}
    @media(max-width:480px){:host(.stack-on-mobile) .cx-page-header{flex-wrap:wrap;gap:12px}}
  `],
})
export class CxPageHeader { @Input() title=''; @Input() description=''; }
