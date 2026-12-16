import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { CxCard } from '@creatix/components';
import { AuthService } from '../../core/services/auth.service';
import { signal } from '@angular/core';

@Component({
  selector: 'app-profile',
  imports: [CxCard, ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="heading"><div><p>Cuenta personal</p><h1>Mi perfil</h1></div></section>
    <cx-card>
      <form [formGroup]="form" (ngSubmit)="save()" novalidate>
        <div class="grid">
          <label>Nombre<input formControlName="firstName"></label>
          <label>Apellido<input formControlName="lastName"></label>
          <label>Nueva contraseña<input formControlName="password" type="password" autocomplete="new-password" placeholder="Dejar vacío para conservar"></label>
        </div>
        @if (message()) { <p class="message">{{ message() }}</p> }
        <button type="submit" [disabled]="form.invalid || saving()">{{ saving() ? 'Guardando...' : 'Guardar perfil' }}</button>
      </form>
    </cx-card>
  `,
  styles: [`.heading p{color:var(--cx-primary);font-size:12px;font-weight:800}.heading h1{font-family:Poppins;font-size:34px}form{display:grid;gap:16px;padding:20px}.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}.grid label{display:grid;gap:7px;color:var(--cx-text-secondary);font-size:12px;font-weight:800}input{height:44px;border:1px solid var(--cx-border);border-radius:12px;padding:0 12px}button{justify-self:end;min-height:44px;border:0;border-radius:12px;padding:0 16px;color:#fff;background:var(--cx-gradient);font-weight:800}.message{margin:0;color:var(--cx-success);font-size:12px}@media(max-width:680px){.grid{grid-template-columns:1fr}}`],
})
export class ProfileComponent {
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  readonly saving = signal(false);
  readonly message = signal('');
  readonly form = this.fb.nonNullable.group({
    firstName: [this.auth.user()?.firstName ?? '', [Validators.required, Validators.maxLength(100)]],
    lastName: [this.auth.user()?.lastName ?? '', Validators.maxLength(100)],
    password: ['', Validators.minLength(8)],
  });

  async save() {
    if (this.form.invalid) return;
    this.saving.set(true);
    this.message.set('');
    try {
      const value = this.form.getRawValue();
      await this.auth.updateProfile({ firstName: value.firstName, lastName: value.lastName, ...(value.password ? { password: value.password } : {}) });
      this.form.controls.password.setValue('');
      this.message.set('Perfil actualizado');
    } finally { this.saving.set(false); }
  }
}
