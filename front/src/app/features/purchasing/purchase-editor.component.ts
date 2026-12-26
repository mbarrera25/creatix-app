import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  CxBadge,
  CxBreadcrumb,
  CxButton,
  CxCard,
  CxEmptyState,
  CxPageHeader,
} from '@creatix/components';
import {
  PurchaseCatalogVariantOption,
  PurchaseDestination,
  PurchaseDetail,
  PurchaseFormOptions,
  PurchaseLineItemType,
  PurchaseLineKind,
  PurchaseLinePayload,
  PurchasesService,
  formatMoneyVE,
  purchasesRoute,
} from '../../core/services/purchases.service';
import { Supplier } from '../../core/services/suppliers.service';
import { homeBreadcrumb } from '../../shared/home-breadcrumb';
import { SupplierFormDrawerComponent } from './supplier-form-drawer.component';

interface EditableLine {
  uid: string;
  id?: string | null;
  itemType: PurchaseLineItemType;
  lineKind: PurchaseLineKind;
  productId: string | null;
  variantId: string | null;
  productCodeSnapshot: string | null;
  description: string;
  variantLabel: string;
  skuSnapshot: string | null;
  unitOfMeasureId: string;
  unitSymbol: string;
  quantity: string;
  unitPrice: string;
  lineDiscountAmount: string;
  destination: PurchaseDestination;
  notes: string;
}

