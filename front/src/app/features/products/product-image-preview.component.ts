import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import { ProductImagesService } from '../../core/services/product-images.service';

@Component({
  selector: 'app-product-image-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (url(); as imageUrl) {
      <img [src]="imageUrl" [alt]="alt()" />
    } @else {
      <span class="placeholder" [attr.role]="alt() ? 'img' : null"
        [attr.aria-label]="alt() ? (failed() ? 'Imagen no disponible' : 'Cargando imagen') : null">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <rect x="3" y="3" width="18" height="18" rx="3" />
          <circle cx="9" cy="9" r="2" />
          <path d="m21 16-5-5L5 21" />
        </svg>
      </span>
    }
  `,
  styles: [`
    :host { display: block; min-width: 0; aspect-ratio: 1; background: var(--cx-bg); border: 1px solid var(--cx-border); border-radius: 12px; overflow: hidden }
    img, .placeholder { display: block; width: 100%; height: 100%; object-fit: contain }
    .placeholder { display: grid; place-items: center; color: var(--cx-text-secondary) }
    svg { width: min(45%, 48px); height: auto }
  `],
})
export class ProductImagePreviewComponent {
  private readonly api = inject(ProductImagesService);
  readonly productId = input.required<string>();
  readonly imageId = input.required<string>();
  readonly preview = input(true);
  readonly alt = input('');
  readonly url = signal('');
  readonly failed = signal(false);

  constructor() {
    effect((onCleanup) => {
      this.url.set('');
      this.failed.set(false);
      let objectUrl = '';
      const subscription = this.api.imageBlob(this.productId(), this.imageId(), this.preview()).subscribe({
        next: (blob) => {
          objectUrl = URL.createObjectURL(blob);
          this.url.set(objectUrl);
        },
        error: () => this.failed.set(true),
      });
      onCleanup(() => {
        subscription.unsubscribe();
        if (objectUrl) URL.revokeObjectURL(objectUrl);
      });
    });
  }
}
