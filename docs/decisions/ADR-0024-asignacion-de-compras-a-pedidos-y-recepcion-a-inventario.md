# ADR-0024 — Asignación de compras a pedidos y recepción física a inventario

- **Estado:** Aprobada e implementada (Sprint 6 · Ola 3A)
- **Fecha:** 2026-12-17
- **Historias asociadas:** `CREAT-59` (`CRX-070`), `CREAT-60` (`CRX-071`)
- **Contexto relacionado:** [ADR-0023 — Registro y detalle de compras](ADR-0023-registro-y-detalle-de-compras.md), [ADR-0014 — Motor de movimientos de inventario](ADR-0014-motor-de-movimientos-de-inventario.md)

## Contexto

Con el registro de compras y artículos libres operativo en Ola 2, Creatix requiere:

1. **Asignar líneas o fracciones de una compra a uno o varios pedidos** (`CREAT-59`), distribuyendo cantidades e importes exactos sin exceder lo comprado, mostrando el saldo sin asignar y sin alterar automáticamente el estado comercial ni de producción del pedido.
2. **Registrar recepciones físicas totales o parciales por almacén y variante** (`CREAT-60`), integrándose directamente con el motor transaccional de inventario (`InventoryMovementsService.postSystemMovement`), con idempotencia, reversión auditada protegida contra stock negativo y exclusión estricta de artículos libres, servicios o productos sin control de inventario.

## Decisión

1. **Esquema relacional multiempresa (`1772000000000-AddPurchaseAllocationsAndReceptions.ts`):**
   - Extiende `CHK_inventory_movements_source` en `inventory_movements` para incluir `'PURCHASE_RECEPTION'` (y `InventoryMovementSource.PURCHASE_RECEPTION`).
   - `purchase_order_allocations`: FKs compuestas a `purchases`, `purchase_lines`, `orders` y opcionalmente `order_lines`; almacena `quantity numeric(18,4)`, `allocatedAmount numeric(18,2)` y `baseAllocatedAmount numeric(18,2)` con moneda snapshot e índices por `(tenantId, purchaseId)`, `(tenantId, purchaseLineId)` y `(tenantId, orderId)` (base para la pestaña **Costos** de Ola 4).
   - `purchase_reception_sequences`, `purchase_receptions` y `purchase_reception_lines`: correlativo `REC-XXXX`, vínculo a `warehouseId`/`locationId`, `inventoryMovementId`/`inventoryMovementNumber`, `reversalMovementId`/`reversalMovementNumber`, estado `POSTED | REVERSED` e índice único parcial de idempotencia `("tenantId", "idempotencyKey")`.
2. **Distribución exacta sin redondeo residual (`PurchaseOperationsService.setLineAllocations`):**
   - Bajo bloqueo `FOR UPDATE` sobre `purchases`, valida que cada pedido pertenezca al tenant y no esté `CANCELLED`, impide duplicados y verifica `sum(quantity) <= purchaseLine.quantity` en `BigInt` (escala 4).
   - Calcula `allocatedAmount` y `baseAllocatedAmount` proporcionales al subtotal de la línea; cuando se asigna el 100%, la última fila absorbe cualquier céntimo de redondeo para que la suma exacta iguale el costo comprado sin duplicación. Nunca muta la fila de `orders`.
3. **Recepción idempotente y reversión atómica (`PurchaseOperationsService.createReception` / `reverseReception`):**
   - Reutiliza `InventoryMovementsService.postSystemMovement` (tipo `ENTRY`, origen `PURCHASE_RECEPTION`) y el nuevo método transaccional `InventoryMovementsService.reverseSystemMovementInTransaction` dentro de la misma transacción.
   - Rechaza recepciones de artículos `FREE`, `SERVICE`, `inventoryControl = NONE` o `INTERNAL_CONSUMPTION`.
   - Si la unidad de compra difiere de la unidad base del producto, intenta primero `ProductUnitEquivalence` activa y, si no existe, convierte exactamente dentro de la misma magnitud (`UnitDimension`, p. ej. `0.5 docena → 6 unidades`) antes de registrar el ingreso en base.
   - La reversión de una recepción ejecuta una reversión compensatoria en inventario que valida `physicalQuantity >= 0`: si el stock ya fue consumido, la transacción completa se aborta y protege contra stock negativo.

## Contratos compartidos y riesgos de integración

- **Ola 3B (Pagos y gastos):** `purchases.balanceAmount` y `paymentStatus` permanecen intactos tras asignaciones y recepciones; los pagos operan sobre `purchases` sin acoplarse a `purchase_receptions`.
- **Ola 4 (Costos por pedido):** leerá `purchase_order_allocations` por `(tenantId, orderId)` como fuente autoritativa de costos directos imputados por compras, evitando duplicar importes al combinar con costos manuales o gastos.
- **Riesgo mitigado:** la conversión automática por `UnitDimension` evita bloqueos cuando un emprendimiento compra en docenas/paquetes sin haber creado equivalencia específica por producto, conservando trazabilidad en las notas del movimiento.
