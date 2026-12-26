import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  CxActionMenu,
  CxAvatar,
  CxBadge,
  CxBreadcrumb,
  CxButton,
  CxCard,
  CxDrawer,
  CxEmptyState,
  CxInput,
  CxMenuAction,
  CxPageHeader,
  CxPagination,
  CxSelect,
  CxStatCard,
  CxTable,
  CxTableToolbar,
} from '@creatix/components';
import {
  Campaign,
  CampaignPage,
  CampaignQuery,
  CampaignStatus,
  CampaignsService,
} from '../../core/services/campaigns.service';
import { clientsRoute } from '../../core/services/clients.service';
import {
  OrderPaymentStatus,
  OrderStatus,
  OrderSummary,
  OrdersService,
  ordersRoute,
} from '../../core/services/orders.service';
import { TenantUsersService } from '../../core/services/tenant-users.service';
import { homeBreadcrumb } from '../../shared/home-breadcrumb';
import { CommercialNavComponent } from './commercial-nav.component';

type CampaignEditor =
  | { kind: 'form'; item?: Campaign }
  | { kind: 'status'; item: Campaign; nextStatus: CampaignStatus }
  | { kind: 'discard'; item?: Campaign };

@Component({
  selector: 'app-campaigns',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    CxBreadcrumb,
    CxPageHeader,
    CxButton,
    CxStatCard,
    CxCard,
    CxTableToolbar,
    CxTable,
    CxAvatar,
    CxBadge,
    CxActionMenu,
    CxEmptyState,
    CxPagination,
    CxDrawer,
    CxInput,
    CxSelect,
    CommercialNavComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './campaigns.component.html',
  styleUrl: './campaigns.component.scss',
})
export class CampaignsComponent implements OnInit, OnDestroy {
  private readonly service = inject(CampaignsService);
  private readonly ordersService = inject(OrdersService);
  private readonly users = inject(TenantUsersService);
  private readonly fb = inject(FormBuilder);

  readonly breadcrumbs = [homeBreadcrumb, { label: 'Campañas comerciales' }];
  readonly ordersPath = ordersRoute;
  readonly clientsPath = clientsRoute;
  readonly pageSizes = [12, 24, 48] as const;

  readonly query = signal<CampaignQuery>({
    page: 1,
    pageSize: 12,
    search: '',
    status: '',
    sort: 'recent',
  });
  readonly result = signal<CampaignPage | null>(null);
  readonly detailCampaign = signal<Campaign | null>(null);
  readonly campaignOrders = signal<OrderSummary[]>([]);
  readonly campaignOrdersPage = signal(1);
  readonly campaignOrdersTotalPages = signal(1);
  readonly campaignOrdersTotal = signal(0);
  readonly campaignOrdersLoading = signal(false);

  readonly campaignOrdersSummary = computed(() => {
    const total = this.campaignOrdersTotal();
    if (!total) return 'Sin pedidos';
    const page = this.campaignOrdersPage();
    const start = (page - 1) * 10 + 1;
    const end = Math.min(page * 10, total);
    return `Mostrando ${start}–${end} de ${total} pedidos`;
  });
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly canManage = signal(false);
  readonly error = signal('');
  readonly permissionError = signal('');
  readonly editor = signal<CampaignEditor | null>(null);
  readonly formError = signal('');
  readonly nameConflict = signal('');
  readonly feedback = signal('');

  private searchTimer?: ReturnType<typeof setTimeout>;
  private feedbackTimer?: ReturnType<typeof setTimeout>;

