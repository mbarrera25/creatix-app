# ADR-0020: Listado avanzado de pedidos, ficha integral y comprobante comercial no fiscal

## Estado

Aprobado e implementado en Sprint 5 · Ola 5 (`CREAT-50`, `CREAT-51`, `CREAT-52`).

## Contexto

Con las Olas 1–4 completadas (clientes, campañas, pedidos, personalizaciones con adjuntos privados, precios/descuentos/tasas, pagos multimoneda, estados independientes y entregas con evidencia), los usuarios de una empresa activa necesitan:

1. Consultar y filtrar el listado compartido de pedidos en servidor con criterios comerciales, financieros, operativos y de colaboración (`Todos` / `Mis pedidos` / responsable específico).
2. Centralizar toda la información y trazabilidad de un pedido en una ficha integral dedicada (`/pedidos/:id`), separada del formulario de edición (`/pedidos/:id/editar`), y conectar las métricas reales de pedidos y saldos en las fichas de Clientes y Campañas.
3. Emitir un comprobante comercial **no fiscal** descargable en PDF y un resumen estructurado copiable para WhatsApp sin introducir dependencias pesadas ni filtrar archivos privados internos.

## Decisión

1. **Filtros y ordenamiento en servidor (`GET /api/tenants/active/orders`):**
   - Se amplía `OrderListQueryDto` con `paymentStatus`, `productionStatus`, `salesChannelId`, `dateFrom`, `dateTo` y `sort` (`recent | oldest | total_desc | total_asc | number`), preservando el aislamiento por `tenantId` y los filtros existentes (`search`, `scope`, `ownerUserId`, `status`, `campaignId`, `currencyId`, `clientId`).
   - `OrderStatsDto` incluye `pendingBalance` (pedidos activos no cancelados con `balanceAmount > 0`).
2. **Agregaciones reales en Clientes y Campañas:**
   - `ClientsService` calcula en PostgreSQL por `tenantId` (excluyendo `CANCELLED`) `ordersCount`, `pendingBalancesByCurrency` y `totalPurchasedByCurrency` (en detalle) sin usar valores hardcodeados.
   - `CampaignsService` calcula `ordersCount` real por campaña excluyendo pedidos cancelados.
3. **Ficha integral dedicada (`/pedidos/:id`):**
   - Se registra la ruta `/pedidos/:id` después de `/pedidos/nuevo` y `/pedidos/:id/editar`.
   - Expone cabecera con 3 estados (Comercial, Pago, Producción manual), responsable actual + reasignación autorizada (`ORDERS_REASSIGN`), creador original inmutable, enlace al cliente (`/clientes/:clientId`), 3 KPIs financieros (formato venezolano a 2 decimales) y 6 pestañas: Resumen, Productos y diseños, Pagos y abonos, Entregas, Comprobante e Historial.
4. **Comprobante comercial no fiscal sin dependencias externas (`GET /orders/:id/receipt` y `GET /orders/:id/receipt/pdf`):**
   - Se implementa un generador PDF 1.4 puro en TypeScript (`back/src/modules/commercial/order-receipt-pdf.ts`) con soporte WinAnsi para caracteres en español y un generador de texto estructurado para WhatsApp (`buildWhatsAppSummaryText`).
   - El comprobante declara explícitamente su carácter **NO FISCAL**, resume únicamente datos comerciales autorizados (número, cliente, responsable, líneas, personalizaciones resumidas, descuentos, total, abonos vigentes, saldo y entregas) y **sanitiza por diseño** todos los adjuntos privados de personalización (`attachments: []`) y evidencias de entrega (`hasEvidence: false`, `evidenceFileName: null`).
   - No se realiza envío automático a WhatsApp ni se añade lógica de IVA o facturación fiscal.
   - El PDF se entrega autenticado con `Content-Type: application/pdf`, `Cache-Control: private, no-store` y `X-Content-Type-Options: nosniff`.

## Consecuencias

- Cero nuevas migraciones de base de datos ni librerías pesadas de navegador/headless para PDF.
- Aislamiento multi-tenant verificado por pruebas E2E (`commercial-wave-5.e2e-spec.ts`), garantizando 404 cruzado en `/receipt` y `/receipt/pdf`.
- Las vistas de Clientes y Campañas reflejan métricas reales de pedidos y saldos por moneda.
