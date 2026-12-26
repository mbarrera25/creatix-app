import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from './auth.service';
import { environment } from '../../../environments/environment';

export interface TenantUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string | null;
  isActive: boolean;
  role: 'OWNER' | 'ADMIN' | 'MEMBER' | 'VIEWER';
  membershipId?: string;
}

export interface TenantPermissions {
  role: 'OWNER' | 'ADMIN' | 'MEMBER' | 'VIEWER';
  permissions: string[];
  matrix: Record<string, string[]>;
}

@Injectable({ providedIn: 'root' })
export class TenantUsersService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly apiUrl = environment.apiUrl;

  private headers() {
    const token = this.auth.getAccessToken();
    return token ? new HttpHeaders({ Authorization: `Bearer ${token}` }) : undefined;
  }

  list() {
    return firstValueFrom(this.http.get<TenantUser[]>(`${this.apiUrl}/tenants/active/users`, { headers: this.headers() }));
  }

  create(dto: { email: string; firstName: string; lastName?: string; password: string; role: 'ADMIN' | 'MEMBER' | 'VIEWER' }) {
    return firstValueFrom(this.http.post<TenantUser>(`${this.apiUrl}/tenants/active/users`, dto, { headers: this.headers() }));
  }

  updateRole(id: string, dto: { role?: 'ADMIN' | 'MEMBER' | 'VIEWER'; firstName?: string; lastName?: string; email?: string }) {
    return firstValueFrom(this.http.patch<TenantUser>(`${this.apiUrl}/tenants/active/users/${id}`, dto, { headers: this.headers() }));
  }

  deactivate(id: string) {
    return firstValueFrom(this.http.patch<{ success: boolean }>(`${this.apiUrl}/tenants/active/users/${id}/deactivate`, {}, { headers: this.headers() }));
  }

  permissions() {
    return firstValueFrom(this.http.get<TenantPermissions>(`${this.apiUrl}/tenants/active/permissions`, { headers: this.headers() }));
  }
}
