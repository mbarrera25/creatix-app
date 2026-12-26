import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from './auth.service';
import { CatalogPage } from './catalog-page';
import { environment } from '../../../environments/environment';

export const purchasingBaseRoute = '/compras';
export const suppliersRoute = '/compras/proveedores';

export type SupplierPersonType = 'NATURAL' | 'LEGAL';
export type SupplierDocumentType = 'V' | 'E' | 'J' | 'G' | 'P' | 'OTHER';
export type SupplierDuplicateReason = 'DOCUMENT' | 'PHONE' | 'NAME';

export interface SupplierCurrencyAmount {
  currencyCode: string;
  amount: string;
}

export interface SupplierContact {
  id: string;
  tenantId: string;
  supplierId: string;
  name: string;
  roleOrDepartment: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  notes: string | null;
  isPrimary: boolean;
  isActive: boolean;
  createdByUserId: string | null;
  updatedByUserId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Supplier {
  id: string;
  tenantId: string;
  personType: SupplierPersonType;
  name: string;
  documentType: SupplierDocumentType | null;
  documentNumber: string | null;
  documentDisplay: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  isActive: boolean;
  contactsCount: number;
  primaryContactName: string | null;
  primaryContactPhone: string | null;
  purchasesCount: number;
  pendingBalancesByCurrency: SupplierCurrencyAmount[];
  createdByUserId: string | null;
  updatedByUserId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierDetail extends Supplier {
  contacts: SupplierContact[];
}

export interface SupplierDuplicateMatch {
  id: string;
  personType: SupplierPersonType;
  name: string;
  documentDisplay: string | null;
  phone: string | null;
  whatsapp: string | null;
  isActive: boolean;
  reasons: SupplierDuplicateReason[];
}

export interface SupplierQuery {
  page: number;
  pageSize: 5 | 10 | 20 | 50;
  search: string;
  status: 'all' | 'active' | 'inactive';
  personType: 'all' | SupplierPersonType;
  sort: 'name' | '-name' | 'recent' | '-recent';
}

export interface SupplierPage extends CatalogPage<Supplier> {
  totalPages: number;
  stats: {
    total: number;
    active: number;
    inactive: number;
    legal: number;
    natural: number;
  };
}

export interface SaveSupplierPayload {
  personType: SupplierPersonType;
  name: string;
  documentType?: SupplierDocumentType | null;
  documentNumber?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  address?: string | null;
  notes?: string | null;
  isActive?: boolean;
}

export interface SaveSupplierContactPayload {
  name: string;
  roleOrDepartment?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  notes?: string | null;
  isPrimary?: boolean;
}

@Injectable({ providedIn: 'root' })
export class SuppliersService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly url = `${environment.apiUrl}/tenants/active/suppliers`;

  list(query: SupplierQuery) {
    return firstValueFrom(
      this.http.get<SupplierPage>(this.url, {
        ...this.options(),
        params: {
          page: query.page,
          pageSize: query.pageSize,
          ...(query.search.trim() ? { search: query.search.trim() } : {}),
          status: query.status,
          personType: query.personType,
          sort: query.sort,
        },
      }),
    );
  }

  find(id: string) {
    return firstValueFrom(
      this.http.get<SupplierDetail>(`${this.url}/${id}`, this.options()),
    );
  }

  checkDuplicates(payload: {
    excludeSupplierId?: string | null;
    name?: string | null;
    documentType?: SupplierDocumentType | null;
    documentNumber?: string | null;
    phone?: string | null;
    whatsapp?: string | null;
  }) {
    return firstValueFrom(
      this.http.post<SupplierDuplicateMatch[]>(
        `${this.url}/check-duplicates`,
        payload,
        this.options(),
      ),
    );
  }

  save(id: string | undefined, payload: SaveSupplierPayload) {
    if (id) {
      return firstValueFrom(
        this.http.patch<Supplier>(
          `${this.url}/${id}`,
          payload,
          this.options(),
        ),
      );
    }
    return firstValueFrom(
      this.http.post<Supplier>(this.url, payload, this.options()),
    );
  }

  setStatus(id: string, isActive: boolean) {
    return firstValueFrom(
      this.http.patch<Supplier>(
        `${this.url}/${id}/status`,
        { isActive },
        this.options(),
      ),
    );
  }

  saveContact(
    supplierId: string,
    contactId: string | undefined,
    payload: SaveSupplierContactPayload,
  ) {
    if (contactId) {
      return firstValueFrom(
        this.http.patch<SupplierContact>(
          `${this.url}/${supplierId}/contacts/${contactId}`,
          payload,
          this.options(),
        ),
      );
    }
    return firstValueFrom(
      this.http.post<SupplierContact>(
        `${this.url}/${supplierId}/contacts`,
        payload,
        this.options(),
      ),
    );
  }

  setContactStatus(supplierId: string, contactId: string, isActive: boolean) {
    return firstValueFrom(
      this.http.patch<SupplierContact>(
        `${this.url}/${supplierId}/contacts/${contactId}/status`,
        { isActive },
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
