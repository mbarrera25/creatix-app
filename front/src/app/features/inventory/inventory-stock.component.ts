import { DatePipe } from '@angular/common';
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
import { Router } from '@angular/router';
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
  InventoryControlMode,
  InventoryOperationsService,
  InventoryStockItem,
  InventoryStockPage,
  InventoryStockQuery,
  InventoryStockStatus,
  inventoryAdjustmentsRoute,
  inventoryKardexRoute,
  inventoryStockRoute,
} from '../../core/services/inventory-operations.service';
import { TenantUsersService } from '../../core/services/tenant-users.service';
import {
  WarehouseLocation,
  WarehouseLocationsService,
} from '../../core/services/warehouse-locations.service';
import {
  Warehouse,
  WarehouseBranchOption,
  WarehousesService,
} from '../../core/services/warehouses.service';
import { homeBreadcrumb } from '../../shared/home-breadcrumb';
import { InventoryNavComponent } from './inventory-nav.component';

const CONTROL_LABELS: Record<InventoryControlMode, string> = {
  EXACT: 'Exacto',
  ESTIMATED: 'Estimado',
  PERIODIC: 'Periódico',
  NONE: 'Sin control',
};

const SUPPLY_LABELS: Record<string, string> = {
  STOCK: 'Por inventario',
  ON_DEMAND: 'Bajo pedido',
  HYBRID: 'Híbrido',
};

@Component({
  selector: 'app-inventory-stock',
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
  templateUrl: './inventory-stock.component.html',
  styleUrl: './inventory-stock.component.scss',
})
export class InventoryStockComponent implements OnInit, OnDestroy {
  private readonly service = inject(InventoryOperationsService);
  private readonly warehousesService = inject(WarehousesService);
  private readonly locationsService = inject(WarehouseLocationsService);
  private readonly users = inject(TenantUsersService);
  private readonly router = inject(Router);

  readonly breadcrumbs: CxBreadcrumbItem[] = [
    homeBreadcrumb,
    { label: 'Inventario', route: inventoryStockRoute },
    { label: 'Existencias' },
  ];
  readonly pageSizes = [5, 10, 20, 50] as const;

  readonly query = signal<InventoryStockQuery>({
    page: 1,
    pageSize: 10,
    search: '',
    branchId: '',
    warehouseId: '',
    locationId: '',
    inventoryControl: '',
    stockStatus: '',
    sort: 'product',
  });
  readonly result = signal<InventoryStockPage | null>(null);
  readonly branches = signal<WarehouseBranchOption[]>([]);
  readonly warehouses = signal<Warehouse[]>([]);
  readonly locations = signal<WarehouseLocation[]>([]);
  readonly detailItem = signal<InventoryStockItem | null>(null);
  readonly loading = signal(false);
  readonly canManage = signal(false);
  readonly error = signal('');

  private searchTimer?: ReturnType<typeof setTimeout>;

  readonly physicalWarehouses = computed(() => {
    const branchId = this.query().branchId;
    return this.warehouses().filter(
      (w) =>
        w.type === 'PHYSICAL' &&
        !w.isTransit &&
        (!branchId || w.branchId === branchId),
    );
  });

  readonly summary = computed(() => {
    const page = this.result();
    if (!page || !page.total) return 'Sin resultados';
    const start = (page.page - 1) * page.pageSize + 1;
    const end = Math.min(page.page * page.pageSize, page.total);
    return `Mostrando ${start}-${end} de ${page.total}`;
  });

  readonly hasFilters = computed(() => {
    const q = this.query();
    return !!(
      q.search ||
      q.branchId ||
      q.warehouseId ||
      q.locationId ||
      q.inventoryControl ||
      q.stockStatus
    );
  });

  async ngOnInit() {
    await Promise.all([
      this.loadPermissions(),
      this.loadCatalogs(),
      this.load(),
    ]);
  }

  ngOnDestroy() {
    clearTimeout(this.searchTimer);
  }

  async loadPermissions() {
    try {
      const ctx = await this.users.permissions();
      this.canManage.set(ctx.permissions.includes('OPERATIONS_MANAGE'));
    } catch {
      this.canManage.set(false);
    }
  }

