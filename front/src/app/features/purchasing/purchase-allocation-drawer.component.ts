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
import { CxBadge, CxButton, CxDrawer } from '@creatix/components';
import {
  PurchaseDetail,
  PurchaseLine,
  PurchaseOrderOption,
  PurchasesService,
  formatMoneyVE,
} from '../../core/services/purchases.service';

interface AllocationRowDraft {
  uid: string;
  orderId: string;
  orderLineId: string;
  quantity: string;
  notes: string;
}

@Component({
  selector: 'app-purchase-allocation-drawer',
  imports: [FormsModule, CxDrawer, CxButton, CxBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <cx-drawer
      class="allocation-drawer"
      [open]="open()"
      title="Asignar compra a pedidos"
      (closed)="closed.emit()"
    >
      @if (line(); as l) {
        <div class="drawer-content">
          <div class="summary-strip">
            <div class="sum-item wide">
              <span class="lbl">Línea #{{ l.lineNumber }}</span>
              <strong>{{ l.descriptionSnapshot }}</strong>
              @if (l.variantLabelSnapshot) {
                <small>{{ l.variantLabelSnapshot }}</small>
              }
            </div>
            <div class="sum-item">
              <span class="lbl">Comprado</span>
              <strong class="mono">
                {{ formatQty(stats().purchasedQty) }} {{ activeUnitSymbol() }}
              </strong>
              @if (hasBaseConversion()) {
                <small class="mono">
                  Equiv.: {{ l.quantity }} {{ l.unitSymbolSnapshot }} = {{ l.baseQuantity }} {{ l.baseUnitSymbol }}
                </small>
              }
            </div>
            <div class="sum-item">
              <span class="lbl">Costo total</span>
              <strong class="mono">{{ formatMoney(l.lineSubtotal) }} {{ currencyCode() }}</strong>
            </div>
            <div class="sum-item">
              <span class="lbl">Asignado</span>
              <strong class="mono text-primary">{{ formatQty(stats().assignedQty) }} {{ activeUnitSymbol() }}</strong>
            </div>
            <div class="sum-item">
              <span class="lbl">Sin asignar</span>
              <strong class="mono" [class.text-error]="stats().overAllocated" [class.text-success]="!stats().overAllocated">
                {{ formatQty(stats().remainingQty) }} {{ activeUnitSymbol() }}
              </strong>
            </div>
          </div>

          @if (hasBaseConversion()) {
            <div class="unit-selector-box">
              <label for="alloc-unit-mode">Unidad para asignar</label>
              <select
                id="alloc-unit-mode"
                [ngModel]="unitMode()"
                (ngModelChange)="switchUnitMode($event)"
                [disabled]="saving()"
              >
                <option value="BASE">
                  {{ l.baseUnitSymbol }} — Unidad base ({{ l.baseQuantity }} {{ l.baseUnitSymbol }} disponibles)
                </option>
                <option value="PURCHASE">
                  {{ l.unitSymbolSnapshot }} — Unidad comprada ({{ l.quantity }} {{ l.unitSymbolSnapshot }})
                </option>
              </select>
            </div>
          }

          <div class="rows-head">
            <h3>Distribución por pedido</h3>
            <cx-button variant="secondary" [disabled]="saving() || loadingOrders()" (click)="addRow()">
              ＋ Agregar pedido
            </cx-button>
          </div>

          @if (loadingOrders()) {
            <p class="hint">Cargando pedidos disponibles…</p>
          } @else if (orderOptions().length === 0) {
            <p class="hint">No hay pedidos activos (borradores o confirmados) disponibles para asignar.</p>
          } @else {
            @if (rows().length === 0) {
              <p class="hint">Esta línea no tiene pedidos asignados. Usa “Agregar pedido” para distribuir unidades e importe.</p>
            } @else {
              <div class="alloc-rows">
                @for (row of rows(); track row.uid; let i = $index) {
                  <article class="alloc-card">
                    <div class="alloc-card-top">
                      <cx-badge tone="primary">Asignación #{{ i + 1 }}</cx-badge>
                      <button type="button" class="remove-link" [disabled]="saving()" (click)="removeRow(row.uid)">
                        Quitar
                      </button>
                    </div>

                    <div class="alloc-grid">
                      <label class="field span-2">
                        <span>Pedido *</span>
                        <select
                          [ngModel]="row.orderId"
                          (ngModelChange)="patchRow(row.uid, { orderId: $event, orderLineId: '' })"
                          [disabled]="saving()"
                        >
                          <option value="">Selecciona pedido…</option>
                          @for (ord of orderOptions(); track ord.id) {
                            <option [value]="ord.id">
                              {{ ord.orderNumber }} · {{ ord.clientName }} ({{ ord.status === 'CONFIRMED' ? 'Confirmado' : 'Borrador' }})
                            </option>
                          }
                        </select>
                      </label>

                      @if (linesForOrder(row.orderId).length > 0) {
                        <label class="field span-2">
                          <span>Línea del pedido (opcional)</span>
                          <select
                            [ngModel]="row.orderLineId"
                            (ngModelChange)="patchRow(row.uid, { orderLineId: $event })"
                            [disabled]="saving()"
                          >
                            <option value="">Todo el pedido (sin línea específica)</option>
                            @for (ol of linesForOrder(row.orderId); track ol.id) {
                              <option [value]="ol.id">
                                #{{ ol.lineNumber }} {{ ol.productName }} — {{ ol.variantLabel }} ({{ ol.quantity }})
                              </option>
                            }
                          </select>
                        </label>
                      }

                      <label class="field">
                        <span>Cantidad ({{ activeUnitSymbol() }}) *</span>
                        <input
                          type="text"
                          inputmode="decimal"
                          [ngModel]="row.quantity"
                          (ngModelChange)="patchRow(row.uid, { quantity: $event })"
                          [disabled]="saving()"
                        />
                      </label>

                      <div class="field cost-preview">
                        <span>Costo imputado</span>
                        <strong class="mono">{{ formatMoney(estimatedCost(row.quantity)) }} {{ currencyCode() }}</strong>
                      </div>
                    </div>
                  </article>
                }
              </div>
            }

            <div class="validation-box" [class.invalid]="stats().overAllocated">
              <span>
                @if (stats().overAllocated) {
                  Exceso detectado: la cantidad asignada supera las {{ formatQty(stats().purchasedQty) }} {{ activeUnitSymbol() }} compradas.
                } @else {
                  Validación: <strong>{{ formatQty(stats().assignedQty) }} asignadas + {{ formatQty(stats().remainingQty) }} sin asignar = {{ formatQty(stats().purchasedQty) }} {{ activeUnitSymbol() }}</strong>
                }
              </span>
              <span class="mono">{{ formatMoney(stats().unitCost) }} {{ currencyCode() }} / {{ activeUnitSymbol() }}</span>
            </div>
          }

          @if (error()) {
            <p class="error" role="alert">{{ error() }}</p>
          }
        </div>
      }

      <div drawer-footer class="drawer-actions">
        <cx-button variant="secondary" [disabled]="saving()" (click)="closed.emit()">Cancelar</cx-button>
        <cx-button [disabled]="saving() || stats().overAllocated" (click)="save()">
          {{ saving() ? 'Guardando…' : 'Guardar asignación' }}
        </cx-button>
      </div>
    </cx-drawer>
  `,
  styles: `
    .allocation-drawer { --cx-drawer-width: 560px; --cx-drawer-body-flex: 1; }
    .drawer-content { display: grid; gap: 16px; }
    .summary-strip {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
      padding: 14px;
      border-radius: 12px;
      background: #f8fafc;
      border: 1px solid var(--cx-border);
    }
    .sum-item { display: grid; gap: 2px; }
    .sum-item.wide { grid-column: 1 / -1; padding-bottom: 8px; border-bottom: 1px solid var(--cx-border); }
    .sum-item .lbl { font-size: 11px; font-weight: 600; color: var(--cx-text-secondary); }
    .sum-item strong { font-size: 14px; color: var(--cx-dark); }
    .sum-item small { font-size: 12px; color: var(--cx-text-secondary); }
    .text-primary { color: var(--cx-primary) !important; }
    .text-success { color: #15803d !important; }
    .text-error { color: var(--cx-error) !important; }

    .unit-selector-box {
      display: grid;
      gap: 6px;
      padding: 12px 14px;
      border-radius: 10px;
      background: #f5f3ff;
      border: 1px solid #ddd6fe;
    }
    .unit-selector-box label {
      font-size: 12px;
      font-weight: 700;
      color: #5b21b6;
    }
    .unit-selector-box select {
      min-height: 40px;
      padding: 8px 10px;
      border: 1px solid #c4b5fd;
      border-radius: 8px;
      background: #fff;
      color: #1e293b;
      font: inherit;
      font-size: 13px;
      font-weight: 600;
    }

    .rows-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
    .rows-head h3 { margin: 0; font-size: 15px; font-weight: 700; color: var(--cx-dark); }

    .alloc-rows { display: grid; gap: 12px; }
    .alloc-card {
      border: 1px solid var(--cx-border);
      border-radius: 12px;
      padding: 12px;
      background: #fff;
      display: grid;
      gap: 10px;
    }
    .alloc-card-top { display: flex; justify-content: space-between; align-items: center; }
    .remove-link { background: none; border: 0; color: #b91c1c; font-weight: 600; font-size: 12px; cursor: pointer; }
    .remove-link:hover { text-decoration: underline; }
    .alloc-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
    .span-2 { grid-column: 1 / -1; }
    .field { display: grid; gap: 5px; }
    .field > span { font-size: 12px; font-weight: 600; color: var(--cx-dark); }
    .field input, .field select {
      min-height: 42px;
      padding: 8px 10px;
      border: 1px solid var(--cx-border);
      border-radius: 9px;
      background: #fff;
      color: #334155;
      font: inherit;
      font-size: 13px;
      box-sizing: border-box;
      width: 100%;
    }
    .field input:focus-visible, .field select:focus-visible { outline: 2px solid #7c3aed; outline-offset: 2px; }
    .cost-preview {
      background: #f5f3ff;
      border: 1px solid #ddd6fe;
      border-radius: 9px;
      padding: 8px 10px;
      align-content: center;
    }
    .cost-preview strong { font-size: 15px; color: var(--cx-primary); }

    .validation-box {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 8px;
      padding: 12px;
      border-radius: 10px;
      background: #f5f3ff;
      border: 1px solid #ddd6fe;
      font-size: 12px;
      color: #4c1d95;
    }
    .validation-box.invalid {
      background: #fef2f2;
      border-color: #fecaca;
      color: #991b1b;
    }
    .hint { margin: 0; font-size: 13px; color: var(--cx-text-secondary); }
    .error { margin: 0; font-size: 13px; color: var(--cx-error); font-weight: 600; }
    .mono { font-variant-numeric: tabular-nums; }
    .drawer-actions { display: flex; justify-content: flex-end; gap: 10px; width: 100%; }
  `,
})
export class PurchaseAllocationDrawerComponent {
  private readonly service = inject(PurchasesService);

  readonly open = input.required<boolean>();
  readonly purchase = input<PurchaseDetail | null>(null);
  readonly line = input<PurchaseLine | null>(null);
  readonly closed = output<void>();
  readonly saved = output<PurchaseDetail>();

  readonly orderOptions = signal<PurchaseOrderOption[]>([]);
  readonly loadingOrders = signal(false);
  readonly unitMode = signal<'PURCHASE' | 'BASE'>('PURCHASE');
  readonly rows = signal<AllocationRowDraft[]>([]);
  readonly saving = signal(false);
  readonly error = signal('');

  private uidCounter = 1;

  readonly currencyCode = computed(() => this.purchase()?.currencyCode ?? '');
  readonly formatMoney = formatMoneyVE;

  readonly hasBaseConversion = computed(() => {
    const l = this.line();
    return Boolean(l?.baseUnitSymbol && l?.baseUnitFactor && l?.baseQuantity);
  });

  readonly activeUnitSymbol = computed(() => {
    const l = this.line();
    if (!l) return 'ud';
    if (this.unitMode() === 'BASE' && l.baseUnitSymbol) {
      return l.baseUnitSymbol;
    }
    return l.unitSymbolSnapshot;
  });

  readonly stats = computed(() => {
    const l = this.line();
    if (!l) {
      return {
        purchasedQty: 0,
        assignedQty: 0,
        remainingQty: 0,
        unitCost: 0,
        overAllocated: false,
      };
    }
    const purchasedQty =
      this.unitMode() === 'BASE' && l.baseQuantity
        ? this.parseNum(l.baseQuantity)
        : this.parseNum(l.quantity);
    const lineTotal = this.parseNum(l.lineSubtotal);
    const assignedQty = this.rows().reduce(
      (sum, r) => sum + Math.max(0, this.parseNum(r.quantity)),
      0,
    );
    const remainingQty = Math.max(0, purchasedQty - assignedQty);
    const unitCost = purchasedQty > 0 ? lineTotal / purchasedQty : 0;
    const overAllocated = assignedQty - purchasedQty > 0.0005;
    return {
      purchasedQty,
      assignedQty,
      remainingQty,
      unitCost,
      overAllocated,
    };
  });

  constructor() {
    effect(() => {
      const isOpen = this.open();
      const p = this.purchase();
      const l = this.line();
      if (isOpen && p && l) {
        this.error.set('');
        const useBaseByDefault = Boolean(
          l.baseUnitSymbol && l.baseUnitFactor && l.baseQuantity,
        );
        this.unitMode.set(useBaseByDefault ? 'BASE' : 'PURCHASE');

        const existing = p.allocations.filter((a) => a.purchaseLineId === l.id);
        this.rows.set(
          existing.map((a) => ({
            uid: `a-${this.uidCounter++}`,
            orderId: a.orderId,
            orderLineId: a.orderLineId ?? '',
            quantity:
              useBaseByDefault && a.baseQuantity ? a.baseQuantity : a.quantity,
            notes: a.notes ?? '',
          })),
        );
        void this.loadOrders();
      }
    });
  }

  switchUnitMode(nextMode: 'PURCHASE' | 'BASE') {
    const prevMode = this.unitMode();
    if (prevMode === nextMode) return;
    const l = this.line();
    const factor = l?.baseUnitFactor ? this.parseNum(l.baseUnitFactor) : 1;
    this.unitMode.set(nextMode);
    if (factor > 0 && factor !== 1) {
      this.rows.update((list) =>
        list.map((r) => {
          const val = this.parseNum(r.quantity);
          if (val <= 0) return r;
          const converted =
            nextMode === 'BASE' ? val * factor : val / factor;
          return { ...r, quantity: this.formatQty(converted) };
        }),
      );
    }
  }

  async loadOrders() {
    this.loadingOrders.set(true);
    try {
      const list = await this.service.getOrderOptions();
      this.orderOptions.set(list);
    } catch {
      this.orderOptions.set([]);
    } finally {
      this.loadingOrders.set(false);
    }
  }

  addRow() {
    const rem = this.stats().remainingQty;
    const defaultQty =
      this.unitMode() === 'BASE' ? Math.min(1, rem > 0 ? rem : 1) : rem > 0 ? rem : 1;
    this.rows.update((list) => [
      ...list,
      {
        uid: `a-${this.uidCounter++}`,
        orderId: '',
        orderLineId: '',
        quantity: this.formatQty(defaultQty),
        notes: '',
      },
    ]);
  }

  patchRow(uid: string, patch: Partial<AllocationRowDraft>) {
    this.rows.update((list) =>
      list.map((r) => (r.uid === uid ? { ...r, ...patch } : r)),
    );
  }

  removeRow(uid: string) {
    this.rows.update((list) => list.filter((r) => r.uid !== uid));
  }

  linesForOrder(orderId: string) {
    if (!orderId) return [];
    return this.orderOptions().find((o) => o.id === orderId)?.lines ?? [];
  }

  estimatedCost(qtyRaw: string): number {
    return Math.max(0, this.parseNum(qtyRaw)) * this.stats().unitCost;
  }

  formatQty(val: number): string {
    if (!Number.isFinite(val)) return '0';
    return Number(val.toFixed(4)).toString();
  }

  async save() {
    const p = this.purchase();
    const l = this.line();
    if (!p || !l || this.saving()) return;
    this.error.set('');

    const mode = this.hasBaseConversion() ? this.unitMode() : 'PURCHASE';
    const payload: {
      orderId: string;
      orderLineId?: string | null;
      quantity: string;
      unitMode?: 'PURCHASE' | 'BASE';
      notes?: string | null;
    }[] = [];

    for (let i = 0; i < this.rows().length; i++) {
      const r = this.rows()[i];
      if (!r.orderId) {
        this.error.set(`Asignación #${i + 1}: selecciona un pedido.`);
        return;
      }
      if (this.parseNum(r.quantity) <= 0) {
        this.error.set(`Asignación #${i + 1}: la cantidad debe ser mayor a cero.`);
        return;
      }
      payload.push({
        orderId: r.orderId,
        orderLineId: r.orderLineId || null,
        quantity: r.quantity.trim().replace(',', '.'),
        unitMode: mode,
        notes: r.notes.trim() || null,
      });
    }

    this.saving.set(true);
    try {
      const updated = await this.service.setLineAllocations(p.id, l.id, payload);
      this.saved.emit(updated);
    } catch (error) {
      this.error.set(this.messageOf(error));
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
    return 'No se pudo guardar la asignación a pedidos.';
  }
}
