import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export const cxColorHexPattern = /^#[0-9A-F]{6}$/i;

@Component({
  selector: 'cx-color-swatch',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="swatch" aria-hidden="true" [class.pattern]="pattern()" [style.background]="fill()"></span>`,
  styles: [`
    :host { display:inline-block; width:var(--cx-swatch-width, 42px); height:var(--cx-swatch-height, 42px); flex-shrink:0 }
    .swatch { display:block; width:100%; height:100%; border:1px solid #cbd5e1; border-radius:10px; background:#f8fafc }
    .pattern { background:repeating-linear-gradient(135deg,#e4dcfb 0 8px,#f9f7ff 8px 16px) }
  `],
})
export class CxColorSwatch {
  readonly tones = input<readonly string[]>([]);
  readonly pattern = input(false);
  readonly fill = computed(() => {
    const tones = this.tones();
    if (this.pattern() || !tones.length || !tones.every((tone) => cxColorHexPattern.test(tone))) return null;
    if (tones.length === 1) return tones[0];
    const stops = tones.map((tone, index) => `${tone} ${100 * index / tones.length}% ${100 * (index + 1) / tones.length}%`);
    return `linear-gradient(90deg, ${stops.join(', ')})`;
  });
}
