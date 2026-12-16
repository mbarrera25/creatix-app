import { Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { CxCard } from '@creatix/components';

@Component({
  selector: 'app-placeholder',
  imports: [CxCard],
  template: `
    <cx-card>
      <div class="empty">
        <div class="mark">{{ route.snapshot.data['icon'] }}</div>
        <h2>{{ route.snapshot.data['title'] }}</h2>
        <p>Este módulo estará disponible en la siguiente fase de desarrollo.</p>
      </div>
    </cx-card>
  `,
  styles: [`.empty{min-height:420px;display:grid;place-content:center;text-align:center}.mark{width:64px;height:64px;margin:auto;display:grid;place-items:center;border-radius:20px;color:#fff;background:var(--cx-gradient);font-weight:800}.empty h2{margin:18px 0 4px;font-family:Poppins}.empty p{margin:0;color:var(--cx-text-secondary)}`],
})
export class PlaceholderComponent {
  readonly route = inject(ActivatedRoute);
}
