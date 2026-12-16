import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { CxButton, CxInput, CxPagination } from '@creatix/components';
import { AuthService } from '../../core/services/auth.service';
import { UnitDimension, UnitOfMeasure, UnitOfMeasurePage, UnitsOfMeasureService, unitDimensions } from '../../core/services/units-of-measure.service';

@Component({
  selector: 'app-unit-of-measure-picker',
  imports: [CxButton, CxInput, CxPagination],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <cx-input label="Buscar unidad"><input #searchInput type="search" maxlength="100" [value]="search()"
      [disabled]="disabled()" (input)="changeSearch(searchInput.value)" placeholder="Nombre, código o símbolo" /></cx-input>
    <cx-input label="Magnitud de la unidad">
      <select #dimension [disabled]="disabled()" (change)="changeDimension(dimension.value)">
        <option value="">Todas las magnitudes</option>
        @for (entry of dimensions; track entry[0]) { <option [value]="entry[0]">{{ entry[1] }}</option> }
      </select>
    </cx-input>
    <cx-input label="Unidad de medida *">
      <select #unit [value]="selectedId()" [disabled]="disabled() || loading() || !!error()" (change)="select(unit.value)">
        <option value="">Selecciona una unidad</option>
        @if (selectedId() && !selectedInPage()) { <option [value]="selectedId()">{{ selectedLabel() }}</option> }
        @for (item of items(); track item.id) {
          <option [value]="item.id">{{ item.name }} ({{ item.symbol }})</option>
        }
      </select>
    </cx-input>
    @if (loading()) { <small role="status">Cargando unidades…</small> }
    @if (error()) {
      <small role="alert">{{ error() }}</small>
      <cx-button variant="secondary" [disabled]="disabled()" (click)="load()">Reintentar</cx-button>
    } @else if (result(); as page) {
      @if (page.total > 0) {
        <cx-pagination label="Paginación del selector de unidades" [page]="page.page" [totalPages]="page.totalPages"
          [summary]="page.total + ' unidades disponibles'" [busy]="loading() || disabled()" (pageChange)="load($event)" />
      } @else if (!loading()) {
        <small role="status">No hay unidades activas que coincidan.</small>
      }
    }
  `,
  styles: [`
    :host { display: grid; gap: 10px; min-width: 0 }
    select { width: 100% }
    cx-pagination { min-width: 0 }
  `],
})
export class UnitOfMeasurePicker {
  private readonly api = inject(UnitsOfMeasureService);
  private readonly auth = inject(AuthService);
  private request = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private dimension: UnitDimension | '' = '';
  readonly dimensions = Object.entries(unitDimensions);
  readonly selectedId = input('');
  readonly selectedLabel = input('');
  readonly disabled = input(false);
  readonly selected = output<UnitOfMeasure | null>();
  readonly search = signal('');
  readonly loading = signal(true);
  readonly error = signal('');
  readonly result = signal<UnitOfMeasurePage | null>(null);
  readonly items = computed(() => this.result()?.items ?? []);
  readonly selectedInPage = computed(() => this.items().some(({ id }) => id === this.selectedId()));

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      ++this.request;
      clearTimeout(this.timer);
    });
    void this.load();
  }

  changeSearch(search: string) {
    this.search.set(search);
    this.loading.set(true);
    ++this.request;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.load(), 180);
  }

  changeDimension(value: string) {
    if (value && !Object.hasOwn(unitDimensions, value)) return;
    this.dimension = value as UnitDimension | '';
    void this.load();
  }

  select(id: string) {
    if (id === this.selectedId()) return;
    this.selected.emit(this.items().find((item) => item.id === id) ?? null);
  }

  async load(page = 1) {
    clearTimeout(this.timer);
    const request = ++this.request;
    const tenantId = this.auth.tenant()?.id;
    const current = () => this.request === request && this.auth.tenant()?.id === tenantId;
    this.loading.set(true);
    this.error.set('');
    try {
      const result = await this.api.listActive({ page, dimension: this.dimension, search: this.search() });
      if (current()) this.result.set(result);
    } catch {
      if (current()) this.error.set('No fue posible cargar las unidades disponibles.');
    } finally {
      if (current()) this.loading.set(false);
    }
  }
}
