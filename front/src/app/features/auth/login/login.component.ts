import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { CxButton, CxInput } from '@creatix/components';
import { AuthService } from '../../../core/services/auth.service';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, CxButton, CxInput],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="login-shell">
      <section class="brand-panel" aria-label="Creatix">
        <img class="brand-logo" src="/branding/creatix-logo.png" alt="Creatix">
        <div class="brand-copy">
          <p class="eyebrow">PLATAFORMA PARA CREAR NEGOCIOS</p>
          <h1>Crea más.<br><strong>Gestiona mejor.</strong></h1>
          <p>Transforma tu creatividad en un negocio organizado.</p>
        </div>
        <div class="orbit orbit-one"></div>
        <div class="orbit orbit-two"></div>
        <div class="preview preview-orders"><b>24</b><span>Pedidos nuevos</span></div>
        <div class="preview preview-production"><i></i><span>Producción al día</span></div>
      </section>

      <section class="form-panel">
        <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
          <img class="mobile-logo" src="/branding/creatix-logo.png" alt="Creatix">
          <h2>¡Bienvenido a Creatix!</h2>
          <p class="subtitle">Inicia sesión para gestionar tu negocio</p>
          @if (error()) { <div class="error-banner" role="alert">{{ error() }}</div> }
          <cx-input label="Correo electrónico" [hint]="submitted() && form.controls.email.invalid ? 'Ingresa un correo válido' : ''">
            <input formControlName="email" type="email" autocomplete="email" placeholder="nombre@empresa.com">
          </cx-input>
          <cx-input label="Contraseña" [hint]="submitted() && form.controls.password.invalid ? 'La contraseña es requerida' : ''">
            <div class="password-wrap">
              <input formControlName="password" [type]="showPassword() ? 'text' : 'password'" autocomplete="current-password" placeholder="••••••••">
              <button type="button" (click)="showPassword.set(!showPassword())" [attr.aria-label]="showPassword() ? 'Ocultar contraseña' : 'Mostrar contraseña'">{{ showPassword() ? 'Ocultar' : 'Ver' }}</button>
            </div>
          </cx-input>
          <div class="form-options">
            <label><input type="checkbox" formControlName="remember"> <span>Recordar sesión</span></label>
            <button type="button" class="link">¿Olvidaste tu contraseña?</button>
          </div>
          <cx-button type="submit" [disabled]="loading()">{{ loading() ? 'Iniciando sesión...' : 'Iniciar sesión' }}</cx-button>
        </form>
        <footer>© 2026 Creatix · Crea más. Gestiona mejor.</footer>
      </section>
    </main>
  `,
  styles: [`
    :host { display: block } h1,h2 { font-family: Poppins, sans-serif }
    .login-shell { min-height: 100vh; display: grid; grid-template-columns: minmax(420px,1.08fr) minmax(420px,.92fr); background: var(--cx-surface) }
    .brand-panel { position: relative; overflow: hidden; padding: 48px 7%; color: #fff; background: var(--cx-gradient) }
    .brand-panel::after { content:\"\"; position:absolute; width:520px; height:520px; right:-280px; bottom:-280px; border:1px solid rgba(255,255,255,.25); border-radius:50%; box-shadow:0 0 0 70px rgba(255,255,255,.05),0 0 0 140px rgba(255,255,255,.04) }
    .brand-logo { position:relative; z-index:2; width:min(280px,38%); height:auto; }
    .brand-copy { position:absolute; z-index:2; left:7%; bottom:15% }
    .eyebrow { font-size:12px; letter-spacing:.16em; font-weight:800 }
    h1 { margin:12px 0 16px; font-size:clamp(44px,5vw,72px); line-height:.98 }
    h1 strong { color:#c4b5fd }
    .brand-copy>p:last-child { max-width:430px; font-size:20px }
    .orbit { position:absolute; border:1px solid rgba(255,255,255,.25); border-radius:50%; transform:rotate(-20deg) }
    .orbit-one { width:700px; height:260px; right:-310px; top:18% }.orbit-two { width:520px; height:190px; left:-260px; bottom:5% }
    .preview { position:absolute; z-index:3; display:flex; align-items:center; gap:10px; border:1px solid rgba(255,255,255,.25); border-radius:16px; background:rgba(255,255,255,.12); backdrop-filter:blur(12px); box-shadow:var(--cx-shadow); font-size:12px }
    .preview-orders { top:20%; right:8%; padding:12px 16px }.preview-orders b{font-size:24px}.preview-production{right:15%; bottom:7%; padding:10px 14px}.preview-production i{width:12px;height:12px;border-radius:50%;background:#5eead4}
    .form-panel { display:grid; grid-template-rows:1fr auto; align-items:center; min-height:100vh; padding:48px clamp(32px,8vw,100px) 24px }
    form { width:min(420px,100%); margin:auto }
    h2 { margin:0 0 8px; font-size:32px }.subtitle{margin:0 0 32px;color:var(--cx-text-secondary)}
    cx-input { display:block; margin-bottom:18px }
    input:not([type=checkbox]) { width:100%; height:48px; border:1px solid var(--cx-border); border-radius:12px; padding:0 14px; outline:none; color:var(--cx-dark); background:#fff }
    input:focus { border-color:var(--cx-primary); box-shadow:0 0 0 3px rgba(124,58,237,.10) }
    .password-wrap{position:relative}.password-wrap input{padding-right:64px}.password-wrap button{position:absolute;right:10px;top:11px;border:0;background:transparent;color:var(--cx-primary);font-weight:800}
    .form-options{display:flex;align-items:center;justify-content:space-between;margin:2px 0 24px;font-size:13px}.form-options label{display:flex;gap:8px}.link{border:0;background:none;color:var(--cx-primary);font-weight:800}
    .error-banner{margin-bottom:16px;padding:11px 13px;border-radius:10px;color:#b91c1c;background:#fee2e2;font-size:13px}
    footer{text-align:center;color:var(--cx-text-secondary);font-size:12px}.mobile-logo{display:none}
    @media(max-width:850px){.login-shell{grid-template-columns:1fr}.brand-panel{display:none}.form-panel{padding:24px}.mobile-logo{display:block;width:180px;height:auto;margin-bottom:60px}footer{margin-top:40px}}
  `],
})
export class LoginComponent {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly showPassword = signal(false);
  readonly loading = signal(false);
  readonly submitted = signal(false);
  readonly error = signal('');
  readonly form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
    remember: [true],
  });

  async submit() {
    this.submitted.set(true);
    if (this.form.invalid) return;
    this.loading.set(true);
    this.error.set('');
    try {
      await this.auth.login(this.form.controls.email.value, this.form.controls.password.value);
      await this.router.navigate(['/dashboard']);
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'No fue posible iniciar sesión');
    } finally {
      this.loading.set(false);
    }
  }
}
