import { OrderDetailDto } from './order.dto';
import { OrderPaymentRecordStatus } from './order-operations.entity';

function formatVeMoney(raw: string | null | undefined): string {
  const num = Number(raw ?? '0');
  if (!Number.isFinite(num)) return String(raw ?? '0,00');
  const fixed = num.toFixed(2);
  const [intPart, decPart] = fixed.split('.');
  const withThousands = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${withThousands},${decPart}`;
}

function statusLabel(status: string): string {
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

function paymentMethodLabel(method: string): string {
  switch (method) {
    case 'PAGO_MOVIL':
      return 'Pago Móvil';
    case 'TRANSFER':
      return 'Transferencia';
    case 'CASH':
      return 'Efectivo';
    case 'ZELLE':
      return 'Zelle';
    case 'BINANCE':
      return 'Binance / USDT';
    case 'POS':
      return 'Punto de venta';
    default:
      return 'Otro';
  }
}

/**
 * Construye el resumen comercial copiable para WhatsApp (sin envío automático ni archivos privados).
 */
export function buildWhatsAppSummaryText(
  tenantName: string,
  order: OrderDetailDto,
): string {
  const lines: string[] = [
    `*${tenantName}*`,
    `_Comprobante comercial no fiscal_`,
    '',
    `*Pedido:* ${order.orderNumber} (${statusLabel(order.status)})`,
    `*Fecha:* ${order.orderDate}`,
    `*Cliente:* ${order.clientName}`,
  ];

  if (order.campaignName) {
    lines.push(`*Campaña:* ${order.campaignName}`);
  }
  if (order.deliveryMethodName) {
    const est = order.estimatedDeliveryDate
      ? ` · Est. ${order.estimatedDeliveryDate}`
      : '';
    lines.push(`*Entrega:* ${order.deliveryMethodName}${est}`);
  }
  if (order.deliverySnapshot?.addressLine) {
    const codePart = order.deliverySnapshot.agencyCode
      ? ` (${order.deliverySnapshot.agencyCode})`
      : '';
    const agency = order.deliverySnapshot.courierAgency
      ? `[${order.deliverySnapshot.courierAgency}${order.deliverySnapshot.agencyBranch ? ' - ' + order.deliverySnapshot.agencyBranch : ''}${codePart}] `
      : '';
    const cityPart = order.deliverySnapshot.city
      ? ` · ${order.deliverySnapshot.city}`
      : '';
    lines.push(
      `*Dirección / Agencia:* ${agency}${order.deliverySnapshot.addressLine}${cityPart}`,
    );
  }
  if (
    order.deliverySnapshot?.recipientName ||
    order.deliverySnapshot?.recipientDocument ||
    order.deliverySnapshot?.recipientPhone
  ) {
    const recParts = [
      order.deliverySnapshot.recipientName,
      order.deliverySnapshot.recipientDocument
        ? `C.I./RIF: ${order.deliverySnapshot.recipientDocument}`
        : null,
      order.deliverySnapshot.recipientPhone
        ? `Tel: ${order.deliverySnapshot.recipientPhone}`
        : null,
    ].filter(Boolean);
    if (recParts.length) {
      lines.push(`*Recibe:* ${recParts.join(' · ')}`);
    }
  }

  lines.push('', '*Detalle de productos:*');
  for (const item of order.lines) {
    const custSummary =
      item.customizations.length > 0
        ? ` (${item.customizations
            .map((c) => {
              const dims =
                c.widthCm && c.heightCm ? ` ${c.widthCm}x${c.heightCm}cm` : '';
              return `${c.techniqueNameSnapshot} ${c.locationNameSnapshot}${dims}`;
            })
            .join(', ')})`
        : '';
    lines.push(
      `• ${item.quantity} × ${item.productNameSnapshot} (${item.variantLabelSnapshot})${custSummary} — ${formatVeMoney(item.lineSubtotal)} ${order.currencyCode}`,
    );
  }

  lines.push('');
  lines.push(
    `*Subtotal:* ${formatVeMoney(order.subtotalAmount)} ${order.currencyCode}`,
  );
  if (Number(order.discountAmount) > 0) {
    lines.push(
      `*Descuentos:* -${formatVeMoney(order.discountAmount)} ${order.currencyCode}`,
    );
  }
  lines.push(
    `*Total:* ${formatVeMoney(order.totalAmount)} ${order.currencyCode}`,
  );

  const postedPayments = order.payments.filter(
    (p) => p.status === OrderPaymentRecordStatus.POSTED,
  );
  if (postedPayments.length > 0) {
    lines.push('', '*Abonos registrados:*');
    for (const p of postedPayments) {
      const ref = p.reference ? ` Ref. ${p.reference}` : '';
      lines.push(
        `• ${p.paymentDate} · ${paymentMethodLabel(p.paymentMethod)}${ref}: ${formatVeMoney(p.orderCurrencyAmount)} ${order.currencyCode}`,
      );
    }
  }

  lines.push(
    `*Abonado:* ${formatVeMoney(order.paidAmount)} ${order.currencyCode}`,
  );
  lines.push(
    `*Saldo pendiente:* ${formatVeMoney(order.balanceAmount)} ${order.currencyCode}`,
  );

  return lines.join('\n');
}

/**
 * Codifica texto UTF-8 a una cadena PDF literal WinAnsi/Latin-1 segura (sin dependencias externas).
 */
function pdfTextLiteral(text: string): string {
  const clean = text
    .replace(/[•·]/g, '-')
    .replace(/[×]/g, 'x')
    .replace(/[—–]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'");
  let out = '';
  for (let i = 0; i < clean.length; i++) {
    const code = clean.charCodeAt(i);
    if (code === 0x5c) {
      out += '\\\\';
    } else if (code === 0x28) {
      out += '\\(';
    } else if (code === 0x29) {
      out += '\\)';
    } else if (code >= 0x20 && code <= 0x7e) {
      out += clean[i];
    } else if (code >= 0xa0 && code <= 0xff) {
      out += '\\' + code.toString(8).padStart(3, '0');
    } else {
      out += ' ';
    }
  }
  return out;
}

function wrapLine(text: string, maxChars: number): string[] {
  if (text.length <= maxChars) return [text];
  const words = text.split(/\s+/);
  const result: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ' ' + word;
    } else {
      result.push(current);
      current = word;
    }
  }
  if (current) result.push(current);
  return result.length ? result : [''];
}

/**
 * Genera un documento PDF 1.4 válido de comprobante comercial no fiscal (sin exponer archivos privados).
 */
export function buildNonFiscalReceiptPdf(
  tenantName: string,
  order: OrderDetailDto,
): Buffer {
  type PdfRow = { text: string; bold?: boolean; size?: number; gap?: number };
  const rows: PdfRow[] = [];

  rows.push({ text: tenantName.toUpperCase(), bold: true, size: 15, gap: 18 });
  rows.push({
    text: 'COMPROBANTE COMERCIAL NO FISCAL - DOCUMENTO DE CONTROL INTERNO',
    bold: true,
    size: 9,
    gap: 16,
  });
  rows.push({
    text: `Pedido: ${order.orderNumber}   |   Estado: ${statusLabel(order.status)}   |   Fecha: ${order.orderDate}`,
    bold: true,
    size: 10,
    gap: 14,
  });
  rows.push({
    text: `Cliente: ${order.clientName}${order.clientWhatsapp ? '  |  WhatsApp: ' + order.clientWhatsapp : ''}`,
    size: 10,
    gap: 14,
  });
  if (order.campaignName) {
    rows.push({ text: `Campaña: ${order.campaignName}`, size: 10, gap: 14 });
  }
  if (order.deliveryMethodName) {
    rows.push({
      text: `Modalidad de entrega: ${order.deliveryMethodName}${order.estimatedDeliveryDate ? '  |  Fecha estimada: ' + order.estimatedDeliveryDate : ''}`,
      size: 10,
      gap: 14,
    });
  }
  if (order.deliverySnapshot?.addressLine) {
    const agency = order.deliverySnapshot.courierAgency
      ? `[${order.deliverySnapshot.courierAgency}${order.deliverySnapshot.agencyBranch ? ' - ' + order.deliverySnapshot.agencyBranch : ''}] `
      : '';
    for (const part of wrapLine(
      `Dirección: ${agency}${order.deliverySnapshot.addressLine}`,
      86,
    )) {
      rows.push({ text: part, size: 9, gap: 12 });
    }
  }

  rows.push({ text: '-'.repeat(88), size: 9, gap: 14 });
  rows.push({ text: 'DETALLE DE PRODUCTOS', bold: true, size: 10, gap: 15 });

  for (const item of order.lines) {
    const lineDesc = `${item.quantity} x ${item.productNameSnapshot} (${item.variantLabelSnapshot})`;
    const amounts = `PU: ${formatVeMoney(item.unitPrice)}  Subt: ${formatVeMoney(item.lineSubtotal)} ${order.currencyCode}`;
    for (const part of wrapLine(`${lineDesc}  --  ${amounts}`, 88)) {
      rows.push({ text: part, size: 9, gap: 12 });
    }
    if (item.customizations.length > 0) {
      const custText = item.customizations
        .map((c) => {
          const dims =
            c.widthCm && c.heightCm ? ` ${c.widthCm}x${c.heightCm}cm` : '';
          return `${c.techniqueNameSnapshot} en ${c.locationNameSnapshot}${dims} (${c.printCount} imp.)`;
        })
        .join(' | ');
      for (const part of wrapLine(`   Personalización: ${custText}`, 86)) {
        rows.push({ text: part, size: 8, gap: 11 });
      }
    }
  }

  rows.push({ text: '-'.repeat(88), size: 9, gap: 14 });
  rows.push({ text: 'RESUMEN ECONÓMICO', bold: true, size: 10, gap: 15 });
  rows.push({
    text: `Subtotal bruto: ${formatVeMoney(order.subtotalAmount)} ${order.currencyCode}`,
    size: 10,
    gap: 13,
  });
  if (Number(order.discountAmount) > 0) {
    rows.push({
      text: `Descuentos totales: -${formatVeMoney(order.discountAmount)} ${order.currencyCode}`,
      size: 10,
      gap: 13,
    });
  }
  rows.push({
    text: `TOTAL DEL PEDIDO: ${formatVeMoney(order.totalAmount)} ${order.currencyCode}`,
    bold: true,
    size: 11,
    gap: 15,
  });
  rows.push({
    text: `Total abonado: ${formatVeMoney(order.paidAmount)} ${order.currencyCode}   |   Saldo pendiente: ${formatVeMoney(order.balanceAmount)} ${order.currencyCode}`,
    bold: true,
    size: 10,
    gap: 16,
  });

  const postedPayments = order.payments.filter(
    (p) => p.status === OrderPaymentRecordStatus.POSTED,
  );
  if (postedPayments.length > 0) {
    rows.push({ text: 'PAGOS REGISTRADOS', bold: true, size: 10, gap: 14 });
    for (const p of postedPayments) {
      const ref = p.reference ? ` · Ref: ${p.reference}` : '';
      const ves = p.vesEquivalentAmount
        ? ` (Eq. ${formatVeMoney(p.vesEquivalentAmount)} VES)`
        : '';
      rows.push({
        text: `- ${p.paymentDate} | ${paymentMethodLabel(p.paymentMethod)}${ref}: ${formatVeMoney(p.orderCurrencyAmount)} ${order.currencyCode}${ves}`,
        size: 9,
        gap: 12,
      });
    }
  }

  if (order.deliveries.length > 0) {
    rows.push({ text: '', size: 8, gap: 8 });
    rows.push({ text: 'ENTREGAS REGISTRADAS', bold: true, size: 10, gap: 14 });
    for (const d of order.deliveries) {
      const track = d.trackingNumber ? ` · Guía: ${d.trackingNumber}` : '';
      const dt = d.actualDeliveryDate || d.scheduledDate || '';
      rows.push({
        text: `- Entrega #${d.deliveryNumber} (${d.status}) ${dt}${track}`,
        size: 9,
        gap: 12,
      });
    }
  }

  rows.push({ text: '-'.repeat(88), size: 9, gap: 14 });
  rows.push({
    text: 'Este comprobante es de carácter comercial y NO sustituye una factura fiscal.',
    size: 8,
    gap: 12,
  });

  // Paginar en páginas A4 (595 x 842 pt)
  const pages: string[] = [];
  let commands: string[] = [];
  let y = 795;

  const flushPage = () => {
    if (commands.length > 0) {
      pages.push(commands.join('\n'));
      commands = [];
    }
    y = 795;
  };

  for (const row of rows) {
    const gap = row.gap ?? 13;
    if (y - gap < 50) flushPage();
    if (row.text) {
      const font = row.bold ? 'F2' : 'F1';
      const size = row.size ?? 10;
      commands.push(
        `BT /${font} ${size} Tf 48 ${y} Td (${pdfTextLiteral(row.text)}) Tj ET`,
      );
    }
    y -= gap;
  }
  flushPage();
  if (!pages.length) pages.push('BT /F1 10 Tf 48 795 Td (Comprobante) Tj ET');

  // Construir objetos PDF 1.4
  // 1: Catalog, 2: Pages, 3: Font F1 (Helvetica), 4: Font F2 (Helvetica-Bold),
  // luego pares (Page, ContentStream) empezando en 5
  const objects: string[] = [];
  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  const pageObjNums: number[] = [];
  for (let i = 0; i < pages.length; i++) {
    pageObjNums.push(5 + i * 2);
  }
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`,
  );
  objects.push(
    '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n',
  );
  objects.push(
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n',
  );

  for (let i = 0; i < pages.length; i++) {
    const pageNum = 5 + i * 2;
    const streamNum = pageNum + 1;
    const streamData = pages[i];
    const streamBytes = Buffer.byteLength(streamData, 'latin1');
    objects.push(
      `${pageNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${streamNum} 0 R >>\nendobj\n`,
    );
    objects.push(
      `${streamNum} 0 obj\n<< /Length ${streamBytes} >>\nstream\n${streamData}\nendstream\nendobj\n`,
    );
  }

  const header = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const parts: Buffer[] = [Buffer.from(header, 'latin1')];
  const offsets: number[] = [0];
  let currentOffset = parts[0].length;

  for (const obj of objects) {
    offsets.push(currentOffset);
    const buf = Buffer.from(obj, 'latin1');
    parts.push(buf);
    currentOffset += buf.length;
  }

  const xrefOffset = currentOffset;
  let xref = `xref\n0 ${objects.length + 1}\n`;
  xref += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  xref += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  parts.push(Buffer.from(xref, 'latin1'));

  return Buffer.concat(parts);
}

/**
 * Genera una etiqueta de envío compacta (10 x 7 cm) en PDF 1.4 lista para recortar y pegar al paquete.
 * Sin banners ni texto promocional: solo Courier, #Pedido, Destinatario (Nombre, C.I./RIF, Teléfono),
 * Agencia de destino (código, nombre, ciudad y dirección) y Remitente/Contenido resumido.
 */
export function buildShippingLabelPdf(
  tenantName: string,
  order: OrderDetailDto,
): Buffer {
  const snap = order.deliverySnapshot;
  const courierLabel = (
    snap?.courierAgency ||
    order.deliveryMethodName ||
    'AGENCIA'
  ).toUpperCase();
  const recipientName =
    snap?.recipientName || snap?.contactName || order.clientName || '-';
  const recipientDoc = snap?.recipientDocument || 'No indicada';
  const recipientPhone =
    snap?.recipientPhone ||
    snap?.contactWhatsapp ||
    snap?.contactPhone ||
    snap?.clientWhatsapp ||
    snap?.clientPhone ||
    'No indicado';
  const agencyTitle = [
    snap?.agencyCode || null,
    snap?.agencyBranch || snap?.addressLabel || null,
  ]
    .filter(Boolean)
    .join(' - ');
  const locationLine = [snap?.city, snap?.state].filter(Boolean).join(', ');
  const addressLine =
    snap?.addressLine || 'Dirección / agencia no especificada';
  const latestTracking =
    order.deliveries.find((d) => !!d.trackingNumber)?.trackingNumber ?? null;
  const totalPieces = order.lines.reduce((acc, l) => {
    const n = Number(l.quantity);
    return acc + (Number.isFinite(n) ? n : 0);
  }, 0);

  const wrapLabelLines = (raw: string, maxChars: number): string[] => {
    const words = raw.trim().split(/\s+/).filter(Boolean);
    const out: string[] = [];
    let current = '';
    for (const w of words) {
      if (!current) {
        current = w;
      } else if (current.length + 1 + w.length <= maxChars) {
        current += ` ${w}`;
      } else {
        out.push(current);
        current = w;
      }
    }
    if (current) out.push(current);
    return out;
  };

  // Etiqueta compacta de 10.0 x 7.0 cm (284 x 198 pt) ubicada en la esquina superior izquierda de A4
  // Esto garantiza que cualquier impresora A4 la imprima pequeña al tamaño real sin estirarla.
  // Marco interior: x=36..320 (ancho 284), y=608..806 (alto 198)
  const x = 36;
  const y = 608;
  const w = 284;
  const h = 198;
  const pad = 10;
  const left = x + pad;
  const right = x + w - pad;

  const cmds: string[] = [];

  // Línea punteada de recorte exterior (3 pt de margen) y borde nítido interior
  cmds.push(
    `0.5 w 0.65 0.68 0.74 RG [3 2] 0 d ${x - 4} ${y - 4} ${w + 8} ${h + 8} re S [] 0 d`,
  );
  cmds.push(`1.0 w 0.15 0.18 0.24 RG ${x} ${y} ${w} ${h} re S`);

  // Cabecera compacta: COURIER a la izquierda, #PEDIDO a la derecha (sin banner negro ni publicidad)
  const headLineY = y + h - 22;
  cmds.push('0 0 0 rg');
  cmds.push(
    `BT /F2 12 Tf ${left} ${y + h - 16} Td (${pdfTextLiteral(courierLabel.slice(0, 22))}) Tj ET`,
  );
  cmds.push(
    `BT /F2 9 Tf ${right - 84} ${y + h - 15} Td (${pdfTextLiteral(`PEDIDO #${order.orderNumber}`)}) Tj ET`,
  );
  cmds.push(
    `0.7 w 0.78 0.80 0.85 RG ${x} ${headLineY} m ${x + w} ${headLineY} l S`,
  );

  // Bloque PARA (Destinatario)
  let cy = headLineY - 12;
  cmds.push('0.40 0.44 0.52 rg');
  cmds.push(
    `BT /F2 7 Tf ${left} ${cy} Td (${pdfTextLiteral('PARA (DESTINATARIO)')}) Tj ET`,
  );
  cy -= 13;
  cmds.push('0 0 0 rg');
  cmds.push(
    `BT /F2 10.5 Tf ${left} ${cy} Td (${pdfTextLiteral(recipientName.slice(0, 38))}) Tj ET`,
  );
  cy -= 12;
  cmds.push(
    `BT /F2 8.5 Tf ${left} ${cy} Td (${pdfTextLiteral(`C.I./RIF: ${recipientDoc}   |   Tel: ${recipientPhone}`.slice(0, 52))}) Tj ET`,
  );

  // Separador hacia Agencia Destino
  const agencyDivY = cy - 6;
  cmds.push(
    `0.6 w 0.82 0.84 0.88 RG ${left} ${agencyDivY} m ${right} ${agencyDivY} l S`,
  );

  // Bloque AGENCIA DESTINO
  cy = agencyDivY - 11;
  cmds.push('0.40 0.44 0.52 rg');
  cmds.push(
    `BT /F2 7 Tf ${left} ${cy} Td (${pdfTextLiteral('AGENCIA DESTINO')}) Tj ET`,
  );
  cy -= 12;
  cmds.push('0 0 0 rg');

  const agencyHeadline = [
    agencyTitle,
    locationLine ? `(${locationLine})` : null,
  ]
    .filter(Boolean)
    .join(' ');
  for (const hLine of wrapLabelLines(
    agencyHeadline || 'Agencia destino',
    46,
  ).slice(0, 2)) {
    cmds.push(
      `BT /F2 8.5 Tf ${left} ${cy} Td (${pdfTextLiteral(hLine)}) Tj ET`,
    );
    cy -= 10.5;
  }

  cmds.push('0.18 0.22 0.28 rg');
  for (const aLine of wrapLabelLines(addressLine, 56).slice(0, 3)) {
    if (cy < y + 34) break;
    cmds.push(
      `BT /F1 7.5 Tf ${left} ${cy} Td (${pdfTextLiteral(aLine)}) Tj ET`,
    );
    cy -= 9.5;
  }

  // Pie compacto: DE (remitente) + piezas/guía + resumen de contenido
  const footDivY = y + 26;
  cmds.push(
    `0.6 w 0.82 0.84 0.88 RG ${left} ${footDivY} m ${right} ${footDivY} l S`,
  );

  cmds.push('0 0 0 rg');
  const rightMeta = latestTracking
    ? `Guia: ${latestTracking}`
    : `Piezas: ${totalPieces}`;
  cmds.push(
    `BT /F2 7.5 Tf ${left} ${y + 15} Td (${pdfTextLiteral(`DE: ${tenantName.toUpperCase()}`.slice(0, 32))}) Tj ET`,
  );
  cmds.push(
    `BT /F2 7.5 Tf ${right - 78} ${y + 15} Td (${pdfTextLiteral(rightMeta.slice(0, 18))}) Tj ET`,
  );

  const contentSummary = order.lines
    .map((l) => `${l.quantity}x ${l.productNameSnapshot}`)
    .join(', ');
  if (contentSummary) {
    cmds.push('0.35 0.40 0.48 rg');
    cmds.push(
      `BT /F1 7 Tf ${left} ${y + 5} Td (${pdfTextLiteral(`Contenido: ${contentSummary}`.slice(0, 58))}) Tj ET`,
    );
  }

  const streamData = cmds.join('\n');
  const streamBytes = Buffer.byteLength(streamData, 'latin1');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [5 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n',
    '5 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents 6 0 R >>\nendobj\n',
    `6 0 obj\n<< /Length ${streamBytes} >>\nstream\n${streamData}\nendstream\nendobj\n`,
  ];

  const header = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const parts: Buffer[] = [Buffer.from(header, 'latin1')];
  const offsets: number[] = [0];
  let currentOffset = parts[0].length;

  for (const obj of objects) {
    offsets.push(currentOffset);
    const buf = Buffer.from(obj, 'latin1');
    parts.push(buf);
    currentOffset += buf.length;
  }

  const xrefOffset = currentOffset;
  let xref = `xref\n0 ${objects.length + 1}\n`;
  xref += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  xref += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  parts.push(Buffer.from(xref, 'latin1'));

  return Buffer.concat(parts);
}