  async loadCatalogs() {
    try {
      const [branches, warehouses] = await Promise.all([
        this.warehousesService.listBranches(),
        this.locationsService.listAllActiveWarehouses(),
      ]);
      this.branches.set(branches);
      this.warehouses.set(warehouses);
    } catch {
      this.branches.set([]);
      this.warehouses.set([]);
    }
  }

  async load() {
    this.loading.set(true);
    this.error.set('');
    try {
      this.result.set(await this.service.listStock(this.query()));
    } catch (err) {
      this.error.set(
        this.message(err, 'No se pudo consultar el inventario actual.'),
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

  filterBranch(value: string) {
    this.locations.set([]);
    this.changeQuery({
      branchId: value,
      warehouseId: '',
      locationId: '',
      page: 1,
    });
  }

  async filterWarehouse(value: string) {
    this.query.update((c) => ({
      ...c,
      warehouseId: value,
      locationId: '',
      page: 1,
    }));
    if (value) {
      try {
        this.locations.set(
          await this.locationsService.listWarehouseLocations(value),
        );
      } catch {
        this.locations.set([]);
      }
    } else {
      this.locations.set([]);
    }
    await this.load();
  }

  filterLocation(value: string) {
    this.changeQuery({ locationId: value, page: 1 });
  }

  filterControl(value: string) {
    this.changeQuery({
      inventoryControl: value as '' | InventoryControlMode,
      page: 1,
    });
  }

  filterStatus(value: string) {
    this.changeQuery({
      stockStatus: value as '' | InventoryStockStatus,
      page: 1,
    });
  }

  clearFilters() {
    clearTimeout(this.searchTimer);
    this.locations.set([]);
    this.changeQuery({
      search: '',
      branchId: '',
      warehouseId: '',
      locationId: '',
      inventoryControl: '',
      stockStatus: '',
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
    this.changeQuery({
      pageSize: Number(value) as InventoryStockQuery['pageSize'],
      page: 1,
    });
  }

  changeQuery(patch: Partial<InventoryStockQuery>) {
    this.query.update((c) => ({ ...c, ...patch }));
    void this.load();
  }

  controlLabel(control: InventoryControlMode): string {
    return CONTROL_LABELS[control] ?? control;
  }

  supplyLabel(supply: string): string {
    return SUPPLY_LABELS[supply] ?? supply;
  }

  statusLabel(status: InventoryStockStatus): string {
    if (status === 'IN_STOCK') return 'Con existencias';
    if (status === 'OUT_OF_STOCK') return 'Sin existencias';
    return 'No aplica';
  }

  actions(item: InventoryStockItem): CxMenuAction[] {
    const list: CxMenuAction[] = [{ id: 'detail', label: 'Ver detalle' }];
    if (item.controlled) {
      list.push({ id: 'kardex', label: 'Ver Kardex' });
      if (this.canManage()) {
        list.push({ id: 'adjust', label: 'Ajustar existencia' });
      }
    }
    return list;
  }

  selectAction(actionId: string, item: InventoryStockItem) {
    if (actionId === 'detail') {
      this.detailItem.set(item);
      return;
    }
    if (actionId === 'kardex') {
      this.openKardex(item);
      return;
    }
    if (actionId === 'adjust') {
      this.openAdjustment(item);
    }
  }

  openKardex(item: InventoryStockItem) {
    this.detailItem.set(null);
    void this.router.navigate([inventoryKardexRoute], {
      queryParams: {
        variantId: item.variantId,
        ...(item.warehouseId ? { warehouseId: item.warehouseId } : {}),
        ...(item.locationId ? { locationId: item.locationId } : {}),
      },
    });
  }

  openAdjustment(item: InventoryStockItem) {
    this.detailItem.set(null);
    void this.router.navigate([inventoryAdjustmentsRoute], {
      queryParams: {
        variantId: item.variantId,
        ...(item.warehouseId ? { warehouseId: item.warehouseId } : {}),
        ...(item.locationId ? { locationId: item.locationId } : {}),
      },
    });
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
