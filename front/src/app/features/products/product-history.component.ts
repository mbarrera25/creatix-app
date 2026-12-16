import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, signal } from '@angular/core';
import { CxButton, CxCard, CxEmptyState, CxPagination, CxTable, CxTableToolbar } from '@creatix/components';
import { ProductHistoryPage, ProductHistoryQuery, ProductsService } from '../../core/services/products.service';
import { ProductDetailComponent } from './product-detail.component';

const initialQuery: ProductHistoryQuery = { page: 1, pageSize: 10, search: '', section: '' };

@Component({
  selector: 'app-product-history',
  imports: [DatePipe, CxButton, CxCard, CxEmptyState, CxPagination, CxTable, CxTableToolbar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './product-history.component.html',
  styleUrl: './product-history.component.scss',
})
export class ProductHistoryComponent {
  private readonly api = inject(ProductsService);
  private readonly detail = inject(ProductDetailComponent);
  private readonly refresh = signal(0);
  private readonly loaded = signal<{ productId: string; page: ProductHistoryPage } | null>(null);
  private debounce?: ReturnType<typeof setTimeout>;
  readonly query = signal(initialQuery);
  readonly term = signal('');
  readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  readonly result = computed(() => {
    const result = this.loaded();
    return result?.productId === this.detail.product()?.id ? result?.page : null;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.debounce));
    effect((onCleanup) => {
      const product = this.detail.product();
      const query = this.query();
      this.refresh();
      this.state.set('loading');
      if (!product?.canViewHistory) return;
      const request = this.api.history(product.id, query).subscribe({
        next: (page) => {
          this.loaded.set({ productId: product.id, page });
          this.state.set('ready');
        },
        error: () => this.state.set('error'),
      });
      onCleanup(() => request.unsubscribe());
    });
  }

  search(term: string) {
    this.term.set(term);
    this.cancelSearch();
    this.debounce = setTimeout(() => this.update({ page: 1 }), 200);
  }

  update(options: Partial<ProductHistoryQuery>) {
    this.cancelSearch();
    this.query.update((query) => {
      const search = this.term();
      return { ...query, ...options, search, page: search !== query.search ? 1 : options.page ?? query.page };
    });
  }

  clear() {
    this.term.set('');
    this.update({ section: '', page: 1 });
  }

  retry() {
    this.refresh.update((value) => value + 1);
  }

  private cancelSearch() {
    clearTimeout(this.debounce);
  }
}
