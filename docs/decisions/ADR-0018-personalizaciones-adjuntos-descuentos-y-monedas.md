# ADR-0018 · Gestión comercial Ola 3: Personalizaciones, archivos privados, descuentos y monedas

## Estado

Aprobado e implementado (Sprint 5 · Ola 3).

## Contexto

La Ola 3 del Sprint 5 completa la configuración comercial de líneas personalizables (`CREAT-45` / `CRX-056`) y el cálculo autoritativo de importes, descuentos y snapshot multimoneda (`CREAT-46` / `CRX-057`) sobre el modelo de pedidos introducido en Ola 2 ([ADR-0017](ADR-0017-modelo-de-pedidos-y-colaboracion-multiusuario.md)).

## Decisión

1. **Personalizaciones múltiples por línea y preparación para Mesa DTF (`1768000000000-AddOrderCustomizationsAndPricing`):**
   - `order_line_customizations` permite múltiples personalizaciones por línea (`sequenceNumber`) con snapshots de técnica y ubicación, medidas `widthCm` / `heightCm` validadas contra los límites activos configurados en `product_customizations` (cuando existan), `printCount >= 1`, `unitIndex` opcional (`1..N`) cuando los diseños difieren por unidad, estado de aprobación (`PENDING | APPROVED | CHANGES_REQUESTED`) y metadatos preparatorios para Mesa DTF (`productionBatchRef`, `dtfReady`) sin implementar Mesa DTF.
   - `PATCH /api/tenants/active/orders/:id` actualiza líneas existentes in-place cuando se conserva su `id` (UUID), evitando borrar en cascada personalizaciones y archivos adjuntos al editar el pedido.
2. **Archivos privados separados (`order_customization_attachments`):**
   - Separa `ORIGINAL` (arte del cliente) y `PRINTABLE` (versión lista para impresión).
   - Almacena los bytes en privado en PostgreSQL (`bytea`, `select: false`) con lista blanca de MIME (`png`, `jpeg`, `webp`, `svg`, `pdf`, `ai/eps`), límite de 15 MB y huella SHA-256.
   - Toda descarga requiere JWT + empresa activa + permiso `ORDERS_VIEW` (`Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`).
3. **Importes, descuentos y snapshot de tasa de cambio (`CREAT-46`):**
   - Extiende `order-decimal.ts` con `computeOrderPricing` y `convertMoneyByRate` en aritmética `BigInt` exacta (redondeo half-up a 2 decimales).
   - Persiste en `orders` `subtotalAmount` (bruto), `lineDiscountsTotal`, `orderDiscountAmount`, `discountAmount` (total descuentos), `totalAmount`, `balanceAmount` y el snapshot de moneda/tasa (`baseCurrencyId`, `baseCurrencyCode`, `exchangeRateId`, `exchangeRateValue`, `exchangeRateDate`, `exchangeRateSource`, `baseTotalAmount`).
   - Reutiliza `ExchangeRatesService.resolve(...)` de `CatalogsModule` conservando el UUID de revisión aplicada (`exchangeRateId`), permitiendo también anulación manual explícita auditada (`MANUAL_OVERRIDE`).

## Consecuencias

- Ola 4 (`CREAT-47`, `CREAT-48`, `CREAT-49`) dispondrá de `totalAmount`, `balanceAmount`, `baseTotalAmount` y estado de personalizaciones listos para pagos, estados y entregas.
- Futura Mesa DTF podrá consumir directamente `order_line_customizations` (`dtfReady`, `widthCm`, `heightCm`, `printCount`) y sus adjuntos `PRINTABLE` sin migraciones destructivas.
