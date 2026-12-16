import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { CxBadge } from '@creatix/components';
import { CatalogRecordFields } from '../../core/services/catalog-records-api';
import {
  CancellationReturnReason, CancellationReturnReasonsService, ReasonType,
} from '../../core/services/cancellation-return-reasons.service';
import { CatalogRecordsPage } from '../../shared/catalog-records-page';
import { CatalogRecordsView } from '../../shared/catalog-records-view/catalog-records-view';

@Component({
  selector: 'app-cancellation-return-reasons',
  imports: [CatalogRecordsView, ReactiveFormsModule, CxBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './cancellation-return-reasons.component.html',
  styleUrl: './cancellation-return-reasons.component.scss',
})
export class CancellationReturnReasonsComponent extends CatalogRecordsPage<CancellationReturnReason> {
  readonly types = [
    { value: 'CANCELLATION', label: 'Cancelación' },
    { value: 'RETURN', label: 'Devolución' },
  ] as const;
  private readonly reasonFormBuilder = inject(FormBuilder).nonNullable;
  readonly reasonFields = this.reasonFormBuilder.group({
    type: this.reasonFormBuilder.control<ReasonType | ''>('', Validators.required),
    requiresObservations: false,
  });
  readonly typeLocked = signal(false);

  constructor() {
    super(inject(CancellationReturnReasonsService),
      { singular: 'motivo', plural: 'motivos', capitalized: 'Motivo', masculine: true },
      { name: 100, code: 30, description: 255 });
  }

  filterType(type: string) {
    this.changeQuery({ type: type || undefined, page: 1 });
  }

  protected override resetForm(item?: CancellationReturnReason) {
    super.resetForm(item);
    this.reasonFields.reset({
      type: { value: item?.type ?? '', disabled: item?.isTypeLocked ?? false },
      requiresObservations: item?.requiresObservations ?? false,
    });
    this.typeLocked.set(item?.isTypeLocked ?? false);
  }

  protected override validateForm() {
    this.reasonFields.markAllAsTouched();
    return super.validateForm() && this.reasonFields.valid;
  }

  protected override formFields(): CatalogRecordFields & { type?: ReasonType; requiresObservations: boolean } {
    const { type, requiresObservations } = this.reasonFields.getRawValue();
    return {
      ...super.formFields(),
      ...(type && !this.typeLocked() ? { type } : {}),
      requiresObservations,
    };
  }

  protected override handleSaveError(error: unknown) {
    if (!(error instanceof HttpErrorResponse) || error.status !== 409 ||
      error.error?.code !== 'REASON_TYPE_LOCKED') return;
    const currentType: unknown = error.error.currentType;
    if (currentType !== 'CANCELLATION' && currentType !== 'RETURN') return;
    this.reasonFields.controls.type.setValue(currentType);
    this.reasonFields.controls.type.disable();
    this.typeLocked.set(true);
  }
}
