import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { CxBadge } from '@creatix/components';
import { CatalogRecordFields } from '../../core/services/catalog-records-api';
import { DeliveryMethod, DeliveryMethodsService, DeliveryRequirements } from '../../core/services/delivery-methods.service';
import { CatalogRecordsPage } from '../../shared/catalog-records-page';
import { CatalogRecordsView } from '../../shared/catalog-records-view/catalog-records-view';

const defaultRequirements: DeliveryRequirements = {
  requiresAddress: false,
  requiresDate: false,
  allowsAdditionalCost: false,
  requiresTracking: false,
};

@Component({
  selector: 'app-delivery-methods',
  imports: [CatalogRecordsView, ReactiveFormsModule, CxBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './delivery-methods.component.html',
  styleUrl: './delivery-methods.component.scss',
})
export class DeliveryMethodsComponent extends CatalogRecordsPage<DeliveryMethod> {
  readonly requirementFields = [
    { key: 'requiresAddress', label: 'Requiere dirección', badge: 'Dirección', description: 'Solicitar la dirección de entrega.' },
    { key: 'requiresDate', label: 'Requiere fecha', badge: 'Fecha', description: 'Solicitar la fecha de entrega.' },
    { key: 'allowsAdditionalCost', label: 'Permite costo adicional', badge: 'Costo adicional', description: 'Permitir registrar un costo de entrega opcional.' },
    { key: 'requiresTracking', label: 'Requiere seguimiento', badge: 'Seguimiento', description: 'Solicitar una referencia de seguimiento o guía.' },
  ] as const;
  readonly requirements = inject(FormBuilder).nonNullable.group(defaultRequirements);

  constructor() {
    super(inject(DeliveryMethodsService),
      { singular: 'modalidad', plural: 'modalidades', capitalized: 'Modalidad' },
      { name: 100, code: 30, description: 255 });
  }

  enabledRequirements(item: DeliveryMethod) {
    return this.requirementFields.filter(({ key }) => item[key]);
  }

  protected override resetForm(item?: DeliveryMethod) {
    super.resetForm(item);
    this.requirements.reset(item ?? defaultRequirements);
  }

  protected override formFields(): CatalogRecordFields & DeliveryRequirements {
    return { ...super.formFields(), ...this.requirements.getRawValue() };
  }
}
