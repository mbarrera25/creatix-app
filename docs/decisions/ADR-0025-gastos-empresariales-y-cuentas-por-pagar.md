# ADR-0025 · Gastos empresariales y cuentas por pagar a proveedores

- **Estado:** Aceptada
- **Fecha:** 2026-12-17
- **Sprint / Historias:** Sprint 6 · Ola 3B (`CREAT-61` / `CRX-072`, `CREAT-65` / `CRX-076`)

## Contexto

Con las Olas 1, 2 y 3A de Compras y gastos desplegadas (proveedores, registro/detalle de compras, asignación a pedidos y recepción física en Inventario), faltaba habilitar:

1. El registro trazable de **gastos empresariales** (generales del negocio o asociados a un pedido específico) sin confundirlos ni duplicarlos con compras de mercadería/insumos.
2. El control de **pagos a proveedores y cuentas por pagar**, permitiendo compras a crédito, abonos totales o parciales en cualquier moneda habilitada con tasa histórica inmutable, prevención de sobrepagos y referencias duplicadas, reversión auditada y consolidación de saldos **separados por moneda**.

Adicionalmente, durante la revisión manual de la Ola 3A con Cielo Print se detectó un artefacto de redondeo al asignar `1 ud` desde una línea comprada en `0,5 docena` (`1/12 = 0,0833 doc`, al multiplicar por 12 devolvía `0,9996 ud`).

## Decisiones

1. **Modelo de datos multi-tenant (Migración 43 · `1773000000000-AddExpensesAndPurchasePayments`):**
   - `expense_document_sequences`: numeración secuencial `GST-XXXX` por empresa bajo bloqueo `FOR UPDATE`.
   - `expenses`: clave compuesta `(tenantId, id)` y `(tenantId, expenseNumber)`, restricción `CHK_expenses_scope_order` exigiendo `orderId IS NOT NULL` cuando `scope = 'ORDER'` y `orderId IS NULL` cuando `scope = 'GENERAL'`, snapshots de sucursal/proveedor/pedido, moneda y tasa histórica a moneda base (`baseAmount`), método de pago, comprobante, estado `POSTED | CANCELLED` y motivo obligatorio de anulación.
   - `purchase_payments`: pagos asociados a compras confirmadas y proveedores con `paymentMethod`, moneda de pago, `amount`, `purchaseCurrencyCode`, `exchangeRateValue`, `rateDirection` (`MULTIPLY | DIVIDE`), `purchaseCurrencyAmount`, equivalente histórico en moneda base, `reference`/`normalizedReference`, `status` (`POSTED | REVERSED`), índice único parcial por `(tenantId, idempotencyKey)` y metadatos de reversión.
   - `purchase_order_allocations.baseQuantity`: nueva columna `numeric(18, 4)` para conservar la cantidad exacta en unidad base (ej. `1 ud` exacto) sin deriva por decimales periódicos de docenas.

2. **Reglas de negocio y aritmética exacta (`BigInt`):**
   - **No duplicar compras como gastos:** `ExpensesService` bloquea cualquier gasto cuya `receiptReference` coincida con el `purchaseNumber` de una compra activa de la empresa.
   - **Pagos multimoneda a proveedores (`PurchasePaymentsService`):**
     - Solo compras en estado `CONFIRMED` admiten pagos.
     - Si la moneda de pago difiere de la moneda de la compra, `resolvePaymentRate` consulta `tenant_exchange_rates` y sugiere tasa legible (`USD → VES = 52.40`) con `rateDirection = 'DIVIDE'` para pagos en `VES` sobre compras en `USD` (cálculo exacto en `BigInt`: `(amountScaled * 10^8 + rateScaled/2) / rateScaled`).
     - El saldo de la compra siempre se recalcula desde la suma de pagos `POSTED` bajo `pessimistic_write` (nunca mutación incremental ciega), bloqueando sobrepagos (`400`), referencias activas duplicadas (`409`) y replays por `Idempotency-Key` (bloqueo `pg_advisory_xact_lock`).
     - Toda reversión exige `reason` obligatorio, conserva el registro como `REVERSED`, recalcula `paidAmount`, `balanceAmount` y `paymentStatus` (`UNPAID | PARTIAL | PAID`), y registra `purchase_events` + auditoría `CRX-010`.
   - **Separación estricta por moneda:** ni `GET /expenses` (`stats.totalsByCurrency`) ni `GET /payables` (`summary.balancesByCurrency`) suman monedas heterogéneas.

3. **Frontend reutilizable:**
   - Activación de pestañas **Gastos** (`/compras/gastos`) y **Cuentas por pagar** (`/compras/cuentas-por-pagar`) en `PurchasingNavComponent`.
   - `PurchasePaymentDrawerComponent` (drawer 460 px) reutilizado en `/compras/:id`, `/compras/cuentas-por-pagar` y `/compras/proveedores/:id`.
   - Pestañas reales **Pagos** en ficha de compra (`/compras/:id`) y **Pagos** + **Saldos pendientes** en ficha de proveedor (`/compras/proveedores/:id`).

## Consecuencias

- Las Olas 4 y 5 (costos directos/indirectos y rentabilidad por pedido) ya cuentan con `expenses` filtrables por `orderId` y `scope = 'ORDER'`, así como `purchase_order_allocations.baseQuantity` exacto.
- Cualquier cambio en pagos o gastos preserva historial e inmutabilidad cambiaria y queda auditado en `CRX-010`.
