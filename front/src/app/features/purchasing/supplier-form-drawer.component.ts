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
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { CxBadge, CxDrawer, CxInput } from '@creatix/components';
import {
  Supplier,
  SupplierDocumentType,
  SupplierDuplicateMatch,
  SupplierDuplicateReason,
  SupplierPersonType,
  SuppliersService,
} from '../../core/services/suppliers.service';

@Component({
  selector: 'app-supplier-form-drawer',
  imports: [ReactiveFormsModule, CxDrawer, CxInput, CxBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './supplier-form-drawer.component.html',
  styleUrl: './supplier-form-drawer.component.scss',
})
export class SupplierFormDrawerComponent implements OnChanges, OnDestroy {
  private readonly fb = inject(FormBuilder);
  private readonly service = inject(SuppliersService);

  readonly open = input(false);
  readonly supplier = input<Supplier | null>(null);
  readonly closed = output<void>();
  readonly saved = output<Supplier>();

  readonly saving = signal(false);
  readonly formError = signal('');
  readonly duplicates = signal<SupplierDuplicateMatch[]>([]);
  readonly confirmDiscard = signal(false);

  readonly documentTypes: readonly { value: SupplierDocumentType; label: string }[] =
    [
      { value: 'J', label: 'J (Jurídico)' },
      { value: 'V', label: 'V (Venezolano)' },
      { value: 'E', label: 'E (Extranjero)' },
      { value: 'G', label: 'G (Gubernamental)' },
      { value: 'P', label: 'P (Pasaporte)' },
      { value: 'OTHER', label: 'Otro' },
    ];

  readonly form = this.fb.nonNullable.group({
    personType: ['LEGAL' as SupplierPersonType, Validators.required],
    name: ['', [Validators.required, Validators.maxLength(180)]],
    documentType: ['J' as SupplierDocumentType],
    documentNumber: ['', Validators.maxLength(40)],
    phone: ['', Validators.maxLength(40)],
    whatsapp: ['', Validators.maxLength(40)],
    email: ['', [Validators.email, Validators.maxLength(160)]],
    address: ['', Validators.maxLength(500)],
    notes: ['', Validators.maxLength(2000)],
  });

  readonly drawerTitle = computed(() => {
    if (this.confirmDiscard()) return 'Descartar cambios';
    return this.supplier() ? 'Editar proveedor' : 'Nuevo proveedor';
  });

  private dupTimer?: ReturnType<typeof setTimeout>;

  ngOnChanges(changes: SimpleChanges) {
    if (changes['open'] || changes['supplier']) {
      if (this.open()) {
        this.hydrate();
      } else {
        clearTimeout(this.dupTimer);
        this.confirmDiscard.set(false);
        this.duplicates.set([]);
        this.formError.set('');
      }
    }
  }

  ngOnDestroy() {
    clearTimeout(this.dupTimer);
  }

  private hydrate() {
    const item = this.supplier();
    this.formError.set('');
    this.duplicates.set([]);
    this.confirmDiscard.set(false);
    const personType: SupplierPersonType = item?.personType ?? 'LEGAL';
    this.form.reset({
      personType,
      name: item?.name ?? '',
      documentType:
        item?.documentType ?? (personType === 'LEGAL' ? 'J' : 'V'),
      documentNumber: item?.documentNumber ?? '',
      phone: item?.phone ?? '',
      whatsapp: item?.whatsapp ?? '',
      email: item?.email ?? '',
      address: item?.address ?? '',
      notes: item?.notes ?? '',
    });
    this.form.markAsPristine();
  }

  onPersonTypeChange(nextType: SupplierPersonType) {
    if (!this.form.controls.documentNumber.value.trim()) {
      this.form.controls.documentType.setValue(
        nextType === 'LEGAL' ? 'J' : 'V',
      );
    }
    this.scheduleDuplicateCheck();
  }

  scheduleDuplicateCheck() {
    clearTimeout(this.dupTimer);
    this.dupTimer = setTimeout(() => void this.runDuplicateCheck(), 350);
  }

  private async runDuplicateCheck() {
    const raw = this.form.getRawValue();
    const name = raw.name.trim();
    const docNum = raw.documentNumber.trim();
    const phone = raw.phone.trim();
    const whatsapp = raw.whatsapp.trim();
    if (
      name.length < 3 &&
      docNum.length < 4 &&
      phone.length < 6 &&
      whatsapp.length < 6
    ) {
      this.duplicates.set([]);
      return;
    }
    try {
      const matches = await this.service.checkDuplicates({
        excludeSupplierId: this.supplier()?.id ?? null,
        name: name || null,
        documentType: docNum ? raw.documentType : null,
        documentNumber: docNum || null,
        phone: phone || null,
        whatsapp: whatsapp || null,
      });
      if (this.open()) {
        this.duplicates.set(matches);
      }
    } catch {
      this.duplicates.set([]);
    }
  }

  requestClose() {
    if (this.saving()) return;
    if (this.form.dirty && !this.confirmDiscard()) {
      this.confirmDiscard.set(true);
      return;
    }
    this.confirmDiscard.set(false);
    this.closed.emit();
  }

  discardAndClose() {
    this.form.markAsPristine();
    this.confirmDiscard.set(false);
    this.closed.emit();
  }

  async submit() {
    if (this.saving()) return;
    this.form.markAllAsTouched();
    if (this.form.invalid) return;

    const raw = this.form.getRawValue();
    const name = raw.name.trim();
    if (!name) {
      this.form.controls.name.setErrors({ required: true });
      return;
    }
    const documentNumber = raw.documentNumber.trim() || null;

    this.saving.set(true);
    this.formError.set('');
    try {
      const result = await this.service.save(this.supplier()?.id, {
        personType: raw.personType,
        name,
        documentType: documentNumber ? raw.documentType : null,
        documentNumber,
        phone: raw.phone.trim() || null,
        whatsapp: raw.whatsapp.trim() || null,
        email: raw.email.trim() || null,
        address: raw.address.trim() || null,
        notes: raw.notes.trim() || null,
      });
      this.form.markAsPristine();
      this.saved.emit(result);
    } catch (error) {
      this.formError.set(this.messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  reasonLabel(reason: SupplierDuplicateReason): string {
    if (reason === 'DOCUMENT') return 'Mismo documento';
    if (reason === 'PHONE') return 'Mismo teléfono';
    return 'Nombre similar';
  }

  private messageOf(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      const msg = error.error?.message;
      if (Array.isArray(msg) && msg.length) return String(msg[0]);
      if (typeof msg === 'string' && msg) return msg;
    }
    return 'No se pudo guardar el proveedor. Intenta de nuevo.';
  }
}
