import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { CxBadge, CxCard } from '@creatix/components';
import { TenantDetails, TenantService } from '../../core/services/tenant.service';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-my-company',
  imports: [CxCard, CxBadge, ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="heading">
      <div>
        <p>Configuración empresarial</p>
        <h1>Mi empresa</h1>
        <span>Información de la empresa activa</span>
      </div>
    </section>

    @if (loading()) {
      <cx-card><div class="state">Cargando empresa...</div></cx-card>
    } @else if (error()) {
      <cx-card><div class="state error" role="alert">{{ error() }}</div></cx-card>
    } @else if (details(); as company) {
      <cx-card>
        <div class="company">
          <div class="company-mark" aria-hidden="true">{{ initials(company.tenant.name) }}</div>
          <div class="company-info">
            <small>Empresa activa</small>
            <h2>{{ company.tenant.name }}</h2>
            <code>{{ company.tenant.slug }}</code>
          </div>
          <cx-badge [tone]="company.tenant.status === 'ACTIVE' ? 'success' : 'warning'">
            {{ company.tenant.status }}
          </cx-badge>
        </div>
      </cx-card>

      <section class="details-grid">
        <cx-card>
          <div class="detail">
            <small>Identificador</small>
            <strong>{{ company.tenant.id }}</strong>
          </div>
        </cx-card>
        <cx-card>
          <div class="detail">
            <small>Rol empresarial</small>
            <strong>{{ company.membership.role }}</strong>
          </div>
        </cx-card>
      </section>

      @if (canEdit()) {
        <cx-card>
          <form class="company-form" [formGroup]="form" (ngSubmit)="save()" novalidate>
            <div class="form-heading"><div><small>Datos generales</small><h3>Configuración empresarial</h3></div></div>
            <div class="form-grid">
              <label>Nombre comercial<input formControlName="name" maxlength="150"></label>
              <label>Razón social<input formControlName="legalName" maxlength="150"></label>
              <label>Identificación fiscal<input formControlName="taxId" maxlength="50"></label>
              <label>Teléfono<input formControlName="phone" maxlength="30"></label>
              <label>Correo empresarial<input formControlName="email" type="email"></label>
              <label>Sitio web<input formControlName="website" maxlength="300"></label>
              <label class="full">Dirección<textarea formControlName="address" maxlength="300"></textarea></label>
            </div>
            @if (saveError()) { <p class="save-error" role="alert">{{ saveError() }}</p> }
            @if (saved()) { <p class="save-success" role="status">Configuración guardada</p> }
            <button class="save-button" type="submit" [disabled]="saving() || form.invalid">
              {{ saving() ? 'Guardando...' : 'Guardar cambios' }}
            </button>
          </form>
        </cx-card>
      }
    }
  `,
  styles: [`
    .heading { margin-bottom:24px }
    .heading p { margin:0 0 6px;color:var(--cx-primary);font-size:12px;font-weight:800 }
    .heading h1 { margin:0 0 4px;font-family:Poppins,sans-serif;font-size:34px }
    .heading span { color:var(--cx-text-secondary) }
    .state { min-height:140px;display:grid;place-items:center;padding:24px;color:var(--cx-text-secondary) }
    .state.error { color:var(--cx-error) }
    .company { display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:16px;padding:24px }
    .company-mark { width:64px;height:64px;display:grid;place-items:center;border-radius:18px;color:#fff;background:var(--cx-gradient);font-family:Poppins,sans-serif;font-size:20px;font-weight:800 }
    .company-info small,.detail small { color:var(--cx-text-secondary);font-size:12px }
    .company-info h2 { margin:4px 0;font-family:Poppins,sans-serif;font-size:24px }
    code { color:var(--cx-text-secondary) }
    .details-grid { display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:14px }
    .detail { display:grid;gap:8px;padding:20px }
    .detail strong { overflow-wrap:anywhere }
    .company-form { display:grid;gap:18px;padding:20px }
    .form-heading h3 { margin:4px 0;font-family:Poppins,sans-serif;font-size:16px }
    .form-heading small { color:var(--cx-text-secondary);font-size:11px }
    .form-grid { display:grid;grid-template-columns:1fr 1fr;gap:14px }
    .form-grid label { display:grid;gap:7px;color:var(--cx-text-secondary);font-size:12px;font-weight:800 }
    .form-grid input,.form-grid textarea { width:100%;border:1px solid var(--cx-border);border-radius:12px;padding:12px 13px;color:var(--cx-dark);outline:none;background:#fff }
    .form-grid textarea { min-height:82px;resize:vertical }
    .form-grid input:focus,.form-grid textarea:focus { border-color:var(--cx-primary);box-shadow:0 0 0 3px rgba(124,58,237,.10) }
    .form-grid .full { grid-column:1/-1 }
    .save-button { justify-self:end;min-height:44px;border:0;border-radius:12px;padding:0 16px;color:#fff;background:var(--cx-gradient);font-weight:800 }
    .save-button:disabled { opacity:.65 }
    .save-error { margin:0;color:var(--cx-error);font-size:12px }
    .save-success { margin:0;color:var(--cx-success);font-size:12px;font-weight:800 }
    @media(max-width:680px){.heading h1{font-size:27px}.company{grid-template-columns:auto 1fr}.company cx-badge{grid-column:1/-1}.details-grid{grid-template-columns:1fr}}
  `],
})
export class MyCompanyComponent implements OnInit {
  private readonly tenant = inject(TenantService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  readonly details = signal<TenantDetails | null>(null);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly saving = signal(false);
  readonly saved = signal(false);
  readonly saveError = signal('');
  readonly form = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(150)]],
    legalName: ['', Validators.maxLength(150)],
    taxId: ['', Validators.maxLength(50)],
    phone: ['', Validators.maxLength(30)],
    email: ['', [Validators.email]],
    address: ['', Validators.maxLength(300)],
    website: ['', Validators.maxLength(300)],
  });

  async ngOnInit() {
    try {
      this.details.set(await this.tenant.getActive());
      const company = this.details();
      if (company) this.patchForm(company);
    } catch {
      this.error.set('No fue posible cargar la empresa activa');
    } finally {
      this.loading.set(false);
    }
  }

  initials(name: string) {
    return name.split(/\s+/).slice(0, 2).map((word) => word[0] ?? '').join('').toUpperCase();
  }

  canEdit() {
    return ['OWNER', 'ADMIN'].includes(this.details()?.membership.role ?? '');
  }

  patchForm(company: TenantDetails) {
    this.form.reset({
      name: company.tenant.name,
      legalName: company.tenant.legalName ?? '',
      taxId: company.tenant.taxId ?? '',
      phone: company.tenant.phone ?? '',
      email: company.tenant.email ?? '',
      address: company.tenant.address ?? '',
      website: company.tenant.website ?? '',
    });
  }

  async save() {
    if (this.form.invalid) return;
    this.saving.set(true);
    this.saved.set(false);
    this.saveError.set('');
    try {
      const updated = await this.tenant.updateActive(this.form.getRawValue());
      this.details.set(updated);
      this.auth.updateTenantName(updated.tenant.name);
      this.patchForm(updated);
      this.saved.set(true);
    } catch {
      this.saveError.set('No fue posible guardar la configuración');
    } finally {
      this.saving.set(false);
    }
  }
}
