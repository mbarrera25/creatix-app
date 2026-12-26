import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from './auth.service';
import { environment } from '../../../environments/environment';

export interface TenantDetails {
  tenant: {
    id: string;
    name: string;
    slug: string;
    status: 'PENDING' | 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
    legalName?: string | null;
    taxId?: string | null;
    phone?: string | null;
    email?: string | null;
    address?: string | null;
    website?: string | null;
  };
  membership: {
    role: 'OWNER' | 'ADMIN' | 'MEMBER' | 'VIEWER';
    isActive: boolean;
  };
}

@Injectable({ providedIn: 'root' })
export class TenantService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly apiUrl = environment.apiUrl;

  getActive(): Promise<TenantDetails> {
    const token = this.auth.getAccessToken();
    const headers = token ? new HttpHeaders({ Authorization: `Bearer ${token}` }) : undefined;
    return firstValueFrom(
      this.http.get<TenantDetails>(`${this.apiUrl}/tenants/active`, { headers }),
    );
  }

  updateActive(dto: Partial<{
    name: string;
    legalName: string;
    taxId: string;
    phone: string;
    email: string;
    address: string;
    website: string;
  }>): Promise<TenantDetails> {
    const token = this.auth.getAccessToken();
    const headers = token ? new HttpHeaders({ Authorization: `Bearer ${token}` }) : undefined;
    return firstValueFrom(
      this.http.patch<TenantDetails>(`${this.apiUrl}/tenants/active`, dto, { headers }),
    );
  }

  list(): Promise<Array<{ id: string; name: string; slug: string }>> {
    const token = this.auth.getAccessToken();
    const headers = token ? new HttpHeaders({ Authorization: `Bearer ${token}` }) : undefined;
    return firstValueFrom(this.http.get<Array<{ id: string; name: string; slug: string }>>(`${this.apiUrl}/tenants`, { headers }));
  }
}
