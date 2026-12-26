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
  PurchaseDetail,
  PurchaseLine,
  PurchaseReceptionWarehouseOption,
  PurchasesService,
} from '../../core/services/purchases.service';

interface ReceptionLineDraft {
  purchaseLineId: string;
  description: string;
  variantLabel: string | null;
  unitSymbol: string;
  purchasedQty: number;
  receivedQty: number;
  pendingQty: number;
  quantityToReceive: string;
}

@Component({
  selector: 'app-purchase-reception-drawer',
  imports: [FormsModule, CxDrawer, CxButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <cx-drawer
      class="reception-drawer"
      [open]="open()"
      title="Registrar recepción"
      (closed)="closed.emit()"
    >
      @if (purchase(); as p) {
        <div class="drawer-content">
          <p class="drawer-sub">
            Compra <strong class="mono">#{{ p.purchaseNumber }}</strong> · {{ p.supplierName }}
          </p>

          @if (loadingOptions()) {
            <p class="hint">Cargando almacenes físicos…</p>
          } @else if (warehouses().length === 0) {
            <p class="error" role="alert">
              No hay almacenes físicos activos en la empresa. Configura un almacén en Inventario antes de registrar recepciones.
            </p>
          } @else {
            <div class="grid-2">
              <label class="field">
                <span>Almacén físico *</span>
                <select
                  [ngModel]="warehouseId()"
                  (ngModelChange)="onWarehouseChange($event)"
                  [disabled]="saving()"
                >
                  @for (wh of warehouses(); track wh.id) {
                    <option [value]="wh.id">{{ wh.name }} ({{ wh.code }})</option>
                  }
                </select>
              </label>

              <label class="field">
                <span>Fecha de recepción *</span>
                <input
                  type="date"
                  [ngModel]="receptionDate()"
                  (ngModelChange)="receptionDate.set($event)"
                  [disabled]="saving()"
                />
              </label>
            </div>

            @if (selectedLocations().length > 1) {
              <label class="field">
                <span>Ubicación interna</span>
                <select
                  [ngModel]="locationId()"
                  (ngModelChange)="locationId.set($event)"
                  [disabled]="saving()"
                >
                  @for (loc of selectedLocations(); track loc.id) {
                    <option [value]="loc.id">{{ loc.name }} ({{ loc.code }})</option>
                  }
                </select>
              </label>
            }

            <label class="field">
              <span>Referencia / Guía de despacho</span>
              <input
                type="text"
                maxlength="120"
                placeholder="Ej. GUIA-458 / Nota de entrega"
                [ngModel]="reference()"
                (ngModelChange)="reference.set($event)"
                [disabled]="saving()"
              />
            </label>

            <div class="lines-head">
              <h3>Productos pendientes</h3>
              <button type="button" class="inline-action" [disabled]="saving()" (click)="receiveAll()">
                Recibir todo
              </button>
            </div>

            @if (draftLines().length === 0) {
              <p class="hint">
                No quedan productos controlados en inventario pendientes de recepción en esta compra. (Los artículos libres, servicios y consumo interno no generan entrada de stock.)
              </p>
            } @else {
              <div class="rec-cards">
                @for (item of draftLines(); track item.purchaseLineId) {
                  <article class="rec-card">
                    <div class="rec-title">
                      <strong>{{ item.description }}</strong>
                      @if (item.variantLabel) {
                        <span class="sub">{{ item.variantLabel }}</span>
                      }
                    </div>
                    <div class="rec-metrics mono">
                      <span>Comprada: <strong>{{ formatQty(item.purchasedQty) }}</strong></span>
                      <span>Recibida: <strong>{{ formatQty(item.receivedQty) }}</strong></span>
                      <span class="pending">Pendiente: <strong>{{ formatQty(item.pendingQty) }}</strong></span>
                    </div>
                    <label class="rec-input-row">
                      <span>Cantidad a recibir ahora ({{ item.unitSymbol }})</span>
                      <input
                        type="text"
                        inputmode="decimal"
                        [ngModel]="item.quantityToReceive"
                        (ngModelChange)="patchQty(item.purchaseLineId, $event)"
                        [disabled]="saving()"
                      />
                    </label>
                  </article>
                }
              </div>
            }

            <label class="field">
              <span>Notas de recepción (opcional)</span>
              <textarea
                rows="2"
                maxlength="1000"
                placeholder="Observaciones del ingreso físico…"
                [ngModel]="notes()"
                (ngModelChange)="notes.set($event)"
                [disabled]="saving()"
              ></textarea>
            </label>
          }

          @if (error()) {
            <p class="error" role="alert">{{ error() }}</p>
          }
        </div>
      }

      <div drawer-footer class="drawer-actions">
        <cx-button variant="secondary" [disabled]="saving()" (click)="closed.emit()">Cancelar</cx-button>
        <cx-button [disabled]="saving() || warehouses().length === 0 || draftLines().length === 0" (click)="submit()">
          {{ saving() ? 'Registrando…' : 'Confirmar recepción' }}
        </cx-button>
      </div>
    </cx-drawer>
  `,
  styles: `
    .reception-drawer { --cx-drawer-width: 460px; --cx-drawer-body-flex: 1; }
    .drawer-content { display: grid; gap: 14px; }
    .drawer-sub { margin: 0; font-size: 13px; color: var(--cx-text-secondary); }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .field { display: grid; gap: 5px; }
    .field > span { font-size: 12px; font-weight: 600; color: var(--cx-dark); }
    .field input, .field select, .field textarea {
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
    .field textarea { min-height: 68px; resize: vertical; }
    .field input:focus-visible, .field select:focus-visible, .field textarea:focus-visible { outline: 2px solid #7c3aed; outline-offset: 2px; }
    .lines-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding-top: 8px;
      border-top: 1px solid var(--cx-border);
    }
    .lines-head h3 { margin: 0; font-size: 15px; font-weight: 700; color: var(--cx-dark); }
    .inline-action { background: none; border: 0; padding: 0; color: var(--cx-primary); font-weight: 700; font-size: 13px; cursor: pointer; }
    .inline-action:hover { text-decoration: underline; }
    .rec-cards { display: grid; gap: 10px; }
    .rec-card {
      border: 1px solid var(--cx-border);
      border-radius: 12px;
      padding: 12px;
      background: #f8fafc;
      display: grid;
      gap: 8px;
    }
    .rec-title { display: grid; gap: 2px; }
    .rec-title strong { font-size: 14px; color: var(--cx-dark); }
    .rec-title .sub { font-size: 12px; color: var(--cx-text-secondary); }
    .rec-metrics {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 6px;
      font-size: 12px;
      color: var(--cx-text-secondary);
    }
    .rec-metrics .pending { color: #b45309; }
    .rec-input-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      padding-top: 6px;
      border-top: 1px solid var(--cx-border);
      font-size: 12px;
      font-weight: 600;
      color: var(--cx-dark);
    }
    .rec-input-row input {
      width: 104px;
      min-height: 38px;
      padding: 6px 10px;
      border: 1px solid var(--cx-border);
      border-radius: 8px;
      background: #fff;
      text-align: right;
      font: inherit;
      font-variant-numeric: tabular-nums;
      box-sizing: border-box;
    }
    .rec-input-row input:focus-visible { outline: 2px solid #7c3aed; outline-offset: 2px; }
    .hint { margin: 0; font-size: 13px; color: var(--cx-text-secondary); }
    .error { margin: 0; font-size: 13px; color: var(--cx-error); font-weight: 600; }
    .mono { font-variant-numeric: tabular-nums; }
    .drawer-actions { display: flex; justify-content: flex-end; gap: 10px; width: 100%; }
  `,
})
export class PurchaseReceptionDrawerComponent {
  private readonly service = inject(PurchasesService);

  readonly open = input.required<boolean>();
  readonly purchase = input<PurchaseDetail | null>(null);
  readonly closed = output<void>();
  readonly saved = output<PurchaseDetail>();

  readonly warehouses = signal<PurchaseReceptionWarehouseOption[]>([]);
  readonly loadingOptions = signal(false);
  readonly warehouseId = signal('');
  readonly locationId = signal('');
  readonly receptionDate = signal(new Date().toISOString().slice(0, 10));
  readonly reference = signal('');
  readonly notes = signal('');
  readonly draftLines = signal<ReceptionLineDraft[]>([]);
  readonly saving = signal(false);
  readonly error = signal('');

  private idempotencyKey = '';

  readonly selectedLocations = computed(() => {
    const wh = this.warehouses().find((w) => w.id === this.warehouseId());
    return wh?.locations ?? [];
  });

  constructor() {
    effect(() => {
      const isOpen = this.open();
      const p = this.purchase();
      if (isOpen && p) {
        this.error.set('');
        this.receptionDate.set(new Date().toISOString().slice(0, 10));
        this.reference.set(p.supplierReference ?? '');
        this.notes.set('');
        this.idempotencyKey = `ui-rec-${p.id.slice(0, 8)}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        this.draftLines.set(this.buildReceivableLines(p.lines));
        void this.loadWarehouses(p.branchId);
      }
    });
  }

  async loadWarehouses(preferredBranchId: string) {
    this.loadingOptions.set(true);
    try {
      const list = await this.service.getReceptionOptions();
      this.warehouses.set(list);
      const match =
        list.find((w) => w.branchId === preferredBranchId) ?? list[0] ?? null;
      if (match) {
        this.warehouseId.set(match.id);
        this.locationId.set(
          match.locations.find((l) => l.isDefault)?.id ??
            match.locations[0]?.id ??
            '',
        );
      }
    } catch {
      this.warehouses.set([]);
    } finally {
      this.loadingOptions.set(false);
    }
  }

  onWarehouseChange(whId: string) {
    this.warehouseId.set(whId);
    const wh = this.warehouses().find((w) => w.id === whId);
    this.locationId.set(
      wh?.locations.find((l) => l.isDefault)?.id ?? wh?.locations[0]?.id ?? '',
    );
  }

  patchQty(purchaseLineId: string, value: string) {
    this.draftLines.update((list) =>
      list.map((l) =>
        l.purchaseLineId === purchaseLineId
          ? { ...l, quantityToReceive: value }
          : l,
      ),
    );
  }

  receiveAll() {
    this.draftLines.update((list) =>
      list.map((l) => ({ ...l, quantityToReceive: this.formatQty(l.pendingQty) })),
    );
  }

  formatQty(n: number): string {
    if (!Number.isFinite(n)) return '0';
    return Number(n.toFixed(4)).toString();
  }

  async submit() {
    const p = this.purchase();
    if (!p || this.saving()) return;
    this.error.set('');

    if (!this.warehouseId()) {
      this.error.set('Selecciona un almacén físico.');
      return;
    }
    if (!this.receptionDate()) {
      this.error.set('La fecha de recepción es obligatoria.');
      return;
    }

    const linesToSend: { purchaseLineId: string; quantity: string }[] = [];
    for (const item of this.draftLines()) {
      const val = this.parseNum(item.quantityToReceive);
      if (val < 0) {
        this.error.set(
          `La cantidad para "${item.description}" no puede ser negativa.`,
        );
        return;
      }
      if (val > 0) {
        if (val - item.pendingQty > 0.00005) {
          this.error.set(
            `La cantidad para "${item.description}" supera el pendiente (${this.formatQty(item.pendingQty)}).`,
          );
          return;
        }
        linesToSend.push({
          purchaseLineId: item.purchaseLineId,
          quantity: item.quantityToReceive.trim().replace(',', '.'),
        });
      }
    }

    if (linesToSend.length === 0) {
      this.error.set('Ingresa una cantidad mayor a cero en al menos una línea.');
      return;
    }

    this.saving.set(true);
    try {
      const updated = await this.service.createReception(p.id, {
        warehouseId: this.warehouseId(),
        locationId: this.locationId() || null,
        receptionDate: this.receptionDate(),
        reference: this.reference().trim() || null,
        notes: this.notes().trim() || null,
        idempotencyKey: this.idempotencyKey,
        lines: linesToSend,
      });
      this.saved.emit(updated);
    } catch (error) {
      this.error.set(this.messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  private buildReceivableLines(lines: PurchaseLine[]): ReceptionLineDraft[] {
    const out: ReceptionLineDraft[] = [];
    for (const l of lines) {
      const receivable =
        l.itemType === 'CATALOG' &&
        l.lineKind === 'GOOD' &&
        l.inventoryControlSnapshot !== 'NONE' &&
        l.destination !== 'INTERNAL_CONSUMPTION';
      if (!receivable) continue;
      const purchased = this.parseNum(l.quantity);
      const received = this.parseNum(l.receivedQuantity);
      const pending = Math.max(0, purchased - received);
      if (pending <= 0.00005) continue;
      out.push({
        purchaseLineId: l.id,
        description: l.descriptionSnapshot,
        variantLabel: l.variantLabelSnapshot,
        unitSymbol: l.unitSymbolSnapshot,
        purchasedQty: purchased,
        receivedQty: received,
        pendingQty: pending,
        quantityToReceive: this.formatQty(pending),
      });
    }
    return out;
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
    return 'No se pudo registrar la recepción en inventario.';
  }
}
