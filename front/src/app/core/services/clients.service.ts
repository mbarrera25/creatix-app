import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from './auth.service';
import { CatalogPage } from './catalog-page';
import { environment } from '../../../environments/environment';

export const clientsRoute = '/clientes';

export type ClientDocumentType = 'V' | 'E' | 'J' | 'G' | 'P' | 'OTHER';
export type ClientAddressType = 'STANDARD' | 'AGENCY';
export type ClientDuplicateReason = 'DOCUMENT' | 'PHONE' | 'NAME';

export interface CurrencyAmountSummary {
  currencyCode: string;
  amount: string;
}

export interface ClientDuplicateMatch {
  id: string;
  fullName: string;
  documentDisplay: string | null;
  whatsapp: string | null;
  phone: string | null;
  isActive: boolean;
  reasons: ClientDuplicateReason[];
}

export interface ClientAddress {
  id: string;
  tenantId: string;
  clientId: string;
  label: string;
  addressType: ClientAddressType;
  courierAgency: string | null;
  agencyId?: string | null;
  agencyCode?: string | null;
  agencyBranch: string | null;
  recipientName?: string | null;
  recipientDocument?: string | null;
  recipientPhone?: string | null;
  addressLine: string;
  reference: string | null;
  city: string | null;
  state: string | null;
  deliveryNotes: string | null;
  isPrimary: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ClientContact {
  id: string;
  tenantId: string;
  clientId: string;
  name: string;
  roleOrRelation: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  notes: string | null;
  isPrimary: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Client {
  id: string;
  tenantId: string;
  fullName: string;
  documentType: ClientDocumentType | null;
  documentNumber: string | null;
  documentDisplay: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  instagram: string | null;
  notes: string | null;
  isActive: boolean;
  addressesCount: number;
  contactsCount: number;
  ordersCount: number;
  pendingBalancesByCurrency: CurrencyAmountSummary[];
  possibleDuplicates?: ClientDuplicateMatch[];
  createdByUserId: string | null;
  updatedByUserId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ClientDetail extends Client {
  addresses: ClientAddress[];
  contacts: ClientContact[];
  totalPurchasedByCurrency: CurrencyAmountSummary[];
}

export interface ClientQuery {
  page: number;
  pageSize: 10 | 20 | 50;
  search: string;
  status: '' | 'active' | 'inactive';
  sort: 'name' | '-name' | 'recent' | '-recent';
}

export interface ClientPage extends CatalogPage<Client> {
  totalPages: number;
  stats: {
    total: number;
    active: number;
    inactive: number;
  };
}

export interface ClientPayload {
  fullName: string;
  documentType: ClientDocumentType | null;
  documentNumber: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  instagram: string | null;
  notes: string | null;
}

export interface ClientDuplicateCheckPayload {
  fullName?: string | null;
  documentType?: ClientDocumentType | null;
  documentNumber?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
  excludeClientId?: string | null;
}

export interface ClientAddressPayload {
  label: string;
  addressType: ClientAddressType;
  courierAgency: string | null;
  agencyId?: string | null;
  agencyCode?: string | null;
  agencyBranch: string | null;
  recipientName?: string | null;
  recipientDocument?: string | null;
  recipientPhone?: string | null;
  addressLine: string;
  reference: string | null;
  city: string | null;
  state: string | null;
  deliveryNotes: string | null;
  isPrimary: boolean;
}

export interface ClientContactPayload {
  name: string;
  roleOrRelation: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  notes: string | null;
  isPrimary: boolean;
}

export interface ClientDeliverySnapshot {
  clientId: string;
  clientName: string;
  clientWhatsapp: string | null;
  clientPhone: string | null;
  addressId: string | null;
  addressLabel: string | null;
  addressType: ClientAddressType | null;
  courierAgency: string | null;
  agencyId?: string | null;
  agencyCode?: string | null;
  agencyBranch: string | null;
  recipientName?: string | null;
  recipientDocument?: string | null;
  recipientPhone?: string | null;
  addressLine: string | null;
  reference: string | null;
  city: string | null;
  state: string | null;
  deliveryNotes: string | null;
  contactId: string | null;
  contactName: string | null;
  contactRole: string | null;
  contactPhone: string | null;
  contactWhatsapp: string | null;
  capturedAt: string;
}

export interface ClientDeliveryOptions {
  clientId: string;
  clientName: string;
  addresses: ClientAddress[];
  contacts: ClientContact[];
  defaultSnapshot: ClientDeliverySnapshot;
}

@Injectable({ providedIn: 'root' })
export class ClientsService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly url = `${environment.apiUrl}/tenants/active/clients`;

  list({ status, ...pagination }: ClientQuery) {
    return firstValueFrom(
      this.http.get<ClientPage>(this.url, {
        ...this.options(),
        params: {
          ...pagination,
          ...(status ? { status } : {}),
        },
      }),
    );
  }

  find(id: string) {
    return firstValueFrom(
      this.http.get<ClientDetail>(`${this.url}/${id}`, this.options()),
    );
  }

  checkDuplicates(payload: ClientDuplicateCheckPayload) {
    return firstValueFrom(
      this.http.post<ClientDuplicateMatch[]>(
        `${this.url}/check-duplicates`,
        payload,
        this.options(),
      ),
    );
  }

  save(id: string | undefined, payload: ClientPayload) {
    return firstValueFrom(
      id
        ? this.http.patch<Client>(`${this.url}/${id}`, payload, this.options())
        : this.http.post<Client>(this.url, payload, this.options()),
    );
  }

  setStatus(id: string, isActive: boolean) {
    return firstValueFrom(
      this.http.patch<Client>(
        `${this.url}/${id}/status`,
        { isActive },
        this.options(),
      ),
    );
  }

  saveAddress(
    clientId: string,
    addressId: string | undefined,
    payload: ClientAddressPayload,
  ) {
    return firstValueFrom(
      addressId
        ? this.http.patch<ClientAddress>(
            `${this.url}/${clientId}/addresses/${addressId}`,
            payload,
            this.options(),
          )
        : this.http.post<ClientAddress>(
            `${this.url}/${clientId}/addresses`,
            payload,
            this.options(),
          ),
    );
  }

  setAddressStatus(clientId: string, addressId: string, isActive: boolean) {
    return firstValueFrom(
      this.http.patch<ClientAddress>(
        `${this.url}/${clientId}/addresses/${addressId}/status`,
        { isActive },
        this.options(),
      ),
    );
  }

  saveContact(
    clientId: string,
    contactId: string | undefined,
    payload: ClientContactPayload,
  ) {
    return firstValueFrom(
      contactId
        ? this.http.patch<ClientContact>(
            `${this.url}/${clientId}/contacts/${contactId}`,
            payload,
            this.options(),
          )
        : this.http.post<ClientContact>(
            `${this.url}/${clientId}/contacts`,
            payload,
            this.options(),
          ),
    );
  }

  setContactStatus(clientId: string, contactId: string, isActive: boolean) {
    return firstValueFrom(
      this.http.patch<ClientContact>(
        `${this.url}/${clientId}/contacts/${contactId}/status`,
        { isActive },
        this.options(),
      ),
    );
  }

  getDeliveryOptions(clientId: string) {
    return firstValueFrom(
      this.http.get<ClientDeliveryOptions>(
        `${this.url}/${clientId}/delivery-options`,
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
