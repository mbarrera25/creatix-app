# ADR-0023 — Registro, detalle de compras, artículos libres y contratos para Ola 3

- **Estado:** Aprobada e implementada (Sprint 6 · Ola 2)
- **Fecha:** 2026-12-17
- **Historias asociadas:** `CREAT-57` (`CRX-068`), `CREAT-58` (`CRX-069`)
- **Contexto relacionado:** [ADR-0022 — Proveedores y contactos](ADR-0022-proveedores-y-contactos.md), [ADR-0016 — Pedidos y borradores](ADR-0016-pedidos-y-borradores.md)

## Contexto

En Sprint 6, Creatix requiere registrar compras reales de insumos, prendas base, artículos libres sin catálogo y servicios tercerizados, separando estrictamente:

1. **Estado de compra (`status`):** `DRAFT` | `CONFIRMED` | `CANCELLED`
2. **Estado de recepción (`receptionStatus`):** `PENDING` | `PARTIAL` | `RECEIVED` | `NOT_APPLICABLE`
3. **Estado de pago (`paymentStatus`):** `UNPAID` | `PARTIAL` | `PAID`

Confirmar una compra no debe generar movimientos de inventario ni egresos/pagos automáticamente. Además, el modelo debe dejar los contratos de destino, asignación a pedidos, recepción física y saldos listos para las Olas 3A y 3B sin migraciones disruptivas.

## Decisión

1. **Esquema relacional multiempresa (`1771000000000-AddPurchasesAndLines.ts`):**
   - `purchase_document_sequences`: numeración correlativa atómica por empresa (`CMP-0001`, `CMP-0002`, ...) mediante `INSERT ... ON CONFLICT DO UPDATE RETURNING`.
   - `purchases`: clave única compuesta `(tenantId, id)` y `(tenantId, purchaseNumber)`; FK compuesta `(tenantId, supplierId)` a `suppliers`; sucursal, fecha, referencia opcional del proveedor, moneda de compra, moneda base y tasa histórica inmutable (`exchangeRateValue numeric(24,8)`, `exchangeRateDate`, `exchangeRateSource`, `exchangeRateId`); estados independientes `status`, `receptionStatus`, `paymentStatus`; importes autoritativos `numeric(18,2)` (`subtotalAmount`, `lineDiscountsTotal`, `purchaseDiscountAmount`, `discountAmount`, `totalAmount`, `baseTotalAmount`, `paidAmount`, `balanceAmount`); snapshots comerciales (`supplierNameSnapshot`, `supplierDocumentSnapshot`, `branchNameSnapshot`) y campos de confirmación y anulación trazable.
   - `purchase_lines`: clave única compuesta `(tenantId, id)` lista para FK de asignaciones y recepciones de Ola 3A; discrimina `itemType` (`CATALOG | FREE`) y `lineKind` (`GOOD | SERVICE`); soporta `destination` (`INVENTORY | ORDER | INTERNAL_CONSUMPTION | UNASSIGNED`); conserva snapshots de producto/variante/SKU/unidad/control de inventario y columnas `quantity`, `receivedQuantity`, `assignedQuantity` (`numeric(18,4)`), `unitPrice`, `lineDiscountAmount`, `lineSubtotal`, `baseLineSubtotal` (`numeric(18,2)`).
   - `purchase_events`: línea de tiempo inmutable de eventos por compra (`PURCHASE_CREATED`, `PURCHASE_UPDATED`, `PURCHASE_CONFIRMED`, `PURCHASE_CANCELLED`) sincronizada con `audit_logs` (`CRX-010`) dentro de la misma transacción.
2. **Cálculo autoritativo exacto y separación operativa:**
   - Se reutiliza `order-decimal.ts` (`BigInt`) para subtotales, descuentos y conversión histórica a moneda base (`VES`), sin punto flotante en backend y con formato venezolano de dos decimales en UI.
   - Al confirmar una compra: exige al menos una línea válida y tasa histórica cuando la moneda difiere de la moneda base; calcula `receptionStatus = PENDING` únicamente si existe al menos una línea `CATALOG` + `GOOD` con control de inventario distinto de `NONE` y destino `INVENTORY` (en caso contrario `NOT_APPLICABLE`); fija `paymentStatus = UNPAID`, `paidAmount = 0.00`, `balanceAmount = totalAmount`; **no** inserta movimientos en `inventory_movements` ni registros de pago.
3. **Integración con Ola 1 (Proveedores):**
   - `SuppliersService` calcula en tiempo real `purchasesCount` (excluyendo anuladas) y `pendingBalancesByCurrency` (compras confirmadas con saldo > 0, sin mezclar monedas).
   - La ficha del proveedor (`/compras/proveedores/:id`) consume `PurchasesService.list({ supplierId })` paginado en su pestaña **Compras** y enlaza a `/compras/nueva?supplierId=...`.

## Consecuencias

- Las Olas 3A (asignación/distribución a pedidos y recepción física a almacén) y 3B (pagos parciales/totales y cuentas por pagar) pueden referenciar `(tenantId, purchaseId)` y `(tenantId, purchaseLineId)` directamente sin alterar contratos ni datos existentes.
- Ningún módulo puede asumir que una compra confirmada ya ingresó a inventario o ya fue pagada.
