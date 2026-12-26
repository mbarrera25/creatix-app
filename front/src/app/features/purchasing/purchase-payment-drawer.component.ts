import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CxButton, CxDrawer } from '@creatix/components';
import {
  ExpensesPayablesService,
  PAYMENT_METHOD_OPTIONS,
  PaymentRateDirection,
  PurchasingPaymentMethod,
} from '../../core/services/expenses-payables.service';
import {
  PurchaseDetail,
  PurchaseFormOptions,
  PurchasesService,
  formatMoneyVE,
} from '../../core/services/purchases.service';

export interface PurchasePaymentTarget {
  purchaseId: string;
  purchaseNumber: string;
  supplierName: string;
  currencyId: string;
  currencyCode: string;
  totalAmount: string;
  paidAmount: string;
  balanceAmount: string;
}

@Component({
  selector: 'app-purchase-payment-drawer',
  imports: [FormsModule, CxDrawer, CxButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <cx-drawer
      class="payment-drawer"
      [open]="open()"
      title="Registrar pago a proveedor"
      (closed)="closed.emit()"
    >
      @if (target(); as t) {
        <div class="drawer-body">
          <div class="summary-box">
            <div class="summary-head">
              <strong class="mono">#{{ t.purchaseNumber }}</strong>
              <span>{{ t.supplierName }}</span>
            </div>
            <div class="summary-kpis">
              <div>
                <span class="lbl">Total compra</span>
                <strong class="mono">{{ formatMoney(t.totalAmount) }} {{ t.currencyCode }}</strong>
              </div>
              <div>
                <span class="lbl">Pagado</span>
                <strong class="mono text-success">{{ formatMoney(t.paidAmount) }} {{ t.currencyCode }}</strong>
              </div>
              <div>
                <span class="lbl">Saldo pendiente</span>
                <strong class="mono text-primary">{{ formatMoney(t.balanceAmount) }} {{ t.currencyCode }}</strong>
              </div>
            </div>
          </div>

          <div class="form-grid">
            <label class="field">
              <span>Fecha de pago *</span>
              <input
                type="date"
                [ngModel]="paymentDate()"
                (ngModelChange)="onDateChange($event)"
                [disabled]="saving()"
              />
            </label>

            <label class="field">
              <span>Método de pago *</span>
              <select
                [ngModel]="paymentMethod()"
                (ngModelChange)="paymentMethod.set($event)"
                [disabled]="saving()"
              >
                @for (m of methodOptions; track m.value) {
                  <option [value]="m.value">{{ m.label }}</option>
                }
              </select>
            </label>

            <label class="field">
              <span>Moneda del pago *</span>
              <select
                [ngModel]="currencyId()"
                (ngModelChange)="onCurrencyChange($event)"
                [disabled]="saving() || loadingOptions()"
              >
                @for (c of currencies(); track c.id) {
                  <option [value]="c.id">{{ c.code }} — {{ c.name }}</option>
                }
              </select>
            </label>

            <label class="field">
              <span>Monto pagado ({{ selectedCurrencyCode() }}) *</span>
              <input
                type="text"
                inputmode="decimal"
                placeholder="0.00"
                [ngModel]="amount()"
                (ngModelChange)="amount.set($event)"
                [disabled]="saving()"
              />
            </label>

            @if (!isSameCurrency()) {
              <label class="field">
                <span>Tasa de cambio histórica *</span>
                <input
                  type="text"
                  inputmode="decimal"
                  placeholder="Ej. 52.40"
                  [ngModel]="exchangeRateValue()"
                  (ngModelChange)="exchangeRateValue.set($event)"
                  [disabled]="saving() || resolvingRate()"
                />
                @if (rateHint()) {
                  <small class="hint">{{ rateHint() }}</small>
                }
              </label>

              <label class="field">
                <span>Dirección de conversión</span>
                <select
                  [ngModel]="rateDirection()"
                  (ngModelChange)="rateDirection.set($event)"
                  [disabled]="saving()"
                >
                  <option value="DIVIDE">
                    Dividir {{ selectedCurrencyCode() }} ÷ tasa → {{ t.currencyCode }}
                  </option>
                  <option value="MULTIPLY">
                    Multiplicar {{ selectedCurrencyCode() }} × tasa → {{ t.currencyCode }}
                  </option>
                </select>
              </label>
            }

            <label class="field span-2">
              <span>Referencia / comprobante</span>
              <input
                type="text"
                maxlength="120"
                placeholder="Ej. PM-884411, ZELLE-9901, Transferencia #..."
                [ngModel]="reference()"
                (ngModelChange)="reference.set($event)"
                [disabled]="saving()"
              />
            </label>

            <label class="field span-2">
              <span>Notas (opcional)</span>
              <textarea
                rows="3"
                maxlength="500"
                placeholder="Observaciones del pago, banco emisor o acuerdo con el proveedor..."
                [ngModel]="notes()"
                (ngModelChange)="notes.set($event)"
                [disabled]="saving()"
              ></textarea>
            </label>
          </div>

          <div class="preview-box" [class.invalid]="preview().overpaid">
            <div class="preview-row">
              <span>Equivalente aplicado a la compra</span>
              <strong class="mono">{{ formatMoney(preview().equivalent) }} {{ t.currencyCode }}</strong>
            </div>
            <div class="preview-row">
              <span>Saldo resultante tras este pago</span>
              <strong class="mono" [class.text-error]="preview().overpaid" [class.text-success]="!preview().overpaid && preview().resultingBalance === 0">
                {{ formatMoney(preview().resultingBalance) }} {{ t.currencyCode }}
              </strong>
            </div>
            @if (preview().overpaid) {
              <p class="overpay-warn">
                El monto excede el saldo pendiente de {{ formatMoney(t.balanceAmount) }} {{ t.currencyCode }}.
              </p>
            }
          </div>

          @if (error()) {
            <p class="error" role="alert">{{ error() }}</p>
          }
        </div>
      }

      <div drawer-footer class="drawer-actions">
        <cx-button variant="secondary" [disabled]="saving()" (click)="closed.emit()">
          Cancelar
        </cx-button>
        <cx-button [disabled]="saving() || preview().overpaid" (click)="submit()">
          {{ saving() ? 'Registrando…' : 'Registrar pago' }}
        </cx-button>
      </div>
    </cx-drawer>
  `,
  styles: `
    .payment-drawer { --cx-drawer-width: 460px; --cx-drawer-body-flex: 1; }
    .drawer-body { display: grid; gap: 16px; }
    .summary-box {
      padding: 14px;
      border-radius: 12px;
      background: #f8fafc;
      border: 1px solid var(--cx-border);
      display: grid;
      gap: 10px;
    }
    .summary-head { display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap; align-items: baseline; }
    .summary-head strong { font-size: 15px; color: var(--cx-dark); }
    .summary-head span { font-size: 13px; color: var(--cx-text-secondary); font-weight: 600; }
    .summary-kpis {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 8px;
      padding-top: 8px;
      border-top: 1px solid var(--cx-border);
    }
    .summary-kpis .lbl { display: block; font-size: 11px; color: var(--cx-text-secondary); font-weight: 600; }
    .summary-kpis strong { font-size: 13px; color: var(--cx-dark); }
    .text-primary { color: var(--cx-primary) !important; }
    .text-success { color: #15803d !important; }
    .text-error { color: var(--cx-error) !important; }

    .form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
    .span-2 { grid-column: 1 / -1; }
    .field { display: grid; gap: 6px; }
    .field > span { font-size: 12px; font-weight: 700; color: var(--cx-dark); }
    .field input, .field select, .field textarea {
      width: 100%;
      box-sizing: border-box;
      min-height: 42px;
      padding: 9px 11px;
      border: 1px solid var(--cx-border);
      border-radius: 9px;
      background: #fff;
      color: #1e293b;
      font: inherit;
      font-size: 13px;
    }
    .field textarea { min-height: 76px; resize: vertical; }
    .field input:focus-visible, .field select:focus-visible, .field textarea:focus-visible {
      outline: 2px solid #7c3aed;
      outline-offset: 2px;
    }
    .hint { font-size: 11px; color: var(--cx-text-secondary); }

    .preview-box {
      padding: 12px 14px;
      border-radius: 10px;
      background: #f5f3ff;
      border: 1px solid #ddd6fe;
      display: grid;
      gap: 6px;
    }
    .preview-box.invalid { background: #fef2f2; border-color: #fecaca; }
    .preview-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 13px; color: #334155; }
    .overpay-warn { margin: 4px 0 0; font-size: 12px; font-weight: 700; color: #b91c1c; }
    .error { margin: 0; font-size: 13px; font-weight: 600; color: var(--cx-error); }
    .mono { font-variant-numeric: tabular-nums; }
    .drawer-actions { display: flex; justify-content: flex-end; gap: 10px; width: 100%; }

    @media (max-width: 520px) {
      .form-grid { grid-template-columns: 1fr; }
      .summary-kpis { grid-template-columns: 1fr; }
    }
  `,
})
export class PurchasePaymentDrawerComponent {
  private readonly purchases = inject(PurchasesService);
  private readonly ep = inject(ExpensesPayablesService);

  readonly open = input.required<boolean>();
  readonly target = input<PurchasePaymentTarget | null>(null);
  readonly closed = output<void>();
  readonly saved = output<PurchaseDetail>();

  readonly methodOptions = PAYMENT_METHOD_OPTIONS;
  readonly formatMoney = formatMoneyVE;

  readonly currencies = signal<PurchaseFormOptions['currencies']>([]);
  readonly loadingOptions = signal(false);
  readonly resolvingRate = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly rateHint = signal('');

  readonly paymentDate = signal(new Date().toISOString().slice(0, 10));
  readonly paymentMethod = signal<PurchasingPaymentMethod>('TRANSFER');
  readonly currencyId = signal('');
  readonly amount = signal('');
  readonly exchangeRateValue = signal('');
  readonly rateDirection = signal<PaymentRateDirection>('DIVIDE');
  readonly reference = signal('');
  readonly notes = signal('');

  private idempotencyKey = '';
  private optionsLoaded = false;

  readonly selectedCurrencyCode = computed(() => {
    const id = this.currencyId();
    const found = this.currencies().find((c) => c.id === id);
    return found?.code ?? this.target()?.currencyCode ?? '';
  });

  readonly isSameCurrency = computed(() => {
    const t = this.target();
    if (!t) return true;
    return !this.currencyId() || this.currencyId() === t.currencyId;
  });

  readonly preview = computed(() => {
    const t = this.target();
    if (!t) {
      return { equivalent: 0, resultingBalance: 0, overpaid: false };
    }
    const balance = this.parseNum(t.balanceAmount);
    const amt = Math.max(0, this.parseNum(this.amount()));
    let eq = amt;
    if (!this.isSameCurrency()) {
      const rate = this.parseNum(this.exchangeRateValue());
      if (rate > 0) {
        eq =
          this.rateDirection() === 'DIVIDE' ? amt / rate : amt * rate;
      } else {
        eq = 0;
      }
    }
    const eqRounded = Math.round(eq * 100) / 100;
    const overpaid = eqRounded - balance > 0.005;
    const resultingBalance = Math.max(0, Math.round((balance - eqRounded) * 100) / 100);
    return { equivalent: eqRounded, resultingBalance, overpaid };
  });

  constructor() {
    effect(() => {
      const isOpen = this.open();
      const t = this.target();
      if (isOpen && t) {
        this.error.set('');
        this.rateHint.set('');
        this.paymentDate.set(new Date().toISOString().slice(0, 10));
        this.paymentMethod.set('TRANSFER');
        this.currencyId.set(t.currencyId);
        this.amount.set(t.balanceAmount);
        this.exchangeRateValue.set('');
        this.rateDirection.set('DIVIDE');
        this.reference.set('');
        this.notes.set('');
        this.idempotencyKey =
          typeof crypto !== 'undefined' && 'randomUUID' in crypto
            ? crypto.randomUUID()
            : `pay-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        void this.ensureCurrencies();
      }
    });
  }

  private async ensureCurrencies() {
    if (this.optionsLoaded) return;
    this.loadingOptions.set(true);
    try {
      const opts = await this.purchases.getFormOptions();
      this.currencies.set(opts.currencies);
      this.optionsLoaded = true;
    } catch {
      this.currencies.set([]);
    } finally {
      this.loadingOptions.set(false);
    }
  }

  onCurrencyChange(nextCurrencyId: string) {
    this.currencyId.set(nextCurrencyId);
    const t = this.target();
    if (!t) return;
    if (nextCurrencyId === t.currencyId) {
      this.exchangeRateValue.set('');
      this.rateHint.set('');
      this.amount.set(t.balanceAmount);
      return;
    }
    void this.fetchPairRate(t.purchaseId, nextCurrencyId, this.paymentDate());
  }

  onDateChange(nextDate: string) {
    this.paymentDate.set(nextDate);
    const t = this.target();
    if (t && !this.isSameCurrency()) {
      void this.fetchPairRate(t.purchaseId, this.currencyId(), nextDate);
    }
  }

  private async fetchPairRate(
    purchaseId: string,
    currencyId: string,
    paymentDate: string,
  ) {
    this.resolvingRate.set(true);
    this.rateHint.set('Buscando tasa vigente…');
    try {
      const resolved = await this.ep.resolvePaymentRate(
        purchaseId,
        currencyId,
        paymentDate,
      );
      this.rateDirection.set(resolved.rateDirection);
      if (resolved.exchangeRateValue) {
        const cleanRate = Number(resolved.exchangeRateValue).toFixed(2);
        this.exchangeRateValue.set(cleanRate);
        this.rateHint.set(
          `Tasa sugerida (${resolved.exchangeRateSource ?? 'Catálogo'}): ${formatMoneyVE(cleanRate)}`,
        );
        // Sugerir monto exacto equivalente al saldo pendiente
        const bal = this.parseNum(this.target()?.balanceAmount);
        const rateNum = this.parseNum(cleanRate);
        if (bal > 0 && rateNum > 0) {
          const suggested =
            resolved.rateDirection === 'DIVIDE'
              ? bal * rateNum
              : bal / rateNum;
          this.amount.set(suggested.toFixed(2));
        }
      } else {
        this.exchangeRateValue.set('');
        this.rateHint.set('Sin tasa registrada para esa fecha; ingrésala manualmente.');
      }
    } catch {
      this.rateHint.set('Ingresa la tasa histórica manualmente.');
    } finally {
      this.resolvingRate.set(false);
    }
  }

  async submit() {
    const t = this.target();
    if (!t || this.saving()) return;
    this.error.set('');

    const amt = this.parseNum(this.amount());
    if (amt <= 0) {
      this.error.set('El monto del pago debe ser mayor a cero.');
      return;
    }
    if (!this.isSameCurrency() && this.parseNum(this.exchangeRateValue()) <= 0) {
      this.error.set('Indica una tasa de cambio positiva para convertir el pago.');
      return;
    }
    if (this.preview().overpaid) {
      this.error.set('El pago supera el saldo pendiente de la compra.');
      return;
    }

    this.saving.set(true);
    try {
      const updated = await this.purchases.recordPayment(
        t.purchaseId,
        {
          paymentMethod: this.paymentMethod(),
          currencyId: this.currencyId(),
          amount: this.amount().trim().replace(',', '.'),
          exchangeRateValue: this.isSameCurrency()
            ? null
            : this.exchangeRateValue().trim().replace(',', '.'),
          rateDirection: this.isSameCurrency() ? null : this.rateDirection(),
          reference: this.reference().trim() || null,
          paymentDate: this.paymentDate(),
          notes: this.notes().trim() || null,
          idempotencyKey: this.idempotencyKey,
        },
        this.idempotencyKey,
      );
      this.saved.emit(updated);
    } catch (err) {
      this.error.set(this.messageOf(err));
    } finally {
      this.saving.set(false);
    }
  }

  private parseNum(raw: string | number | null | undefined): number {
    const n = Number(String(raw ?? '0').trim().replace(',', '.'));
    return Number.isFinite(n) ? n : 0;
  }

  private messageOf(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      const msg = error.error?.message;
      if (Array.isArray(msg) && msg.length) return String(msg[0]);
      if (typeof msg === 'string' && msg) return msg;
    }
    return 'No se pudo registrar el pago al proveedor.';
  }
}
