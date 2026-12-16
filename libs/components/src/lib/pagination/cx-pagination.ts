import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';

@Component({
  selector: 'cx-pagination',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="pagination" [attr.aria-label]="label">
      <span aria-live="polite">{{ summary }}</span>
      <div>
        <ng-content />
        <button type="button" aria-label="Página anterior" [disabled]="busy || page <= 1" (click)="change(page - 1)">‹</button>
        <strong [attr.aria-label]="'Página ' + page + ' de ' + totalPages">{{ page }}</strong>
        <button type="button" aria-label="Página siguiente" [disabled]="busy || page >= totalPages" (click)="change(page + 1)">›</button>
      </div>
    </nav>
  `,
  styles: [`
    .pagination { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:8px; padding:13px 15px; color:var(--cx-text-secondary); font-size:12px }
    .pagination div { display:flex; align-items:center; gap:8px }
    .pagination button { width:36px; height:36px; border:1px solid var(--cx-border); border-radius:9px; background:#fff }
    .pagination button:disabled { opacity:.45 }
  `],
})
export class CxPagination {
  @Input() label = 'Paginación';
  @Input() summary = '';
  @Input() page = 1;
  @Input() totalPages = 1;
  @Input() busy = false;
  @Output() pageChange = new EventEmitter<number>();

  change(page: number) {
    if (!this.busy && page >= 1 && page <= this.totalPages) this.pageChange.emit(page);
  }
}
