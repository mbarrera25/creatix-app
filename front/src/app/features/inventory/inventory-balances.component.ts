import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import {
  CxBadge,
  CxBreadcrumb,
  CxBreadcrumbItem,
  CxButton,
  CxCard,
  CxEmptyState,
  CxPageHeader,
  CxPagination,
  CxStatCard,
  CxTable,
  CxTableToolbar,
} from '@creatix/components';
import {
  InventoryBalancePage,
  InventoryBalanceQuery,
  InventoryBalancesService,
  inventoryBalancesRoute,
} from '../../core/services/inventory-balances.service';
import { inventoryStockRoute } from '../../core/services/inventory-operations.service';
import { inventoryMovementsRoute } from '../../core/services/inventory-movements.service';
import {
  WarehouseLocation,
  WarehouseLocationsService,
} from '../../core/services/warehouse-locations.service';
import { Warehouse } from '../../core/services/warehouses.service';
import { homeBreadcrumb } from '../../shared/home-breadcrumb';
import { InventoryNavComponent } from './inventory-nav.component';

@Component({
  selector: 'app-inventory-balances',
  imports: [
    CxBreadcrumb,
    InventoryNavComponent,
    CxPageHeader,
    CxButton,
    CxStatCard,
    CxCard,
    CxTableToolbar,
    CxTable,
    CxBadge,
    CxEmptyState,
    CxPagination,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './inventory-balances.component.html',
  styleUrl: './inventory-balances.component.scss',
})
export class InventoryBalancesComponent implements OnInit, OnDestroy {
  private readonly service = inject(InventoryBalancesService);
  private readonly locationsService = inject(WarehouseLocationsService);

  readonly breadcrumbs: CxBreadcrumbItem[] = [
    homeBreadcrumb,
    { label: 'Inventario', route: inventoryStockRoute },
    { label: 'Modelo de saldos' },
  ];
  readonly pageSizes = [5, 10, 20, 50] as const;
  readonly movementsRoute = inventoryMovementsRoute;
  readonly balancesRoute = inventoryBalancesRoute;

  readonly query = signal<InventoryBalanceQuery>({
    page: 1,
    pageSize: 10,
    search: '',
    warehouseId: '',
    locationId: '',
    onlyNonZero: false,
    sort: 'product',
  });
  readonly result = signal<InventoryBalancePage | null>(null);
  readonly warehouses = signal<Warehouse[]>([]);
  readonly locations = signal<WarehouseLocation[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');

  private searchTimer?: ReturnType<typeof setTimeout>;

  readonly summary = computed(() => {
    const page = this.result();
    if (!page || !page.total) return 'Sin resultados';
    const start = (page.page - 1) * page.pageSize + 1;
    const end = Math.min(page.page * page.pageSize, page.total);
    return `Mostrando ${start}-${end} de ${page.total}`;
  });

  readonly hasFilters = computed(() => {
    const q = this.query();
    return !!(q.search || q.warehouseId || q.locationId || q.onlyNonZero);
  });

  async ngOnInit() {
    await Promise.all([this.loadWarehouses(), this.load()]);
  }

  ngOnDestroy() {
    clearTimeout(this.searchTimer);
  }

  async loadWarehouses() {
    try {
      this.warehouses.set(await this.locationsService.listAllActiveWarehouses());
    } catch {
      this.warehouses.set([]);
    }
  }

  async loadLocationsForWarehouse(warehouseId: string) {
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
    this.loading.set(true);
    this.error.set('');
    try {
      this.result.set(await this.service.list(this.query()));
    } catch (err) {
      this.error.set(
        this.message(err, 'No se pudo consultar el modelo de existencias.'),
      );
    } finally {
      this.loading.set(false);
    }
  }

  search(value: string) {
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      this.changeQuery({ search: value.trim(), page: 1 });
    }, 300);
  }

  async filterWarehouse(value: string) {
    this.query.update((current) => ({
      ...current,
      warehouseId: value,
      locationId: '',
      page: 1,
    }));
    await this.loadLocationsForWarehouse(value);
    await this.load();
  }

  filterLocation(value: string) {
    this.changeQuery({ locationId: value, page: 1 });
  }

  filterNonZero(checked: boolean) {
    this.changeQuery({ onlyNonZero: checked, page: 1 });
  }

  clearFilters() {
    clearTimeout(this.searchTimer);
    this.locations.set([]);
    this.changeQuery({
      search: '',
      warehouseId: '',
      locationId: '',
      onlyNonZero: false,
      page: 1,
    });
  }

  toggleSort(field: 'product' | 'physical') {
    const current = this.query().sort;
    const next =
      current === field
        ? (`-${field}` as const)
        : (field as 'product' | 'physical');
    this.changeQuery({ sort: next, page: 1 });
  }

  changePageSize(value: string) {
    const size = Number(value) as InventoryBalanceQuery['pageSize'];
    this.changeQuery({ pageSize: size, page: 1 });
  }

  changeQuery(patch: Partial<InventoryBalanceQuery>) {
    this.query.update((current) => ({ ...current, ...patch }));
    void this.load();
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
