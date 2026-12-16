import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  OnChanges,
  SimpleChanges,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { CxBadge, CxButton, CxDrawer, CxEmptyState } from '@creatix/components';
import {
  CustomizationApprovalStatus,
  CustomizationAttachmentKind,
  OrderCustomizationAttachment,
  OrderFormOptionItem,
  OrderLineCustomization,
  OrdersService,
  ProductCustomizationRule,
} from '../../core/services/orders.service';

interface DraftCustomization {
  localId: string;
  id: string | null;
  techniqueId: string;
  locationId: string;
  widthCm: string;
  heightCm: string;
  printCount: number;
  unitIndex: number | null;
  approvalStatus: CustomizationApprovalStatus;
  notes: string;
  dtfReady: boolean;
  attachments: OrderCustomizationAttachment[];
}

@Component({
  selector: 'app-order-customization-drawer',
  imports: [CxDrawer, CxButton, CxBadge, CxEmptyState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './order-customization-drawer.component.html',
  styleUrl: './order-customization-drawer.component.scss',
})
export class OrderCustomizationDrawerComponent implements OnChanges {
  private readonly ordersService = inject(OrdersService);

  readonly open = input(false);
  readonly readOnly = input(false);
  readonly orderId = input<string | null>(null);
  readonly lineId = input<string | null>(null);
  readonly productId = input<string | null>(null);
  readonly lineTitle = input('');
  readonly lineQuantity = input(1);
  readonly initialCustomizations = input<OrderLineCustomization[]>([]);
  readonly techniques = input<OrderFormOptionItem[]>([]);
  readonly locations = input<OrderFormOptionItem[]>([]);

  readonly closed = output<void>();
  readonly saved = output<OrderLineCustomization[]>();

  readonly items = signal<DraftCustomization[]>([]);
  readonly rules = signal<ProductCustomizationRule[]>([]);
  readonly perUnitMode = signal(false);
  readonly saving = signal(false);
  readonly uploadingId = signal<string | null>(null);
  readonly error = signal('');
  readonly feedback = signal('');

  private seq = 0;

  readonly unitIndices = computed(() => {
    const count = Math.max(1, Math.ceil(Number(this.lineQuantity()) || 1));
    return Array.from({ length: count }, (_, idx) => idx + 1);
  });

  ngOnChanges(changes: SimpleChanges) {
    if (
      (changes['open'] && this.open()) ||
      (this.open() && (changes['lineId'] || changes['initialCustomizations']))
    ) {
      this.hydrate();
      const pid = this.productId();
      if (pid) {
        void this.loadRules(pid);
      } else {
        this.rules.set([]);
      }
    }
  }

  private hydrate() {
    this.error.set('');
    this.feedback.set('');
    const current = this.initialCustomizations();
    const mapped: DraftCustomization[] = current.map((c) => ({
      localId: `c-${++this.seq}`,
      id: c.id,
      techniqueId: c.techniqueId,
      locationId: c.locationId,
      widthCm: c.widthCm ?? '',
      heightCm: c.heightCm ?? '',
      printCount: c.printCount,
      unitIndex: c.unitIndex,
      approvalStatus: c.approvalStatus,
      notes: c.notes ?? '',
      dtfReady: c.dtfReady,
      attachments: c.attachments ?? [],
    }));
    this.perUnitMode.set(mapped.some((m) => m.unitIndex !== null));
    this.items.set(mapped);
  }

  private async loadRules(productId: string) {
    try {
      const list = await this.ordersService.getProductCustomizationRules(productId);
      this.rules.set(list);
    } catch {
      this.rules.set([]);
    }
  }

  togglePerUnit(checked: boolean) {
    this.perUnitMode.set(checked);
    this.items.update((list) =>
      list.map((item) => ({
        ...item,
        unitIndex: checked ? item.unitIndex ?? 1 : null,
      })),
    );
  }

  addItem() {
    const firstRule = this.rules()[0];
    const defaultTech = firstRule?.techniqueId ?? this.techniques()[0]?.id ?? '';
    const defaultLoc = firstRule?.locationId ?? this.locations()[0]?.id ?? '';
    this.items.update((list) => [
      ...list,
      {
        localId: `c-${++this.seq}`,
        id: null,
        techniqueId: defaultTech,
        locationId: defaultLoc,
        widthCm: '',
        heightCm: '',
        printCount: 1,
        unitIndex: this.perUnitMode() ? 1 : null,
        approvalStatus: 'PENDING',
        notes: '',
        dtfReady: false,
        attachments: [],
      },
    ]);
  }

  updateItem(localId: string, patch: Partial<DraftCustomization>) {
    this.items.update((list) =>
      list.map((item) => (item.localId === localId ? { ...item, ...patch } : item)),
    );
  }

  removeItem(localId: string) {
    this.items.update((list) => list.filter((item) => item.localId !== localId));
  }

  ruleHintFor(item: DraftCustomization): string {
    const rule = this.rules().find(
      (r) => r.techniqueId === item.techniqueId && r.locationId === item.locationId,
    );
    if (!rule) return '';
    const parts: string[] = [];
    if (rule.minWidthCm || rule.maxWidthCm) {
      parts.push(`Ancho: ${rule.minWidthCm ?? '—'}–${rule.maxWidthCm ?? '—'} cm`);
    }
    if (rule.minHeightCm || rule.maxHeightCm) {
      parts.push(`Alto: ${rule.minHeightCm ?? '—'}–${rule.maxHeightCm ?? '—'} cm`);
    }
    if (rule.dimensionNotes) parts.push(rule.dimensionNotes);
    return parts.join(' · ');
  }

  async persist(closeAfter = true) {
    const orderId = this.orderId();
    const lineId = this.lineId();
    if (!orderId || !lineId || this.saving() || this.readOnly()) return;

    this.error.set('');
    const list = this.items();
    for (let i = 0; i < list.length; i++) {
      if (!list[i].techniqueId || !list[i].locationId) {
        this.error.set(
          `Personalización #${i + 1}: selecciona técnica y ubicación.`,
        );
        return;
      }
    }

    this.saving.set(true);
    try {
      const updated = await this.ordersService.saveLineCustomizations(
        orderId,
        lineId,
        list.map((c) => ({
          id: c.id,
          techniqueId: c.techniqueId,
          locationId: c.locationId,
          widthCm: c.widthCm.trim() || null,
          heightCm: c.heightCm.trim() || null,
          printCount: Math.max(1, Number(c.printCount) || 1),
          unitIndex: this.perUnitMode() ? c.unitIndex ?? 1 : null,
          approvalStatus: c.approvalStatus,
          notes: c.notes.trim() || null,
        })),
      );
      this.syncFromServer(updated);
      this.saved.emit(updated);
      this.feedback.set('Personalizaciones guardadas.');
      if (closeAfter) {
        this.closed.emit();
      }
    } catch (err) {
      this.error.set(this.messageOf(err));
    } finally {
      this.saving.set(false);
    }
  }

  async onUploadFile(
    item: DraftCustomization,
    kind: CustomizationAttachmentKind,
    event: Event,
  ) {
    const inputEl = event.target as HTMLInputElement;
    const file = inputEl.files?.[0];
    inputEl.value = '';
    if (!file || this.readOnly()) return;

    const orderId = this.orderId();
    const lineId = this.lineId();
    if (!orderId || !lineId) return;

    // Si la personalización aún no tiene ID en BD, guardarla primero para poder subir el archivo sin fricción
    let customizationId = item.id;
    if (!customizationId) {
      await this.persist(false);
      const refreshed = this.items().find(
        (c) =>
          c.techniqueId === item.techniqueId &&
          c.locationId === item.locationId &&
          c.unitIndex === item.unitIndex,
      );
      customizationId = refreshed?.id ?? null;
      if (!customizationId) return;
    }

    this.uploadingId.set(customizationId);
    this.error.set('');
    try {
      const created = await this.ordersService.uploadCustomizationAttachment(
        orderId,
        lineId,
        customizationId,
        kind,
        file,
      );
      const next = this.items().map((c) =>
        c.id === customizationId
          ? { ...c, attachments: [...c.attachments, created] }
          : c,
      );
      this.items.set(next);
      this.emitLatestSnapshot();
      this.feedback.set(`Archivo "${created.originalFileName}" subido.`);
    } catch (err) {
      this.error.set(this.messageOf(err));
    } finally {
      this.uploadingId.set(null);
    }
  }

  async downloadFile(
    item: DraftCustomization,
    att: OrderCustomizationAttachment,
  ) {
    const orderId = this.orderId();
    const lineId = this.lineId();
    if (!orderId || !lineId || !item.id) return;
    try {
      const blob = await this.ordersService.downloadCustomizationAttachment(
        orderId,
        lineId,
        item.id,
        att.id,
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = att.originalFileName;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      this.error.set(this.messageOf(err));
    }
  }

  async deleteFile(
    item: DraftCustomization,
    att: OrderCustomizationAttachment,
  ) {
    const orderId = this.orderId();
    const lineId = this.lineId();
    if (!orderId || !lineId || !item.id || this.readOnly()) return;
    this.error.set('');
    try {
      await this.ordersService.removeCustomizationAttachment(
        orderId,
        lineId,
        item.id,
        att.id,
      );
      this.items.update((list) =>
        list.map((c) =>
          c.id === item.id
            ? { ...c, attachments: c.attachments.filter((a) => a.id !== att.id) }
            : c,
        ),
      );
      this.emitLatestSnapshot();
      this.feedback.set(`Archivo "${att.originalFileName}" eliminado.`);
    } catch (err) {
      this.error.set(this.messageOf(err));
    }
  }

  attachmentsOf(
    item: DraftCustomization,
    kind: CustomizationAttachmentKind,
  ): OrderCustomizationAttachment[] {
    return item.attachments.filter((a) => a.kind === kind);
  }

  approvalTone(status: CustomizationApprovalStatus): 'success' | 'warning' | 'error' {
    if (status === 'APPROVED') return 'success';
    if (status === 'CHANGES_REQUESTED') return 'error';
    return 'warning';
  }

  approvalLabel(status: CustomizationApprovalStatus): string {
    if (status === 'APPROVED') return 'Aprobado';
    if (status === 'CHANGES_REQUESTED') return 'Con cambios';
    return 'Por aprobar';
  }

  formatBytes(size: number): string {
    if (size < 1024) return `${size} B`;
    if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
    return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  }

  private syncFromServer(updated: OrderLineCustomization[]) {
    this.items.set(
      updated.map((c) => ({
        localId: `c-${++this.seq}`,
        id: c.id,
        techniqueId: c.techniqueId,
        locationId: c.locationId,
        widthCm: c.widthCm ?? '',
        heightCm: c.heightCm ?? '',
        printCount: c.printCount,
        unitIndex: c.unitIndex,
        approvalStatus: c.approvalStatus,
        notes: c.notes ?? '',
        dtfReady: c.dtfReady,
        attachments: c.attachments ?? [],
      })),
    );
  }

  private emitLatestSnapshot() {
    const orderId = this.orderId();
    const lineId = this.lineId();
    if (!orderId || !lineId) return;
    void this.ordersService
      .find(orderId)
      .then((detail) => {
        const found = detail.lines.find((l) => l.id === lineId);
        if (found) {
          this.syncFromServer(found.customizations);
          this.saved.emit(found.customizations);
        }
      })
      .catch(() => undefined);
  }

  private messageOf(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      const msg = error.error?.message;
      if (Array.isArray(msg) && msg.length) return String(msg[0]);
      if (typeof msg === 'string' && msg) return msg;
    }
    return 'No se pudo procesar la personalización.';
  }
}
