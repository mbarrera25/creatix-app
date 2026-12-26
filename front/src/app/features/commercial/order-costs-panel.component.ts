import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  OnChanges,
  OnDestroy,
  SimpleChanges,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  CxActionMenu,
  CxBadge,
  CxButton,
  CxCard,
  CxDrawer,
  CxEmptyState,
  CxMenuAction,
} from '@creatix/components';
import {
  OrderCostClass,
  OrderCostItem,
  OrderCostOriginType,
  OrderCostPrecision,
  OrderCostReplacementKind,
  OrderCostStatus,
  OrderCostType,
  OrderCostsService,
  OrderCostsWorkspace,
} from '../../core/services/order-costs.service';

@Component({
  selector: 'app-order-costs-panel',
  imports: [
    RouterLink,
    CxActionMenu,
    CxBadge,
    CxButton,
    CxCard,
    CxDrawer,
    CxEmptyState,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './order-costs-panel.component.html',
  styleUrl: './order-costs-panel.component.scss',
})
export class OrderCostsPanelComponent implements OnChanges, OnDestroy {
  private readonly service = inject(OrderCostsService);

  readonly orderId = input.required<string>();
  readonly orderStatus = input<string>('DRAFT');
  readonly countChanged = output<number>();

  readonly workspace = signal<OrderCostsWorkspace | null>(null);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly feedback = signal('');

  // Filtros y paginación servidor
  readonly search = signal('');
  readonly originFilter = signal<'ALL' | OrderCostOriginType>('ALL');
  readonly classFilter = signal<'ALL' | OrderCostClass>('ALL');
  readonly precisionFilter = signal<'ALL' | OrderCostPrecision>('ALL');
  readonly includeInactive = signal(false);
  readonly page = signal(1);
  readonly pageSize = signal<5 | 10 | 20 | 50>(10);

  // Drawer Crear / Editar costo manual
  readonly formOpen = signal(false);
  readonly editingCost = signal<OrderCostItem | null>(null);
  readonly formConcept = signal('');
  readonly formCostClass = signal<OrderCostClass>('DIRECT');
  readonly formCostType = signal<OrderCostType>('LABOR');
  readonly formPrecision = signal<OrderCostPrecision>('REAL');
  readonly formCostDate = signal(new Date().toISOString().slice(0, 10));
  readonly formOrderLineId = signal('');
  readonly formCurrencyId = signal('');
  readonly formAmount = signal('');
  readonly formExchangeRate = signal('');
  readonly formOrderRate = signal('');
  readonly formAutoRateHint = signal('');
  readonly formReplaceEstimateId = signal('');
  readonly formNotes = signal('');
  readonly formError = signal('');

  // Drawer Sustituir estimado por real
  readonly replaceOpen = signal(false);
  readonly replaceTarget = signal<OrderCostItem | null>(null);
  readonly replaceKind = signal<OrderCostReplacementKind>('MANUAL_COST');
  readonly replaceSourceId = signal('');
  readonly replaceConcept = signal('');
  readonly replaceCurrencyId = signal('');
  readonly replaceAmount = signal('');
  readonly replaceCostDate = signal(new Date().toISOString().slice(0, 10));
  readonly replaceNotes = signal('');
  readonly replaceError = signal('');

  // Drawer Anular costo manual
  readonly voidOpen = signal(false);
  readonly voidTarget = signal<OrderCostItem | null>(null);
  readonly voidReason = signal('');
  readonly voidError = signal('');

  private searchTimer?: ReturnType<typeof setTimeout>;
  private feedbackTimer?: ReturnType<typeof setTimeout>;

  readonly canMutate = computed(() => {
    const ws = this.workspace();
    return Boolean(ws?.canManage && this.orderStatus() !== 'CANCELLED');
  });

  readonly selectedFormCurrency = computed(() => {
    const id = this.formCurrencyId();
    return this.workspace()?.currencies.find((c) => c.id === id) ?? null;
  });

  readonly showRateOverride = computed(() => {
    const cur = this.selectedFormCurrency();
    const ws = this.workspace();
    if (!cur || !ws) return false;
    return cur.code !== ws.order.currencyCode || !cur.isBase;
  });

  readonly purchaseSourceOptions = computed(
    () =>
      this.workspace()?.realSourceOptions.filter(
        (o) => o.kind === 'PURCHASE_ALLOCATION',
      ) ?? [],
  );

  readonly expenseSourceOptions = computed(
    () =>
      this.workspace()?.realSourceOptions.filter((o) => o.kind === 'EXPENSE') ??
      [],
  );

  ngOnChanges(changes: SimpleChanges) {
    if (changes['orderId'] && this.orderId()) {
      this.page.set(1);
      void this.loadWorkspace();
    }
  }

  ngOnDestroy() {
    clearTimeout(this.searchTimer);
    clearTimeout(this.feedbackTimer);
  }

  async loadWorkspace() {
    const id = this.orderId();
    if (!id) return;
    this.loading.set(true);
    this.error.set('');
    try {
      const ws = await this.service.getWorkspace(id, {
        search: this.search(),
        origin: this.originFilter(),
        costClass: this.classFilter(),
        precision: this.precisionFilter(),
        includeInactive: this.includeInactive(),
        page: this.page(),
        pageSize: this.pageSize(),
      });
      this.workspace.set(ws);
      this.countChanged.emit(ws.summary.activeCount);
    } catch (err) {
      this.error.set(this.messageOf(err));
    } finally {
      this.loading.set(false);
    }
  }

  onSearchInput(value: string) {
    this.search.set(value);
    this.page.set(1);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => void this.loadWorkspace(), 240);
  }

  onFilterChange() {
    this.page.set(1);
    void this.loadWorkspace();
  }

  onPageSizeChange(raw: string) {
    const size = Number(raw);
    if (size === 5 || size === 10 || size === 20 || size === 50) {
      this.pageSize.set(size);
      this.page.set(1);
      void this.loadWorkspace();
    }
  }

  goPage(next: number) {
    const ws = this.workspace();
    if (!ws || next < 1 || next > ws.totalPages) return;
    this.page.set(next);
    void this.loadWorkspace();
  }

  // ===== Crear / Editar costo manual =====

  openCreateDrawer(defaultClass: OrderCostClass = 'DIRECT') {
    const ws = this.workspace();
    if (!ws || !this.canMutate()) return;
    this.editingCost.set(null);
    this.formConcept.set('');
    this.formCostClass.set(defaultClass);
    this.formCostType.set(
      defaultClass === 'INDIRECT' ? 'CONSUMABLES' : 'LABOR',
    );
    this.formPrecision.set(
      defaultClass === 'INDIRECT' ? 'ESTIMATED' : 'REAL',
    );
    this.formCostDate.set(new Date().toISOString().slice(0, 10));
    this.formOrderLineId.set('');
    this.formCurrencyId.set(ws.order.currencyId || ws.currencies[0]?.id || '');
    this.formAmount.set('');
    this.formExchangeRate.set('');
    this.formOrderRate.set('');
    this.formReplaceEstimateId.set('');
    this.formNotes.set('');
    this.formError.set('');
    this.formOpen.set(true);
    void this.refreshAutoRateHint();
  }

  openEditDrawer(item: OrderCostItem) {
    if (!item.editable || !this.canMutate()) return;
    this.editingCost.set(item);
    this.formConcept.set(item.concept);
    this.formCostClass.set(item.costClass);
    this.formCostType.set(item.costType);
    this.formPrecision.set(item.precision);
    this.formCostDate.set(item.costDate);
    this.formOrderLineId.set(item.orderLineId ?? '');
    this.formCurrencyId.set(item.currencyId);
    this.formAmount.set(item.amount);
    this.formExchangeRate.set(
      item.exchangeRateSource === 'MANUAL_OVERRIDE' && item.exchangeRateValue
        ? item.exchangeRateValue
        : '',
    );
    this.formOrderRate.set('');
    this.formReplaceEstimateId.set('');
    this.formNotes.set(item.notes ?? '');
    this.formError.set('');
    this.formOpen.set(true);
    void this.refreshAutoRateHint();
  }

  onFormCostTypeChange(type: OrderCostType) {
    this.formCostType.set(type);
    if (type === 'CONSUMABLES' || type === 'INDIRECT_OVERHEAD') {
      this.formCostClass.set('INDIRECT');
    } else if (
      type === 'MATERIALS' ||
      type === 'EXTERNAL_SERVICES' ||
      type === 'STOCK_USAGE'
    ) {
      this.formCostClass.set('DIRECT');
    }
  }

  async refreshAutoRateHint() {
    const currencyId = this.formCurrencyId();
    const ws = this.workspace();
    if (!currencyId || !ws) {
      this.formAutoRateHint.set('');
      return;
    }
    try {
      const r = await this.service.resolveRate(
        this.orderId(),
        currencyId,
        this.formCostDate(),
      );
      const parts: string[] = [];
      if (r.baseCurrencyCode && r.exchangeRateValue) {
        parts.push(
          `Tasa base: ${this.formatMoney(r.exchangeRateValue)} ${r.baseCurrencyCode}`,
        );
      }
      if (r.orderExchangeRateValue && r.orderExchangeRateValue !== '1.00000000') {
        parts.push(
          `Equiv. pedido: × ${this.formatMoney(r.orderExchangeRateValue)} ${r.orderCurrencyCode}`,
        );
      }
      this.formAutoRateHint.set(parts.join(' · '));
    } catch {
      this.formAutoRateHint.set('');
    }
  }

  async submitForm() {
    if (this.saving()) return;
    this.formError.set('');
    const concept = this.formConcept().trim();
    if (!concept) {
      this.formError.set('El concepto del costo es obligatorio.');
      return;
    }
    const amount = this.formAmount().trim().replace(',', '.');
    if (!amount || Number(amount) <= 0) {
      this.formError.set('Indica un importe válido mayor que cero.');
      return;
    }
    if (!this.formCurrencyId()) {
      this.formError.set('Selecciona una moneda.');
      return;
    }

    const editing = this.editingCost();
    const costType = this.formCostType();
    const sourceKind =
      costType === 'STOCK_USAGE' ? 'STOCK_MANUAL' : 'MANUAL';

    this.saving.set(true);
    try {
      if (editing) {
        await this.service.update(this.orderId(), editing.id, {
          concept,
          costClass: this.formCostClass(),
          costType,
          precision: this.formPrecision(),
          sourceKind,
          costDate: this.formCostDate(),
          orderLineId: this.formOrderLineId() || null,
          currencyId: this.formCurrencyId(),
          amount,
          exchangeRateValue: this.formExchangeRate().trim() || undefined,
          orderExchangeRateValue: this.formOrderRate().trim() || undefined,
          notes: this.formNotes().trim() || null,
        });
        this.notify('Costo manual actualizado.');
      } else {
        await this.service.create(this.orderId(), {
          concept,
          costClass: this.formCostClass(),
          costType,
          precision: this.formPrecision(),
          sourceKind,
          costDate: this.formCostDate(),
          orderLineId: this.formOrderLineId() || null,
          currencyId: this.formCurrencyId(),
          amount,
          exchangeRateValue: this.formExchangeRate().trim() || null,
          orderExchangeRateValue: this.formOrderRate().trim() || null,
          replaceEstimatedCostId:
            this.formPrecision() === 'REAL' && this.formReplaceEstimateId()
              ? this.formReplaceEstimateId()
              : null,
          notes: this.formNotes().trim() || null,
        });
        this.notify('Costo registrado en el pedido.');
      }
      this.formOpen.set(false);
      await this.loadWorkspace();
    } catch (err) {
      this.formError.set(this.messageOf(err));
    } finally {
      this.saving.set(false);
    }
  }

  // ===== Sustituir estimado por real =====

  openReplaceDrawer(item: OrderCostItem) {
    if (!this.canMutate()) return;
    this.replaceTarget.set(item);
    const hasPurchases = this.purchaseSourceOptions().length > 0;
    const hasExpenses = this.expenseSourceOptions().length > 0;
    this.replaceKind.set(
      hasPurchases
        ? 'PURCHASE_ALLOCATION'
        : hasExpenses
          ? 'EXPENSE'
          : 'MANUAL_COST',
    );
    this.replaceSourceId.set(
      hasPurchases
        ? this.purchaseSourceOptions()[0].id
        : hasExpenses
          ? this.expenseSourceOptions()[0].id
          : '',
    );
    this.replaceConcept.set(item.concept.replace(/\s*\(estimado\)\s*/i, '').trim());
    this.replaceCurrencyId.set(item.currencyId);
    this.replaceAmount.set(item.amount);
    this.replaceCostDate.set(new Date().toISOString().slice(0, 10));
    this.replaceNotes.set('');
    this.replaceError.set('');
    this.replaceOpen.set(true);
  }

  onReplaceKindChange(kind: OrderCostReplacementKind) {
    this.replaceKind.set(kind);
    if (kind === 'PURCHASE_ALLOCATION') {
      this.replaceSourceId.set(this.purchaseSourceOptions()[0]?.id ?? '');
    } else if (kind === 'EXPENSE') {
      this.replaceSourceId.set(this.expenseSourceOptions()[0]?.id ?? '');
    } else {
      this.replaceSourceId.set('');
    }
  }

  async submitReplace() {
    const target = this.replaceTarget();
    if (!target || this.saving()) return;
    this.replaceError.set('');
    const kind = this.replaceKind();

    if (kind !== 'MANUAL_COST' && !this.replaceSourceId()) {
      this.replaceError.set('Selecciona el registro real que sustituye este estimado.');
      return;
    }
    if (kind === 'MANUAL_COST') {
      const amt = this.replaceAmount().trim().replace(',', '.');
      if (!amt || Number(amt) <= 0) {
        this.replaceError.set('Indica el importe real mayor que cero.');
        return;
      }
    }

    this.saving.set(true);
    try {
      await this.service.replaceEstimate(this.orderId(), target.id, {
        replacementKind: kind,
        replacementId: kind !== 'MANUAL_COST' ? this.replaceSourceId() : null,
        concept:
          kind === 'MANUAL_COST' ? this.replaceConcept().trim() : undefined,
        currencyId:
          kind === 'MANUAL_COST' ? this.replaceCurrencyId() : undefined,
        amount:
          kind === 'MANUAL_COST'
            ? this.replaceAmount().trim().replace(',', '.')
            : undefined,
        costDate: kind === 'MANUAL_COST' ? this.replaceCostDate() : undefined,
        notes: this.replaceNotes().trim() || null,
      });
      this.replaceOpen.set(false);
      this.notify('Costo estimado sustituido por real sin doble cómputo.');
      await this.loadWorkspace();
    } catch (err) {
      this.replaceError.set(this.messageOf(err));
    } finally {
      this.saving.set(false);
    }
  }

  // ===== Anular costo manual =====

  openVoidDrawer(item: OrderCostItem) {
    if (!this.canMutate()) return;
    this.voidTarget.set(item);
    this.voidReason.set('');
    this.voidError.set('');
    this.voidOpen.set(true);
  }

  async submitVoid() {
    const target = this.voidTarget();
    if (!target || this.saving()) return;
    const reason = this.voidReason().trim();
    if (!reason) {
      this.voidError.set('Debes indicar el motivo de anulación.');
      return;
    }
    this.saving.set(true);
    this.voidError.set('');
    try {
      await this.service.voidCost(this.orderId(), target.id, reason);
      this.voidOpen.set(false);
      this.notify('Costo manual anulado y conservado en historial.');
      await this.loadWorkspace();
    } catch (err) {
      this.voidError.set(this.messageOf(err));
    } finally {
      this.saving.set(false);
    }
  }

  // ===== Acciones y etiquetas =====

  actionsFor(item: OrderCostItem): CxMenuAction[] {
    if (!item.editable || !this.canMutate()) return [];
    const list: CxMenuAction[] = [{ id: 'edit', label: 'Editar costo' }];
    if (item.precision === 'ESTIMATED') {
      list.push({ id: 'replace', label: 'Sustituir por costo real' });
    }
    list.push({ id: 'void', label: 'Anular costo', destructive: true });
    return list;
  }

  onItemAction(item: OrderCostItem, actionId: string) {
    if (actionId === 'edit') this.openEditDrawer(item);
    else if (actionId === 'replace') this.openReplaceDrawer(item);
    else if (actionId === 'void') this.openVoidDrawer(item);
  }

  costClassLabel(cls: OrderCostClass): string {
    return cls === 'DIRECT' ? 'Directo' : 'Indirecto';
  }

  costTypeLabel(type: OrderCostType): string {
    const map: Record<OrderCostType, string> = {
      MATERIALS: 'Materiales',
      EXTERNAL_SERVICES: 'Servicios externos',
      LABOR: 'Mano de obra',
      PACKAGING: 'Empaques',
      CONSUMABLES: 'Consumibles',
      STOCK_USAGE: 'Consumo de stock',
      INDIRECT_OVERHEAD: 'Costos indirectos',
      TRANSPORT: 'Transporte / envíos',
      OTHER: 'Otros',
    };
    return map[type] ?? type;
  }

  statusLabel(status: OrderCostStatus): string {
    if (status === 'REPLACED') return 'Sustituido';
    if (status === 'VOIDED') return 'Anulado';
    return 'Vigente';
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

  private notify(msg: string) {
    this.feedback.set(msg);
    clearTimeout(this.feedbackTimer);
    this.feedbackTimer = setTimeout(() => this.feedback.set(''), 4200);
  }

  private messageOf(err: unknown): string {
    if (err instanceof HttpErrorResponse) {
      const msg = err.error?.message;
      if (Array.isArray(msg)) return msg.join(' · ');
      if (typeof msg === 'string' && msg) return msg;
    }
    return 'No se pudo completar la operación de costos.';
  }
}