  readonly form = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(160)]],
    description: ['', Validators.maxLength(1000)],
    isPermanent: [false],
    startDate: [''],
    endDate: [''],
    status: ['ACTIVE' as CampaignStatus, Validators.required],
  });

  readonly summary = computed(() => {
    const page = this.result();
    if (!page || !page.total) return 'Sin resultados';
    const start = (page.page - 1) * page.pageSize + 1;
    const end = Math.min(page.page * page.pageSize, page.total);
    return `Mostrando ${start}–${end} de ${page.total} campañas`;
  });

  readonly hasFilters = computed(() => {
    const q = this.query();
    return q.search.trim().length > 0 || q.status !== '';
  });

  readonly drawerTitle = computed(() => {
    const state = this.editor();
    if (!state) return '';
    if (state.kind === 'form') {
      return state.item ? 'Editar campaña' : 'Nueva campaña';
    }
    if (state.kind === 'status') {
      return `Cambiar estado a ${this.statusLabel(state.nextStatus)}`;
    }
    return 'Descartar cambios';
  });

  ngOnInit() {
    void this.loadPermissions();
    void this.load();
  }

  ngOnDestroy() {
    clearTimeout(this.searchTimer);
    clearTimeout(this.feedbackTimer);
  }

  async loadPermissions() {
    try {
      const access = await this.users.permissions();
      this.canManage.set(access.permissions.includes('OPERATIONS_MANAGE'));
    } catch {
      this.canManage.set(false);
      this.permissionError.set(
        'No se pudieron validar los permisos comerciales de tu cuenta.',
      );
    }
  }

  async load() {
    this.loading.set(true);
    this.error.set('');
    try {
      const data = await this.service.list(this.query());
      this.result.set(data);
      const current = this.detailCampaign();
      if (current) {
        const refreshed = data.items.find((c) => c.id === current.id) ?? null;
        this.detailCampaign.set(refreshed);
      }
    } catch (error) {
      this.error.set(this.messageOf(error));
    } finally {
      this.loading.set(false);
    }
  }

  search(value: string) {
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      this.changeQuery({ search: value, page: 1 });
    }, 280);
  }

  filterStatus(value: string) {
    const valid: CampaignStatus[] = [
      'PLANNED',
      'ACTIVE',
      'FINISHED',
      'INACTIVE',
    ];
    const status = valid.includes(value as CampaignStatus)
      ? (value as CampaignStatus)
      : '';
    this.changeQuery({ status, page: 1 });
  }

  changePageSize(value: string) {
    const parsed = Number(value);
    const pageSize: 12 | 24 | 48 =
      parsed === 24 || parsed === 48 ? parsed : 12;
    this.changeQuery({ pageSize, page: 1 });
  }

  clearFilters() {
    clearTimeout(this.searchTimer);
    this.changeQuery({ search: '', status: '', page: 1 });
  }

  changeQuery(patch: Partial<CampaignQuery>) {
    this.query.update((current) => ({ ...current, ...patch }));
    void this.load();
  }

  openForm(item?: Campaign) {
    this.formError.set('');
    this.nameConflict.set('');
    this.form.reset({
      name: item?.name ?? '',
      description: item?.description ?? '',
      isPermanent: item?.isPermanent ?? false,
      startDate: item?.startDate ?? '',
      endDate: item?.endDate ?? '',
      status: item?.status ?? 'ACTIVE',
    });
    this.form.markAsPristine();
    this.editor.set({ kind: 'form', item });
  }

  onPermanentChange() {
    if (this.form.controls.isPermanent.value) {
      this.form.patchValue({ startDate: '', endDate: '' });
    }
  }

  actions(item: Campaign): CxMenuAction[] {
    const list: CxMenuAction[] = [{ id: 'detail', label: 'Ver detalle' }];
    if (!this.canManage()) return list;
    list.push({ id: 'edit', label: 'Editar campaña' });
    if (item.status !== 'ACTIVE') {
      list.push({ id: 'status:ACTIVE', label: 'Marcar como activa' });
    }
    if (item.status !== 'PLANNED') {
      list.push({ id: 'status:PLANNED', label: 'Marcar como planificada' });
    }
    if (item.status !== 'FINISHED') {
      list.push({ id: 'status:FINISHED', label: 'Finalizar campaña' });
    }
    if (item.status !== 'INACTIVE') {
      list.push({
        id: 'status:INACTIVE',
        label: 'Desactivar',
        destructive: true,
      });
    }
    return list;
  }

  openDetail(item: Campaign) {
    this.detailCampaign.set(item);
    void this.loadCampaignOrders(item.id, 1);
  }

  changeCampaignOrdersPage(page: number) {
    const active = this.detailCampaign();
    if (!active) return;
    void this.loadCampaignOrders(active.id, page);
  }

  async loadCampaignOrders(campaignId: string, page = 1) {
    this.campaignOrdersLoading.set(true);
    try {
      const res = await this.ordersService.list({
        page,
        pageSize: 10,
        search: '',
        scope: 'all',
        ownerUserId: '',
        status: '',
        campaignId,
        sort: 'recent',
      });
      if (this.detailCampaign()?.id === campaignId) {
        this.campaignOrders.set(res.items);
        this.campaignOrdersPage.set(res.page);
        this.campaignOrdersTotalPages.set(res.totalPages);
        this.campaignOrdersTotal.set(res.total);
      }
    } catch {
      if (this.detailCampaign()?.id === campaignId) {
        this.campaignOrders.set([]);
        this.campaignOrdersPage.set(1);
        this.campaignOrdersTotalPages.set(1);
        this.campaignOrdersTotal.set(0);
      }
    } finally {
      this.campaignOrdersLoading.set(false);
    }
  }

  orderStatusLabel(status: OrderStatus): string {
    switch (status) {
      case 'CONFIRMED':
        return 'Confirmado';
      case 'DELIVERED':
        return 'Entregado';
      case 'CANCELLED':
        return 'Cancelado';
      default:
        return 'Borrador';
    }
  }

  orderStatusTone(
    status: OrderStatus,
  ): 'success' | 'warning' | 'error' | 'primary' | 'neutral' {
    switch (status) {
      case 'CONFIRMED':
        return 'success';
      case 'DELIVERED':
        return 'primary';
      case 'CANCELLED':
        return 'error';
      default:
        return 'warning';
    }
  }

  paymentStatusLabel(status: OrderPaymentStatus): string {
    switch (status) {
      case 'PAID':
        return 'Pagado';
      case 'PARTIAL':
        return 'Parcial';
      case 'REFUNDED':
        return 'Reembolsado';
      default:
        return 'Sin pago';
    }
  }

  formatMoney(raw: string): string {
    const n = Number(raw) || 0;
    return n.toLocaleString('es-VE', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  editFromDetail(item: Campaign) {
    this.detailCampaign.set(null);
    this.openForm(item);
  }

  selectAction(actionId: string, item: Campaign) {
    if (actionId === 'detail') {
      this.openDetail(item);
      return;
    }
    if (actionId === 'edit') {
      this.openForm(item);
      return;
    }
    if (actionId.startsWith('status:')) {
      const nextStatus = actionId.slice(7) as CampaignStatus;
      this.formError.set('');
      this.editor.set({ kind: 'status', item, nextStatus });
    }
  }

  requestClose() {
    const state = this.editor();
    if (!state || this.saving()) return;
    if (state.kind === 'form' && this.form.dirty) {
      this.editor.set({ kind: 'discard', item: state.item });
      return;
    }
    this.editor.set(null);
  }

  resumeForm(item?: Campaign) {
    this.editor.set({ kind: 'form', item });
  }

  discardChanges() {
    this.form.markAsPristine();
    this.editor.set(null);
  }

  async submit() {
    const state = this.editor();
    if (!state || this.saving()) return;

    if (state.kind === 'status') {
      this.saving.set(true);
      this.formError.set('');
      try {
        const updated = await this.service.setStatus(
          state.item.id,
          state.nextStatus,
        );
        this.editor.set(null);
        if (this.detailCampaign()?.id === updated.id) {
          this.detailCampaign.set(updated);
        }
        this.notify(
          `Campaña "${updated.name}" actualizada a ${this.statusLabel(updated.status)}.`,
        );
        await this.load();
      } catch (error) {
        this.formError.set(this.messageOf(error));
      } finally {
        this.saving.set(false);
      }
      return;
    }

    if (state.kind !== 'form') return;
    this.form.markAllAsTouched();
    if (this.form.invalid) return;

    const raw = this.form.getRawValue();
    const name = raw.name.trim();
    if (!name) {
      this.form.controls.name.setErrors({ required: true });
      return;
    }
    if (
      !raw.isPermanent &&
      raw.startDate &&
      raw.endDate &&
      raw.endDate < raw.startDate
    ) {
      this.formError.set(
        'La fecha de fin no puede ser anterior a la fecha de inicio.',
      );
      return;
    }

    this.saving.set(true);
    this.formError.set('');
    this.nameConflict.set('');
    try {
      const saved = await this.service.save(state.item?.id, {
        name,
        description: raw.description.trim() || null,
        isPermanent: raw.isPermanent,
        startDate: raw.isPermanent ? null : raw.startDate || null,
        endDate: raw.isPermanent ? null : raw.endDate || null,
        status: raw.status,
      });
      this.form.markAsPristine();
      this.editor.set(null);
      if (this.detailCampaign()?.id === saved.id) {
        this.detailCampaign.set(saved);
      }
      this.notify(
        state.item
          ? `Campaña "${saved.name}" actualizada.`
          : `Campaña "${saved.name}" creada.`,
      );
      await this.load();
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 409) {
        this.nameConflict.set(this.messageOf(error));
      } else {
        this.formError.set(this.messageOf(error));
      }
    } finally {
      this.saving.set(false);
    }
  }

  statusLabel(status: CampaignStatus): string {
    switch (status) {
      case 'ACTIVE':
        return 'Activa';
      case 'PLANNED':
        return 'Planificada';
      case 'FINISHED':
        return 'Finalizada';
      default:
        return 'Inactiva';
    }
  }

  statusTone(
    campaign: Campaign,
  ): 'success' | 'warning' | 'primary' | 'neutral' {
    if (campaign.isPermanent && campaign.status === 'ACTIVE') return 'primary';
    switch (campaign.status) {
      case 'ACTIVE':
        return 'success';
      case 'PLANNED':
        return 'warning';
      default:
        return 'neutral';
    }
  }

  badgeLabel(campaign: Campaign): string {
    if (campaign.isPermanent && campaign.status === 'ACTIVE') {
      return 'Permanente';
    }
    return this.statusLabel(campaign.status);
  }

  dateRangeLabel(campaign: Campaign): string {
    if (campaign.isPermanent || (!campaign.startDate && !campaign.endDate)) {
      return 'Sin fecha límite';
    }
    const fmt = (iso: string) => {
      const [y, m, d] = iso.split('-');
      return `${d}/${m}/${y}`;
    };
    if (campaign.startDate && campaign.endDate) {
      return `${fmt(campaign.startDate)} – ${fmt(campaign.endDate)}`;
    }
    if (campaign.startDate) return `Desde ${fmt(campaign.startDate)}`;
    return `Hasta ${fmt(campaign.endDate!)}`;
  }

  private notify(message: string) {
    this.feedback.set(message);
    clearTimeout(this.feedbackTimer);
    this.feedbackTimer = setTimeout(() => this.feedback.set(''), 4000);
  }

  private messageOf(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      const msg = error.error?.message;
      if (Array.isArray(msg) && msg.length) return String(msg[0]);
      if (typeof msg === 'string' && msg) return msg;
      if (error.status === 403) {
        return 'No tienes permisos para consultar campañas de esta empresa.';
      }
    }
    return 'No se pudo completar la operación sobre campañas.';
  }
}
