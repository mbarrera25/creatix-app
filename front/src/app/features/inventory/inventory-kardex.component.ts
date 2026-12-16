import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import {
  CxActionMenu,
  CxBadge,
  CxBreadcrumb,
  CxBreadcrumbItem,
  CxButton,
  CxCard,
  CxDrawer,
  CxEmptyState,
  CxMenuAction,
  CxPageHeader,
  CxPagination,
  CxStatCard,
  CxTable,
  CxTableToolbar,
} from '@creatix/components';
import {
  InventoryMovementType,
  InventoryMovementsService,
  InventoryVariantOption,
} from '../../core/services/inventory-movements.service';
import {
  InventoryKardexEntry,
  InventoryKardexPage,
  InventoryKardexQuery,
  InventoryOperationsService,
  inventoryStockRoute,
} from '../../core/services/inventory-operations.service';
import {
  WarehouseLocation,
  WarehouseLocationsService,
} from '../../core/services/warehouse-locations.service';
import { Warehouse } from '../../core/services/warehouses.service';
import { homeBreadcrumb } from '../../shared/home-breadcrumb';
import { InventoryNavComponent } from './inventory-nav.component';

const TYPE_LABELS: Record<InventoryMovementType, string> = {
  ENTRY: 'Entrada',
  EXIT: 'Salida',
  REVERSAL: 'Reversión',
  OPENING: 'Apertura',
  ADJUSTMENT: 'Ajuste',
  TRANSFER_OUT: 'Transf. salida',
  TRANSFER_IN: 'Transf. entrada',
  COUNT: 'Conteo físico',
  CONSUMPTION: 'Consumo',
};

@Component({
  selector: 'app-inventory-kardex',
  imports: [
    DatePipe,
    CxBreadcrumb,
    CxPageHeader,
    CxButton,
    CxStatCard,
    CxCard,
    CxTableToolbar,
    CxTable,
    CxBadge,
    CxActionMenu,
    CxEmptyState,
    CxPagination,
    CxDrawer,
    InventoryNavComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './inventory-kardex.component.html',
  styleUrl: './inventory-kardex.component.scss',
})
export class InventoryKardexComponent implements OnInit {
  private readonly service = inject(InventoryOperationsService);
  private readonly movementsService = inject(InventoryMovementsService);
  private readonly locationsService = inject(WarehouseLocationsService);
  private readonly route = inject(ActivatedRoute);

  readonly breadcrumbs: CxBreadcrumbItem[] = [
    homeBreadcrumb,
    { label: 'Inventario', route: inventoryStockRoute },
    { label: 'Kardex' },
  ];
  readonly pageSizes = [5, 10, 20, 50] as const;

  readonly query = signal<InventoryKardexQuery>({
    variantId: '',
    warehouseId: '',
    locationId: '',
    dateFrom: '',
    dateTo: '',
    type: '',
    page: 1,
    pageSize: 10,
  });
  readonly result = signal<InventoryKardexPage | null>(null);
  readonly variants = signal<InventoryVariantOption[]>([]);
  readonly warehouses = signal<Warehouse[]>([]);
  readonly locations = signal<WarehouseLocation[]>([]);
  readonly detailEntry = signal<InventoryKardexEntry | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');

  readonly physicalWarehouses = computed(() =>
    this.warehouses().filter((w) => w.type === 'PHYSICAL' && !w.isTransit),
  );

  readonly summary = computed(() => {
    const page = this.result();
    if (!page || !page.total) return 'Sin resultados';
    const start = (page.page - 1) * page.pageSize + 1;
    const end = Math.min(page.page * page.pageSize, page.total);
    return `Mostrando ${start}-${end} de ${page.total}`;
  });

  readonly hasSecondaryFilters = computed(() => {
    const q = this.query();
    return !!(q.warehouseId || q.locationId || q.dateFrom || q.dateTo || q.type);
  });

  async ngOnInit() {
    await this.loadCatalogs();

    const params = this.route.snapshot.queryParamMap;
    const paramVariant = params.get('variantId') || this.variants()[0]?.variantId || '';
    const paramWarehouse = params.get('warehouseId') || '';
    const paramLocation = params.get('locationId') || '';

    this.query.update((c) => ({
      ...c,
      variantId: paramVariant,
      warehouseId: paramWarehouse,
      locationId: paramLocation,
    }));

    if (paramWarehouse) {
      await this.loadLocations(paramWarehouse);
    }

    if (paramVariant) {
      await this.load();
    }
  }

  async loadCatalogs() {
    try {
      const [warehouses, variants] = await Promise.all([
        this.locationsService.listAllActiveWarehouses(),
        this.movementsService.listVariants(),
      ]);
      this.warehouses.set(warehouses);
      this.variants.set(variants);
    } catch {
      this.warehouses.set([]);
      this.variants.set([]);
    }
  }

  async loadLocations(warehouseId: string) {
    if (!warehouseId) {
      this.locations.set([]);
      return;
    }
    try {
      this.locations.set(
        await this.locationsService.listWarehouseLocations(warehouseId),
      );
    } catch {
      this.locations.set([]);
    }
  }

  async load() {
    const q = this.query();
    if (!q.variantId) {
      this.result.set(null);
      return;
    }
    this.loading.set(true);
    this.error.set('');
    try {
      this.result.set(await this.service.queryKardex(q));
    } catch (err) {
      this.error.set(
        this.message(err, 'No se pudo consultar el Kardex de esta variante.'),
      );
    } finally {
      this.loading.set(false);
    }
  }

  selectVariant(value: string) {
    this.changeQuery({ variantId: value, page: 1 });
  }

  async selectWarehouse(value: string) {
    this.query.update((c) => ({
      ...c,
      warehouseId: value,
      locationId: '',
      page: 1,
    }));
    await this.loadLocations(value);
    await this.load();
  }

  selectLocation(value: string) {
    this.changeQuery({ locationId: value, page: 1 });
  }

  setDateFrom(value: string) {
    this.changeQuery({ dateFrom: value, page: 1 });
  }

  setDateTo(value: string) {
    this.changeQuery({ dateTo: value, page: 1 });
  }

  selectType(value: string) {
    this.changeQuery({ type: value as '' | InventoryMovementType, page: 1 });
  }

  clearSecondaryFilters() {
    this.locations.set([]);
    this.changeQuery({
      warehouseId: '',
      locationId: '',
      dateFrom: '',
      dateTo: '',
      type: '',
      page: 1,
    });
  }

  changePageSize(value: string) {
    this.changeQuery({
      pageSize: Number(value) as InventoryKardexQuery['pageSize'],
      page: 1,
    });
  }

  changeQuery(patch: Partial<InventoryKardexQuery>) {
    this.query.update((c) => ({ ...c, ...patch }));
    void this.load();
  }

  typeLabel(type: InventoryMovementType): string {
    return TYPE_LABELS[type] ?? type;
  }

  actions(): CxMenuAction[] {
    return [{ id: 'detail', label: 'Ver trazabilidad' }];
  }

  selectAction(actionId: string, entry: InventoryKardexEntry) {
    if (actionId === 'detail') {
      this.detailEntry.set(entry);
    }
  }

  private message(err: unknown, fallback: string): string {
    if (err instanceof HttpErrorResponse) {
      const msg = err.error?.message;
      if (Array.isArray(msg)) return msg.join(' ');
      if (typeof msg === 'string' && msg.trim()) return msg;
    }
    return fallback;
  }
}
