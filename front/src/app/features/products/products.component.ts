import { KeyValuePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { CxButton, CxInput, CxMenuAction } from '@creatix/components';
import { AuthService } from '../../core/services/auth.service';
import {
  Product, ProductDetail, ProductFields, ProductOptions, ProductsService, inventoryControls,
  productCapabilities, productTypes, supplyPreferences,
} from '../../core/services/products.service';
import { CatalogRecordsPage } from '../../shared/catalog-records-page';
import { CatalogRecordsView } from '../../shared/catalog-records-view/catalog-records-view';
import { productsBreadcrumbs } from './product-navigation';

@Component({
  selector: 'app-products',
  imports: [CatalogRecordsView, KeyValuePipe, ReactiveFormsModule, CxInput, CxButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './products.component.html',
  styleUrl: './products.component.scss',
})
export class ProductsComponent extends CatalogRecordsPage<Product> {
  private readonly products = inject(ProductsService);
  private readonly router = inject(Router);
  private readonly session = inject(AuthService);
  private readonly reloadOptions = signal(0);

  readonly productTypes = productTypes;
  readonly inventoryControls = inventoryControls;
  readonly supplyPreferences = supplyPreferences;
  readonly capabilities = productCapabilities;
  readonly breadcrumbs = productsBreadcrumbs;
  readonly options = signal<ProductOptions | null>(null);
  readonly optionError = signal(false);
  readonly detail = signal<ProductDetail | null>(null);
  readonly productFields = inject(FormBuilder).nonNullable.group({
    type: ['BASE' as ProductFields['type'], Validators.required],
    categoryId: [''],
    material: ['', Validators.maxLength(100)],
    baseUnitId: ['', Validators.required],
    supplyPreference: ['ON_DEMAND' as ProductFields['supplyPreference'], Validators.required],
    inventoryControl: ['NONE' as ProductFields['inventoryControl'], Validators.required],
    sellable: [true],
    purchasable: [false],
    customizable: [false],
    manufacturable: [false],
  });

  constructor() {
    super(inject(ProductsService),
      { singular: 'producto', plural: 'productos', capitalized: 'Producto', masculine: true },
      { name: 80, code: 20, description: 500 }, [5, 10, 20, 50]);

    this.productFields.controls.type.valueChanges.pipe(takeUntilDestroyed()).subscribe((type) => this.setServiceControls(type));
    effect((onCleanup) => {
      const state = this.editor();
      const tenantId = this.session.tenant()?.id;
      this.reloadOptions();
      if (state?.kind !== 'form' || !tenantId) return;
      let current = true;
      onCleanup(() => { current = false; });
      const isCurrent = () => current && this.session.tenant()?.id === tenantId && this.editor() === state;
      this.options.set(null);
      this.detail.set(null);
      this.optionError.set(false);
      void Promise.all([this.products.formOptions(), state.item ? this.products.find(state.item.id) : null])
        .then(([options, detail]) => {
          if (!isCurrent()) return;
          this.detail.set(detail);
          this.options.set(options);
        }).catch(() => {
          if (isCurrent()) this.optionError.set(true);
        });
    });
  }

  asProduct(product: Product) { return product; }

  retryOptions() {
    this.reloadOptions.update((attempt) => attempt + 1);
  }

  override actions(item: Product): CxMenuAction[] {
    return [
      { id: 'view', label: 'Ver ficha', icon: 'M3 12s3-6 9-6 9 6 9 6-3 6-9 6-9-6-9-6Z M12 12h.01', disabled: this.loading() || this.saving() },
      ...(this.canManage() ? super.actions(item) : []),
    ];
  }

  override selectAction(action: string, item: Product) {
    if (action === 'view') {
      if (!this.loading() && !this.saving()) void this.router.navigate(['/productos', item.id]);
      return;
    }
    super.selectAction(action, item);
  }

  override close() {
    if (this.editor()?.kind === 'form' && !this.saving() && (this.form.dirty || this.productFields.dirty)
      && !window.confirm('¿Descartar los cambios sin guardar?')) return;
    super.close();
  }

  override async submit() {
    if (this.editor()?.kind === 'form' && !this.options()) return;
    await super.submit();
  }

  protected override resetForm(item?: Product) {
    super.resetForm(item);
    this.productFields.reset({
      type: item?.type ?? 'BASE', categoryId: item?.categoryId ?? '', material: item?.material ?? '',
      baseUnitId: item?.baseUnitId ?? '', supplyPreference: item?.supplyPreference ?? 'ON_DEMAND',
      inventoryControl: item?.inventoryControl ?? 'NONE', sellable: item?.sellable ?? true,
      purchasable: item?.purchasable ?? false, customizable: item?.customizable ?? false,
      manufacturable: item?.manufacturable ?? false,
    }, { emitEvent: false });
    this.setServiceControls(this.productFields.controls.type.value);
  }

  protected override formFields(): ProductFields {
    const fields = this.productFields.getRawValue();
    return {
      ...super.formFields(), ...fields,
      material: fields.material.trim() || null, categoryId: fields.categoryId || null,
    };
  }

  protected override validateForm() {
    this.productFields.markAllAsTouched();
    return super.validateForm() && this.productFields.valid;
  }

  private setServiceControls(type: ProductFields['type']) {
    const { supplyPreference, inventoryControl } = this.productFields.controls;
    if (type === 'SERVICE') {
      supplyPreference.setValue('ON_DEMAND');
      inventoryControl.setValue('NONE');
      supplyPreference.disable();
      inventoryControl.disable();
    } else {
      supplyPreference.enable();
      inventoryControl.enable();
    }
  }
}
