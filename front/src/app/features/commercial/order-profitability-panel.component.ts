import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  OnChanges,
  SimpleChanges,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { CxBadge, CxButton, CxCard, CxEmptyState } from '@creatix/components';
import {
  OrderCostsService,
  OrderProfitability,
} from '../../core/services/order-costs.service';

@Component({
  selector: 'app-order-profitability-panel',
  imports: [CxBadge, CxButton, CxCard, CxEmptyState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './order-profitability-panel.component.html',
  styleUrl: './order-profitability-panel.component.scss',
})
export class OrderProfitabilityPanelComponent implements OnChanges {
  private readonly service = inject(OrderCostsService);

  readonly orderId = input.required<string>();
  readonly goToCosts = output<void>();

  readonly data = signal<OrderProfitability | null>(null);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly analysisCurrency = signal<'ORDER' | 'BASE'>('ORDER');

  readonly barMetrics = computed(() => {
    const d = this.data();
    if (!d || d.profitAmount === null || Number(d.netSaleAmount) <= 0) {
      return null;
    }
    const realPct = Math.max(0, Number(d.realCostSharePercent ?? 0));
    const estPct = Math.max(0, Number(d.estimatedCostSharePercent ?? 0));
    const profPct = Number(d.profitSharePercent ?? 0);
    if (profPct >= 0) {
      const total = realPct + estPct + profPct || 100;
      return {
        isLoss: false,
        realWidth: (realPct / total) * 100,
        estWidth: (estPct / total) * 100,
        profitWidth: (profPct / total) * 100,
        realLabel: realPct,
        estLabel: estPct,
        profitLabel: profPct,
      };
    }
    // Pérdida: los costos superan la venta neta
    const totalCostPct = realPct + estPct || 100;
    return {
      isLoss: true,
      realWidth: (realPct / totalCostPct) * 100,
      estWidth: (estPct / totalCostPct) * 100,
      profitWidth: 0,
      realLabel: realPct,
      estLabel: estPct,
      profitLabel: profPct,
    };
  });

  ngOnChanges(changes: SimpleChanges) {
    if (changes['orderId'] && this.orderId()) {
      void this.load();
    }
  }

  async load() {
    const id = this.orderId();
    if (!id) return;
    this.loading.set(true);
    this.error.set('');
    try {
      const res = await this.service.getProfitability(
        id,
        this.analysisCurrency(),
      );
      this.data.set(res);
    } catch (err) {
      this.error.set(this.messageOf(err));
    } finally {
      this.loading.set(false);
    }
  }

  switchCurrency(mode: 'ORDER' | 'BASE') {
    if (this.analysisCurrency() === mode) return;
    this.analysisCurrency.set(mode);
    void this.load();
  }

  formatMoney(raw: string | number | null | undefined): string {
    if (raw === null || raw === undefined || raw === '') return '0,00';
    const num = Number(raw);
    if (!Number.isFinite(num)) return String(raw);
    return num.toLocaleString('es-VE', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  formatSignedMoney(raw: string | null | undefined): string {
    if (raw === null || raw === undefined) return '—';
    const num = Number(raw);
    if (!Number.isFinite(num)) return raw;
    const prefix = num > 0 ? '+' : num < 0 ? '-' : '';
    return `${prefix}${this.formatMoney(Math.abs(num))}`;
  }

  formatPct(raw: string | number | null | undefined): string {
    if (raw === null || raw === undefined) return '—';
    const num = Number(raw);
    if (!Number.isFinite(num)) return String(raw);
    return `${num.toLocaleString('es-VE', { minimumFractionDigits: 1, maximumFractionDigits: 2 })} %`;
  }

  private messageOf(err: unknown): string {
    if (err instanceof HttpErrorResponse) {
      const msg = err.error?.message;
      if (Array.isArray(msg)) return msg.join(' · ');
      if (typeof msg === 'string' && msg) return msg;
    }
    return 'No se pudo calcular la rentabilidad del pedido.';
  }
}
