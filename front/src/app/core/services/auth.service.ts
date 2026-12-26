import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';

interface AuthResult {
  accessToken: string;
  refreshToken: string;
  user: { firstName: string; lastName: string; email: string };
  tenant: { id: string; name: string; slug: string } | null;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  readonly user = signal<AuthResult['user'] | null>(this.restoreUser());
  readonly tenant = signal<AuthResult['tenant']>(this.restoreTenant());
  private refreshInFlight: Promise<string | null> | null = null;

  private readonly apiUrl = environment.apiUrl;

  isAuthenticated() {
    return !!localStorage.getItem('creatix_session');
  }

  async login(email: string, password: string) {
    try {
      const result = await firstValueFrom(this.http.post<AuthResult>(`${this.apiUrl}/auth/login`, {
        email,
        password,
      }));
      this.save(result);
      return;
    } catch {
      throw new Error('Correo o contraseña incorrectos');
    }
  }

  logout() {
    localStorage.removeItem('creatix_session');
    this.user.set(null);
    this.tenant.set(null);
    void this.router.navigate(['/login']);
  }

  private save(result: AuthResult) {
    localStorage.setItem('creatix_session', JSON.stringify(result));
    this.user.set(result.user);
    this.tenant.set(result.tenant);
  }

  private restoreUser(): AuthResult['user'] | null {
    try {
      return JSON.parse(localStorage.getItem('creatix_session') ?? 'null')?.user ?? null;
    } catch {
      return null;
    }
  }

  private restoreTenant(): AuthResult['tenant'] {
    try {
      return JSON.parse(localStorage.getItem('creatix_session') ?? 'null')?.tenant ?? null;
    } catch {
      return null;
    }
  }

  getAccessToken(): string | null {
    try {
      return JSON.parse(localStorage.getItem('creatix_session') ?? 'null')?.accessToken ?? null;
    } catch {
      return null;
    }
  }

  getRefreshToken(): string | null {
    try {
      return JSON.parse(localStorage.getItem('creatix_session') ?? 'null')?.refreshToken ?? null;
    } catch {
      return null;
    }
  }

  refreshAccessToken(): Promise<string | null> {
    if (this.refreshInFlight) return this.refreshInFlight;
    const refreshToken = this.getRefreshToken();
    if (!refreshToken) return Promise.resolve(null);

    this.refreshInFlight = firstValueFrom(
      this.http.post<AuthResult>(`${this.apiUrl}/auth/refresh`, { refreshToken }),
    )
      .then((result) => {
        this.save(result);
        return result.accessToken;
      })
      .catch(() => {
        this.logout();
        return null;
      })
      .finally(() => {
        this.refreshInFlight = null;
      });
    return this.refreshInFlight;
  }

  async switchTenant(tenantId: string) {
    const result = await firstValueFrom(this.http.post<AuthResult>(`${this.apiUrl}/auth/switch-tenant`, { tenantId }, {
      headers: { Authorization: `Bearer ${this.getAccessToken()}` },
    }));
    this.save(result);
  }

  async updateProfile(dto: { firstName?: string; lastName?: string; password?: string }) {
    const result = await firstValueFrom(this.http.patch<{ id: string; email: string; firstName: string; lastName: string | null }>(
      `${this.apiUrl}/auth/profile`,
      dto,
      { headers: { Authorization: `Bearer ${this.getAccessToken()}` } },
    ));
    const session = JSON.parse(localStorage.getItem('creatix_session') ?? '{}');
    localStorage.setItem('creatix_session', JSON.stringify({ ...session, user: result }));
    this.user.set({ firstName: result.firstName, lastName: result.lastName ?? '', email: result.email });
  }

  updateTenantName(name: string) {
    const current = this.tenant();
    if (!current) return;
    const updated = { ...current, name };
    this.tenant.set(updated);
    try {
      const session = JSON.parse(localStorage.getItem('creatix_session') ?? '{}');
      localStorage.setItem('creatix_session', JSON.stringify({ ...session, tenant: updated }));
    } catch {
      return;
    }
  }
}
