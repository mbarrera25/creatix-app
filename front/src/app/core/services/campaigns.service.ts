import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from './auth.service';
import { CatalogPage } from './catalog-page';
import { environment } from '../../../environments/environment';

export const campaignsRoute = '/campanas';

export type CampaignStatus = 'PLANNED' | 'ACTIVE' | 'FINISHED' | 'INACTIVE';

export interface Campaign {
  id: string;
  tenantId: string;
  name: string;
  description: string | null;
  startDate: string | null;
  endDate: string | null;
  isPermanent: boolean;
  status: CampaignStatus;
  ordersCount: number;
  createdByUserId: string | null;
  updatedByUserId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CampaignQuery {
  page: number;
  pageSize: 12 | 24 | 48;
  search: string;
  status: '' | CampaignStatus;
  sort: 'recent' | 'name' | '-name' | 'startDate' | '-startDate';
  selectableForOrder?: boolean;
}

export interface CampaignPage extends CatalogPage<Campaign> {
  totalPages: number;
  stats: {
    total: number;
    active: number;
    planned: number;
    finished: number;
    inactive: number;
  };
}

export interface CampaignPayload {
  name: string;
  description: string | null;
  startDate: string | null;
  endDate: string | null;
  isPermanent: boolean;
  status: CampaignStatus;
}

@Injectable({ providedIn: 'root' })
export class CampaignsService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly url = `${environment.apiUrl}/tenants/active/campaigns`;

  list({ status, selectableForOrder, ...pagination }: CampaignQuery) {
    return firstValueFrom(
      this.http.get<CampaignPage>(this.url, {
        ...this.options(),
        params: {
          ...pagination,
          ...(status ? { status } : {}),
          ...(selectableForOrder ? { selectableForOrder: 'true' } : {}),
        },
      }),
    );
  }

  find(id: string) {
    return firstValueFrom(
      this.http.get<Campaign>(`${this.url}/${id}`, this.options()),
    );
  }

  save(id: string | undefined, payload: CampaignPayload) {
    return firstValueFrom(
      id
        ? this.http.patch<Campaign>(
            `${this.url}/${id}`,
            payload,
            this.options(),
          )
        : this.http.post<Campaign>(this.url, payload, this.options()),
    );
  }

  setStatus(id: string, status: CampaignStatus) {
    return firstValueFrom(
      this.http.patch<Campaign>(
        `${this.url}/${id}/status`,
        { status },
        this.options(),
      ),
    );
  }

  private options() {
    const token = this.auth.getAccessToken();
    return {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    };
  }
}
