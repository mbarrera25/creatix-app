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
import { RouterLink } from '@angular/router';
import {
  CxBadge,
  CxButton,
  CxDrawer,
  CxInput,
  CxSelect,
} from '@creatix/components';
import {
  Client,
  ClientDocumentType,
  ClientDuplicateMatch,
  ClientDuplicateReason,
  ClientsService,
  clientsRoute,
} from '../../core/services/clients.service';

@Component({
  selector: 'app-client-form-drawer',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    CxDrawer,
    CxInput,
    CxSelect,
    CxButton,
    CxBadge,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './client-form-drawer.component.html',
  styleUrl: './client-form-drawer.component.scss',
})
export class ClientFormDrawerComponent implements OnChanges, OnDestroy {
  private readonly fb = inject(FormBuilder);
  private readonly service = inject(ClientsService);

  readonly open = input(false);
  readonly client = input<Client | null>(null);
  readonly quickMode = input(false);
  readonly closed = output<void>();
  readonly saved = output<Client>();

  readonly clientsBase = clientsRoute;
  readonly saving = signal(false);
  readonly formError = signal('');
  readonly confirmDiscard = signal(false);
  readonly duplicates = signal<ClientDuplicateMatch[]>([]);
  readonly checkingDuplicates = signal(false);

  private dupTimer?: ReturnType<typeof setTimeout>;
  private dupSeq = 0;

  readonly form = this.fb.nonNullable.group({
    fullName: ['', [Validators.required, Validators.maxLength(180)]],
    documentType: ['V' as ClientDocumentType | ''],
    documentNumber: ['', Validators.maxLength(40)],
    phone: ['', Validators.maxLength(40)],
    whatsapp: ['', Validators.maxLength(40)],
    email: ['', [Validators.email, Validators.maxLength(160)]],
    instagram: ['', Validators.maxLength(80)],
    notes: ['', Validators.maxLength(1000)],
  });

  readonly title = computed(() => {
    if (this.confirmDiscard()) return 'Descartar cambios';
    if (this.client()) return 'Editar cliente';
    return this.quickMode() ? 'Alta rápida de cliente' : 'Nuevo cliente';
  });

  ngOnChanges(changes: SimpleChanges) {
    if (changes['open'] || changes['client']) {
      if (this.open()) {
        this.resetForm();
      } else {
        this.confirmDiscard.set(false);
        this.duplicates.set([]);
        clearTimeout(this.dupTimer);
      }
    }
  }

  ngOnDestroy() {
    clearTimeout(this.dupTimer);
  }

  resetForm() {
    const item = this.client();
    this.confirmDiscard.set(false);
    this.formError.set('');
    this.duplicates.set([]);
    this.form.reset({
      fullName: item?.fullName ?? '',
      documentType: item?.documentType ?? 'V',
      documentNumber: item?.documentNumber ?? '',
      phone: item?.phone ?? '',
      whatsapp: item?.whatsapp ?? '',
      email: item?.email ?? '',
      instagram: item?.instagram ?? '',
      notes: item?.notes ?? '',
    });
    this.form.markAsPristine();
  }

  scheduleDuplicateCheck() {
    clearTimeout(this.dupTimer);
    this.dupTimer = setTimeout(() => void this.runDuplicateCheck(), 350);
  }

  async runDuplicateCheck() {
    const raw = this.form.getRawValue();
    const hasCriteria =
      raw.fullName.trim().length >= 3 ||
      raw.documentNumber.trim().length >= 4 ||
      raw.whatsapp.trim().length >= 6 ||
      raw.phone.trim().length >= 6;
    if (!hasCriteria) {
      this.duplicates.set([]);
      return;
    }

    const seq = ++this.dupSeq;
    this.checkingDuplicates.set(true);
    try {
      const matches = await this.service.checkDuplicates({
        fullName: raw.fullName.trim() || null,
        documentType: raw.documentNumber.trim()
          ? ((raw.documentType || 'V') as ClientDocumentType)
          : null,
        documentNumber: raw.documentNumber.trim() || null,
        phone: raw.phone.trim() || null,
        whatsapp: raw.whatsapp.trim() || null,
        excludeClientId: this.client()?.id ?? null,
      });
      if (seq === this.dupSeq) {
        this.duplicates.set(matches);
      }
    } catch {
      if (seq === this.dupSeq) {
        this.duplicates.set([]);
      }
    } finally {
      if (seq === this.dupSeq) {
        this.checkingDuplicates.set(false);
      }
    }
  }

  reasonLabel(reason: ClientDuplicateReason): string {
    switch (reason) {
      case 'DOCUMENT':
        return 'Mismo documento';
      case 'PHONE':
        return 'Mismo teléfono / WhatsApp';
      default:
        return 'Nombre homónimo';
    }
  }

  fieldError(name: keyof typeof this.form.controls): string {
    const ctrl = this.form.controls[name];
    if (!ctrl.touched && !ctrl.dirty) return '';
    if (ctrl.hasError('required')) return 'Este campo es obligatorio.';
    if (ctrl.hasError('email')) return 'Ingresa un correo electrónico válido.';
    if (ctrl.hasError('maxlength')) return 'Supera la longitud máxima permitida.';
    return '';
  }

  requestClose() {
    if (this.saving()) return;
    if (this.confirmDiscard()) {
      this.confirmDiscard.set(false);
      return;
    }
    if (this.form.dirty) {
      this.confirmDiscard.set(true);
      return;
    }
    this.closed.emit();
  }

  discard() {
    this.confirmDiscard.set(false);
    this.form.markAsPristine();
    this.closed.emit();
  }

  async submit() {
    if (this.saving()) return;
    this.form.markAllAsTouched();
    if (this.form.invalid) return;

    const raw = this.form.getRawValue();
    const fullName = raw.fullName.trim();
    if (!fullName) {
      this.form.controls.fullName.setErrors({ required: true });
      return;
    }

    const docNumber = raw.documentNumber.trim() || null;
    this.saving.set(true);
    this.formError.set('');

    try {
      const result = await this.service.save(this.client()?.id, {
        fullName,
        documentType: docNumber
          ? ((raw.documentType || 'V') as ClientDocumentType)
          : null,
        documentNumber: docNumber,
        phone: raw.phone.trim() || null,
        whatsapp: raw.whatsapp.trim() || null,
        email: raw.email.trim() || null,
        instagram: raw.instagram.trim() || null,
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

  private messageOf(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      const msg = error.error?.message;
      if (Array.isArray(msg) && msg.length) return String(msg[0]);
      if (typeof msg === 'string' && msg) return msg;
    }
    return 'No se pudo guardar el cliente. Inténtalo de nuevo.';
  }
}
