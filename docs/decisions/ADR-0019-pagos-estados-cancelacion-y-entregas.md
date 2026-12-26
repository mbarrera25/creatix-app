# ADR-0019 · Gestión comercial Ola 4: Pagos con tasa histórica, estados/cancelación ADR-0005 y entregas

## Estado

Aprobado e implementado (Sprint 5 · Ola 4).

## Contexto

La Ola 4 del Sprint 5 completa la operación de posventa del pedido: pagos y abonos multimoneda (`CREAT-47` / `CRX-058`), separación de estados comercial/pago/producción e historial + cancelación controlada (`CREAT-48` / `CRX-059`), y entregas parciales/totales con evidencia privada (`CREAT-49` / `CRX-060`), preservando la colaboración multiusuario sin alterar `ownerUserId` ni `createdByUserId`.

## Decisión

1. **Pagos y abonos con tasa histórica inmutable (`1769000000000-AddOrderPaymentsDeliveriesAndCancellation`):**
   - `order_payments` registra método, moneda, monto, tasa histórica hacia la moneda del pedido (`exchangeRateToOrder`), monto acreditado inmutable (`orderCurrencyAmount`), equivalencia histórica en `VES` (`vesExchangeRate`, `vesEquivalentAmount`), referencia normalizada con índice único parcial por pedido+método para evitar duplicados, estado (`POSTED | REVERSED`) y actores (`recordedByUserId`, `reversedByUserId`).
   - Cada pago se guarda bajo bloqueo pesimista `FOR UPDATE` sobre `orders` para impedir sobrepagos concurrentes; recalcula `paidAmount`, `balanceAmount` y el estado derivado `paymentStatus` sin recalcular pagos previos ni cambiar `ownerUserId`.
   - La reversión requiere `ORDERS_PAYMENTS_REVERSE` (OWNER/ADMIN), exige motivo y nunca elimina físicamente el registro.
2. **Estados separados y cancelación controlada (`ADR-0005`):**
   - `status` (comercial), `paymentStatus` (derivado) y `productionStatus` (manual con `ORDERS_PRODUCTION_MANAGE`, sin motor de producción) operan de forma independiente.
   - `POST /:id/cancel` exige `ORDERS_CANCEL`, bloquea cancelación si existen abonos activos (`paidAmount > 0`), valida tenant, estado activo y `type = CANCELLATION` en `cancellation_return_reasons`, exige observaciones no vacías cuando `requiresObservations = true` y registra su uso en `cancellation_return_reason_uses` dentro de la misma transacción.
3. **Entregas parciales/totales y evidencia privada:**
   - `order_deliveries` y `order_delivery_lines` registran entregas con `idempotencyKey` opcional anti-duplicados, snapshot de dirección/agencia del pedido, tracking, responsable logístico opcional (miembro activo) y `recordedByUserId` separado de `ownerUserId`.
   - Evita sobre-entregas por línea (`deliveredQuantity <= quantity`) y promueve automáticamente `orders.status = DELIVERED` al completarse todas las líneas.
   - La evidencia se guarda privada en `bytea` (`select: false`, <= 10 MB, PNG/JPG/WEBP/PDF) y se descarga únicamente con autorización (`ORDERS_VIEW`, `Cache-Control: private, no-store`).

## Consecuencias

- Ola 5 (`CREAT-50`, `CREAT-51`, `CREAT-52`) puede consumir directamente los pagos, saldos, entregas, snapshots y estados para el listado ampliado, ficha integral y comprobante PDF/WhatsApp no fiscal.