@Component({
  selector: 'app-purchase-editor',
  imports: [
    FormsModule,
    RouterLink,
    CxBreadcrumb,
    CxPageHeader,
    CxCard,
    CxButton,
    CxBadge,
    CxEmptyState,
    SupplierFormDrawerComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './purchase-editor.component.html',
  styleUrl: './purchase-editor.component.scss',
})
export class PurchaseEditorComponent implements OnInit {
  private readonly service = inject(PurchasesService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly purchasesPath = purchasesRoute;

  readonly editId = signal<string | null>(null);
  readonly existing = signal<PurchaseDetail | null>(null);
  readonly options = signal<PurchaseFormOptions | null>(null);
  readonly catalogOptions = signal<PurchaseCatalogVariantOption[]>([]);
  readonly catalogResults = signal<PurchaseCatalogVariantOption[]>([]);
  readonly catalogSearch = signal('');
  readonly catalogSearched = signal(false);
  readonly loadingCatalog = signal(false);

  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly formError = signal('');
  readonly quickSupplierOpen = signal(false);

  // Form header fields
  readonly supplierId = signal('');
  readonly branchId = signal('');
  readonly purchaseDate = signal(new Date().toISOString().slice(0, 10));
  readonly supplierReference = signal('');
  readonly currencyId = signal('');
  readonly exchangeRateValue = signal('');
  readonly exchangeRateSource = signal<string | null>(null);
  readonly defaultDestination = signal<PurchaseDestination>('INVENTORY');
  readonly purchaseDiscountAmount = signal('0.00');
  readonly notes = signal('');

  readonly lines = signal<EditableLine[]>([]);
  private uidCounter = 1;
  private searchTimer?: ReturnType<typeof setTimeout>;

  readonly breadcrumbs = computed(() => [
    homeBreadcrumb,
    { label: 'Compras', route: purchasesRoute },
    {
      label: this.existing()
        ? `Editar #${this.existing()!.purchaseNumber}`
        : 'Nueva compra',
    },
  ]);

  readonly selectedCurrency = computed(() => {
    const opts = this.options();
    if (!opts) return null;
    return opts.currencies.find((c) => c.id === this.currencyId()) ?? null;
  });

  readonly isBaseCurrency = computed(() => {
    const opts = this.options();
    return Boolean(
      opts?.baseCurrencyId && opts.baseCurrencyId === this.currencyId(),
    );
  });

  readonly totals = computed(() => {
    let gross = 0;
    let lineDiscounts = 0;
    for (const line of this.lines()) {
      const qty = this.parseNum(line.quantity);
      const price = this.parseNum(line.unitPrice);
      const disc = this.parseNum(line.lineDiscountAmount);
      const lineGross = Math.max(0, qty * price);
      const clampedDisc = Math.min(lineGross, Math.max(0, disc));
      gross += lineGross;
      lineDiscounts += clampedDisc;
    }
    const netAfterLines = Math.max(0, gross - lineDiscounts);
    const generalDisc = Math.max(
      0,
      Math.min(netAfterLines, this.parseNum(this.purchaseDiscountAmount())),
    );
    const totalDiscount = lineDiscounts + generalDisc;
    const total = Math.max(0, netAfterLines - generalDisc);
    const rate = this.isBaseCurrency()
      ? 1
      : this.parseNum(this.exchangeRateValue());
    const baseTotal = rate > 0 ? total * rate : null;

    return {
      gross,
      lineDiscounts,
      generalDisc,
      totalDiscount,
      total,
      rate,
      baseTotal,
    };
  });

  readonly formatMoney = formatMoneyVE;

  ngOnInit() {
    const id = this.route.snapshot.paramMap.get('id');
    this.editId.set(id);
    void this.init();
  }

  async init() {
    this.loading.set(true);
    this.error.set('');
    try {
      const [opts, variants] = await Promise.all([
        this.service.getFormOptions(),
        this.service.searchCatalogVariants('', 40),
      ]);
      this.options.set(opts);
      this.catalogOptions.set(variants);

      if (!opts.canManage) {
        this.error.set(
          'Tu rol en la empresa activa no tiene permisos para registrar o editar compras.',
        );
        return;
      }

      const id = this.editId();
      if (id) {
        const detail = await this.service.find(id);
        if (detail.status !== 'DRAFT') {
          this.error.set(
            `La compra #${detail.purchaseNumber} ya está en estado ${detail.status} y no puede editarse.`,
          );
          return;
        }
        this.existing.set(detail);
        this.supplierId.set(detail.supplierId);
        this.branchId.set(detail.branchId);
        this.purchaseDate.set(detail.purchaseDate.slice(0, 10));
        this.supplierReference.set(detail.supplierReference ?? '');
        this.currencyId.set(detail.currencyId);
        this.exchangeRateValue.set(
          detail.exchangeRateValue
            ? this.formatInputRate(detail.exchangeRateValue)
            : '',
        );
        this.exchangeRateSource.set(detail.exchangeRateSource);
        this.defaultDestination.set(detail.defaultDestination);
        this.purchaseDiscountAmount.set(detail.purchaseDiscountAmount);
        this.notes.set(detail.notes ?? '');
        this.lines.set(
          detail.lines.map((l) => ({
            uid: `l-${this.uidCounter++}`,
            id: l.id,
            itemType: l.itemType,
            lineKind: l.lineKind,
            productId: l.productId,
            variantId: l.variantId,
            productCodeSnapshot: l.productCodeSnapshot,
            description: l.descriptionSnapshot,
            variantLabel: l.variantLabelSnapshot ?? '',
            skuSnapshot: l.skuSnapshot,
            unitOfMeasureId: l.unitOfMeasureId ?? '',
            unitSymbol: l.unitSymbolSnapshot,
            quantity: l.quantity,
            unitPrice: l.unitPrice,
            lineDiscountAmount: l.lineDiscountAmount,
            destination: l.destination,
            notes: l.notes ?? '',
          })),
        );
      } else {
        const preSupplierId =
          this.route.snapshot.queryParamMap.get('supplierId') ?? '';
        this.supplierId.set(
          preSupplierId && opts.suppliers.some((s) => s.id === preSupplierId)
            ? preSupplierId
            : (opts.suppliers[0]?.id ?? ''),
        );
        this.branchId.set(opts.branches[0]?.id ?? '');
        const defaultCur =
          opts.currencies.find((c) => c.id === opts.defaultCurrencyId) ??
          opts.currencies[0] ??
          null;
        if (defaultCur) {
          this.currencyId.set(defaultCur.id);
          this.exchangeRateValue.set(
            defaultCur.latestRateToBase
              ? this.formatInputRate(defaultCur.latestRateToBase)
              : '',
          );
          this.exchangeRateSource.set(defaultCur.latestRateSource);
        }
      }
    } catch (error) {
      this.error.set(this.messageOf(error));
    } finally {
      this.loading.set(false);
    }
  }

  async onCurrencyOrDateChange() {
    const curId = this.currencyId();
    const date = this.purchaseDate();
    if (!curId) return;
    try {
      const resolved = await this.service.resolveRate(curId, date || undefined);
      this.exchangeRateValue.set(
        resolved.exchangeRateValue
          ? this.formatInputRate(resolved.exchangeRateValue)
          : '',
      );
      this.exchangeRateSource.set(resolved.exchangeRateSource);
    } catch {
      // Allow manual entry if no historical rate exists
    }
  }

  onSupplierQuickCreated(saved: Supplier) {
    this.quickSupplierOpen.set(false);
    const current = this.options();
    if (current) {
      const nextSuppliers = [
        {
          id: saved.id,
          name: saved.name,
          documentDisplay: saved.documentDisplay,
          personType: saved.personType,
        },
        ...current.suppliers.filter((s) => s.id !== saved.id),
      ];
      this.options.set({ ...current, suppliers: nextSuppliers });
    }
    this.supplierId.set(saved.id);
  }

  onCatalogSearchInput(term: string) {
    this.catalogSearch.set(term);
    clearTimeout(this.searchTimer);
    const trimmed = term.trim();
    if (!trimmed) {
      this.catalogResults.set([]);
      this.catalogSearched.set(false);
      this.loadingCatalog.set(false);
      return;
    }
    this.loadingCatalog.set(true);
    this.searchTimer = setTimeout(async () => {
      try {
        const list = await this.service.searchCatalogVariants(trimmed, 20);
        this.catalogResults.set(list);
        this.catalogSearched.set(true);
        // Merge any newly discovered variants into catalogOptions so <select> labels stay intact
        this.catalogOptions.update((existing) => {
          const byId = new Map(existing.map((v) => [v.variantId, v]));
          for (const v of list) byId.set(v.variantId, v);
          return Array.from(byId.values());
        });
      } finally {
        this.loadingCatalog.set(false);
      }
    }, 220);
  }

  pickFromSearch(variant: PurchaseCatalogVariantOption) {
    this.addCatalogLine(variant);
    this.catalogSearch.set('');
    this.catalogResults.set([]);
    this.catalogSearched.set(false);
  }

  addCatalogLine(variant?: PurchaseCatalogVariantOption) {
    const picked = variant ?? this.catalogOptions()[0] ?? null;
    const defaultUnit = this.options()?.unitsOfMeasure[0] ?? null;
    this.lines.update((list) => [
      ...list,
      {
        uid: `l-${this.uidCounter++}`,
        itemType: 'CATALOG',
        lineKind: picked?.productType === 'SERVICE' ? 'SERVICE' : 'GOOD',
        productId: picked?.productId ?? null,
        variantId: picked?.variantId ?? null,
        productCodeSnapshot: picked?.productCode ?? null,
        description: picked?.productName ?? '',
        variantLabel: picked?.variantLabel ?? '',
        skuSnapshot: picked?.sku ?? null,
        unitOfMeasureId: picked?.baseUnitId ?? defaultUnit?.id ?? '',
        unitSymbol: picked?.baseUnitSymbol ?? defaultUnit?.symbol ?? 'ud',
        quantity: '1',
        unitPrice: '0.00',
        lineDiscountAmount: '0.00',
        destination: this.defaultDestination(),
        notes: '',
      },
    ]);
  }

  addFreeLine(kind: PurchaseLineKind = 'GOOD') {
    const defaultUnit = this.options()?.unitsOfMeasure[0] ?? null;
    this.lines.update((list) => [
      ...list,
      {
        uid: `l-${this.uidCounter++}`,
        itemType: 'FREE',
        lineKind: kind,
        productId: null,
        variantId: null,
        productCodeSnapshot: null,
        description: '',
        variantLabel: '',
        skuSnapshot: null,
        unitOfMeasureId: defaultUnit?.id ?? '',
        unitSymbol: defaultUnit?.symbol ?? (kind === 'SERVICE' ? 'serv' : 'ud'),
        quantity: '1',
        unitPrice: '0.00',
        lineDiscountAmount: '0.00',
        destination:
          kind === 'SERVICE' ? 'ORDER' : this.defaultDestination(),
        notes: '',
      },
    ]);
  }

  onVariantSelected(uid: string, variantId: string) {
    const found = this.catalogOptions().find((v) => v.variantId === variantId);
    if (!found) return;
    this.patchLine(uid, {
      productId: found.productId,
      variantId: found.variantId,
      productCodeSnapshot: found.productCode,
      description: found.productName,
      variantLabel: found.variantLabel,
      skuSnapshot: found.sku,
      lineKind: found.productType === 'SERVICE' ? 'SERVICE' : 'GOOD',
      unitOfMeasureId: found.baseUnitId,
      unitSymbol: found.baseUnitSymbol,
    });
  }

  onUnitSelected(uid: string, unitId: string) {
    const unit = this.options()?.unitsOfMeasure.find((u) => u.id === unitId);
    this.patchLine(uid, {
      unitOfMeasureId: unitId,
      unitSymbol: unit?.symbol ?? 'ud',
    });
  }

  patchLine(uid: string, patch: Partial<EditableLine>) {
    this.lines.update((list) =>
      list.map((item) => (item.uid === uid ? { ...item, ...patch } : item)),
    );
  }

  removeLine(uid: string) {
    this.lines.update((list) => list.filter((item) => item.uid !== uid));
  }

  lineSubtotal(line: EditableLine): number {
    const qty = this.parseNum(line.quantity);
    const price = this.parseNum(line.unitPrice);
    const disc = this.parseNum(line.lineDiscountAmount);
    return Math.max(0, qty * price - Math.max(0, disc));
  }

  async submit(confirm: boolean) {
    if (this.saving()) return;
    this.formError.set('');

    if (!this.supplierId()) {
      this.formError.set('Debes seleccionar o crear un proveedor.');
      return;
    }
    if (!this.branchId()) {
      this.formError.set('Debes seleccionar una sucursal.');
      return;
    }
    if (!this.currencyId()) {
      this.formError.set('Debes seleccionar la moneda de compra.');
      return;
    }
    if (!this.purchaseDate()) {
      this.formError.set('La fecha de compra es obligatoria.');
      return;
    }

    const currentLines = this.lines();
    if (confirm && currentLines.length === 0) {
      this.formError.set(
        'Agrega al menos una línea válida antes de confirmar la compra.',
      );
      return;
    }

    const linePayloads: PurchaseLinePayload[] = [];
    for (let i = 0; i < currentLines.length; i++) {
      const l = currentLines[i];
      if (l.itemType === 'CATALOG' && (!l.productId || !l.variantId)) {
        this.formError.set(
          `Línea ${i + 1}: selecciona un producto y variante del catálogo.`,
        );
        return;
      }
      if (l.itemType === 'FREE' && !l.description.trim()) {
        this.formError.set(
          `Línea ${i + 1}: ingresa la descripción del artículo libre.`,
        );
        return;
      }
      if (this.parseNum(l.quantity) <= 0) {
        this.formError.set(`Línea ${i + 1}: la cantidad debe ser mayor a cero.`);
        return;
      }
      if (this.parseNum(l.unitPrice) < 0) {
        this.formError.set(
          `Línea ${i + 1}: el precio unitario no puede ser negativo.`,
        );
        return;
      }

      linePayloads.push({
        id: l.id ?? null,
        itemType: l.itemType,
        lineKind: l.lineKind,
        productId: l.itemType === 'CATALOG' ? l.productId : null,
        variantId: l.itemType === 'CATALOG' ? l.variantId : null,
        description: l.itemType === 'FREE' ? l.description.trim() : null,
        variantLabel:
          l.itemType === 'FREE' ? l.variantLabel.trim() || null : null,
        unitOfMeasureId: l.unitOfMeasureId || null,
        unitSymbol: l.unitSymbol.trim() || null,
        quantity: this.normalizeNumericInput(l.quantity, '1'),
        unitPrice: this.normalizeNumericInput(l.unitPrice, '0.00'),
        lineDiscountAmount: this.normalizeNumericInput(
          l.lineDiscountAmount,
          '0.00',
        ),
        destination: l.destination,
        notes: l.notes.trim() || null,
      });
    }

    const rawRate = this.exchangeRateValue().trim();
    const rateToSend = this.isBaseCurrency()
      ? '1.00000000'
      : rawRate
        ? rawRate.replace(',', '.')
        : null;

    if (confirm && !this.isBaseCurrency() && !rateToSend) {
      this.formError.set(
        `Debes ingresar la tasa de cambio histórica a ${this.options()?.baseCurrencyCode ?? 'moneda base'} para confirmar la compra.`,
      );
      return;
    }

    this.saving.set(true);
    try {
      const payload = {
        supplierId: this.supplierId(),
        branchId: this.branchId(),
        purchaseDate: this.purchaseDate(),
        supplierReference: this.supplierReference().trim() || null,
        currencyId: this.currencyId(),
        exchangeRateValue: rateToSend,
        defaultDestination: this.defaultDestination(),
        purchaseDiscountAmount: this.normalizeNumericInput(
          this.purchaseDiscountAmount(),
          '0.00',
        ),
        notes: this.notes().trim() || null,
        confirm,
        lines: linePayloads,
      };

      const saved = this.editId()
        ? await this.service.update(this.editId()!, payload)
        : await this.service.create(payload);

      await this.router.navigate(['/compras', saved.id]);
    } catch (error) {
      this.formError.set(this.messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  private parseNum(raw: string | number | null | undefined): number {
    const num = Number(String(raw ?? '0').trim().replace(',', '.'));
    return Number.isFinite(num) ? num : 0;
  }

  private normalizeNumericInput(raw: string, fallback: string): string {
    const clean = String(raw ?? '').trim().replace(',', '.');
    return clean || fallback;
  }

  private formatInputRate(raw: string): string {
    const num = Number(String(raw).replace(',', '.'));
    if (!Number.isFinite(num)) return raw;
    return num.toFixed(2);
  }

  private messageOf(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      const msg = error.error?.message;
      if (Array.isArray(msg) && msg.length) return String(msg[0]);
      if (typeof msg === 'string' && msg) return msg;
    }
    return 'No se pudo guardar la compra.';
  }
}
