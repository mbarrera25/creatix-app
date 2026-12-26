import {
  buildNonFiscalReceiptPdf,
  buildShippingLabelPdf,
  buildWhatsAppSummaryText,
} from './order-receipt-pdf';
import { OrderDetailDto } from './order.dto';
import {
  OrderEventType,
  OrderPaymentStatus,
  OrderProductionStatus,
  OrderStatus,
} from './order.entity';
import {
  OrderPaymentMethod,
  OrderPaymentRecordStatus,
} from './order-operations.entity';
import {
  CustomizationApprovalStatus,
  CustomizationAttachmentKind,
} from './order-customization.entity';

const sampleOrder = {
  id: '00000000-0000-4000-8000-000000000001',
  tenantId: '00000000-0000-4000-8000-000000000002',
  orderNumber: 'PED-0042',
  clientId: '00000000-0000-4000-8000-000000000003',
  clientName: 'Valeria Mendoza',
  clientWhatsapp: '+58 412 555 0192',
  branchId: '00000000-0000-4000-8000-000000000004',
  branchName: 'Principal',
  campaignId: null,
  campaignName: 'Shakira 2027',
  salesChannelId: null,
  salesChannelName: 'WhatsApp',
  deliveryMethodId: null,
  deliveryMethodName: 'Envío MRW',
  currencyId: '00000000-0000-4000-8000-000000000005',
  currencyCode: 'EUR',
  orderDate: '2026-12-16',
  estimatedDeliveryDate: '2026-12-20',
  status: OrderStatus.CONFIRMED,
  paymentStatus: OrderPaymentStatus.PARTIAL,
  productionStatus: OrderProductionStatus.IN_PRODUCTION,
  linesCount: 1,
  totalUnits: '2',
  subtotalAmount: '50.00',
  lineDiscountsTotal: '5.00',
  orderDiscountAmount: '0.00',
  discountAmount: '5.00',
  totalAmount: '45.00',
  paidAmount: '20.00',
  balanceAmount: '25.00',
  baseCurrencyId: null,
  baseCurrencyCode: 'VES',
  exchangeRateId: null,
  exchangeRateValue: '1009.71000000',
  exchangeRateDate: null,
  exchangeRateSource: 'BCV_AUTOMATIC',
  baseTotalAmount: '45436.95',
  owner: {
    id: 'u1',
    fullName: 'Mariana Barrera',
    initials: 'MB',
    email: 'm@test.com',
    isActiveMember: true,
  },
  createdBy: {
    id: 'u1',
    fullName: 'Mariana Barrera',
    initials: 'MB',
    email: 'm@test.com',
    isActiveMember: true,
  },
  updatedBy: {
    id: 'u1',
    fullName: 'Mariana Barrera',
    initials: 'MB',
    email: 'm@test.com',
    isActiveMember: true,
  },
  confirmedAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  deliveryAddressId: null,
  deliveryContactId: null,
  deliveryMethodSnapshot: null,
  deliverySnapshot: {
    clientId: 'c1',
    clientName: 'Valeria Mendoza',
    clientWhatsapp: '+58 412 555 0192',
    addressId: null,
    addressType: 'AGENCY',
    courierAgency: 'MRW',
    agencyBranch: 'Chacao 123',
    addressLabel: 'Agencia Chacao',
    addressLine: 'Av. Francisco de Miranda',
    addressReference: null,
    city: 'Caracas',
    state: 'Miranda',
    postalCode: null,
    contactId: null,
    contactName: null,
    contactPhone: null,
    contactRole: null,
  },
  notes: null,
  cancelledAt: null,
  cancellationReasonId: null,
  cancellationReasonNameSnapshot: null,
  cancellationObservations: null,
  deliveredAt: null,
  lines: [
    {
      id: 'l1',
      lineNumber: 1,
      productId: 'p1',
      variantId: 'v1',
      productCodeSnapshot: 'FRAN-01',
      productNameSnapshot: 'Franela Algodón',
      variantLabelSnapshot: 'Talla M · Negro',
      skuSnapshot: null,
      productTypeSnapshot: 'FINISHED',
      inventoryControlSnapshot: 'EXACT',
      isCustomizable: true,
      requiresCustomization: true,
      quantity: '2',
      unitPrice: '25.00',
      lineDiscountAmount: '5.00',
      lineSubtotal: '45.00',
      deliveredQuantity: '0',
      notes: null,
      availableQuantity: '10',
      stockStatus: 'IN_STOCK',
      customizations: [
        {
          id: 'cust1',
          orderId: 'o1',
          orderLineId: 'l1',
          sequenceNumber: 1,
          techniqueId: 't1',
          techniqueNameSnapshot: 'DTF',
          locationId: 'loc1',
          locationNameSnapshot: 'Pecho izquierdo',
          widthCm: '8.00',
          heightCm: '8.00',
          printCount: 2,
          unitIndex: null,
          approvalStatus: CustomizationApprovalStatus.APPROVED,
          approvedAt: null,
          approvedByUserId: null,
          notes: null,
          productionBatchRef: null,
          dtfReady: true,
          attachments: [
            {
              id: 'secret-att-id',
              kind: CustomizationAttachmentKind.PRINTABLE,
              originalFileName: 'secreto_privado_300dpi.png',
              mimeType: 'image/png',
              sizeBytes: 1024,
              sha256: 'abc',
              uploadedByUserId: 'u1',
              createdAt: new Date(),
            },
          ],
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
    },
  ],
  payments: [
    {
      id: 'pay1',
      orderId: 'o1',
      paymentMethod: OrderPaymentMethod.PAGO_MOVIL,
      currencyId: 'cur1',
      currencyCode: 'EUR',
      amount: '20.00',
      exchangeRateId: null,
      exchangeRateToOrder: '1.00000000',
      orderCurrencyAmount: '20.00',
      vesExchangeRate: null,
      vesEquivalentAmount: null,
      reference: 'PM-7788',
      paymentDate: '2026-12-16',
      notes: null,
      status: OrderPaymentRecordStatus.POSTED,
      recordedByUserId: 'u1',
      recordedByName: 'Mariana',
      reversedAt: null,
      reversedByUserId: null,
      reversedByName: null,
      reversalReason: null,
      createdAt: new Date(),
    },
  ],
  deliveries: [],
  events: [
    {
      id: 'ev1',
      eventType: OrderEventType.ORDER_CREATED,
      actor: {
        id: 'u1',
        fullName: 'Mariana Barrera',
        initials: 'MB',
        email: 'm@test.com',
        isActiveMember: true,
      },
      previousOwner: null,
      newOwner: null,
      summary: 'Creado',
      metadata: null,
      createdAt: new Date(),
    },
  ],
} as OrderDetailDto;

describe('order-receipt-pdf', () => {
  it('genera texto WhatsApp no fiscal con totales, abonos, saldo y sin exponer adjuntos privados', () => {
    const text = buildWhatsAppSummaryText('Cielo Print', sampleOrder);
    expect(text).toContain('Cielo Print');
    expect(text).toContain('Comprobante comercial no fiscal');
    expect(text).toContain('PED-0042');
    expect(text).toContain('45,00 EUR');
    expect(text).toContain('20,00 EUR');
    expect(text).toContain('25,00 EUR');
    expect(text).toContain('MRW - Chacao 123');
    expect(text).not.toContain('secreto_privado_300dpi.png');
    expect(text).not.toContain('secret-att-id');
  });

  it('genera un buffer PDF 1.4 válido sin exponer archivos privados', () => {
    const pdf = buildNonFiscalReceiptPdf('Cielo Print', sampleOrder);
    const content = pdf.toString('latin1');
    expect(content.startsWith('%PDF-1.4')).toBe(true);
    expect(content).toContain('%%EOF');
    expect(content).toContain('COMPROBANTE COMERCIAL NO FISCAL');
    expect(content).toContain('PED-0042');
    expect(content).toContain('45,00 EUR');
    expect(content).not.toContain('secreto_privado_300dpi.png');
    expect(content).not.toContain('secret-att-id');
  });

  it('genera etiqueta de envío PDF 1.4 con remitente, destinatario (cédula/teléfono) y agencia MRW', () => {
    const labeledOrder = {
      ...sampleOrder,
      deliverySnapshot: {
        ...sampleOrder.deliverySnapshot,
        agencyCode: '0101000',
        agencyBranch: 'Los Caobos',
        recipientName: 'Carlos Pérez',
        recipientDocument: 'V-19.555.444',
        recipientPhone: '0414-777-8899',
      },
    } as OrderDetailDto;
    const pdf = buildShippingLabelPdf('Cielo Print', labeledOrder);
    const content = pdf.toString('latin1');
    expect(content.startsWith('%PDF-1.4')).toBe(true);
    expect(content).toContain('%%EOF');
    expect(content).toContain('DE: CIELO PRINT');
    expect(content).toContain('PEDIDO #PED-0042');
    expect(content).toContain('Carlos P');
    expect(content).toContain('V-19.555.444');
    expect(content).toContain('0414-777-8899');
    expect(content).toContain('0101000');
    expect(content).toContain('Los Caobos');
    expect(content).not.toContain('Documento log');
    expect(content).toContain('36 608 284 198 re S');
  });
});
