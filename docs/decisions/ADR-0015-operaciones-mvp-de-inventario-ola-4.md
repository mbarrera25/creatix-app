# ADR-0015 · Operaciones MVP de inventario — Ola 4 (Apertura, Ajustes, Consumos, Kardex y Existencias)

- **Estado:** Aprobado
- **Fecha:** 2026-12-16
- **Historias:** [CRX-041 / CREAT-30](../sprints/sprint-04/CRX-041.md) · [CRX-042 / CREAT-31](../sprints/sprint-04/CRX-042.md) · [CRX-044 / CREAT-33](../sprints/sprint-04/CRX-044.md) · [CRX-047 / CREAT-36](../sprints/sprint-04/CRX-047.md) · [CRX-048 / CREAT-37](../sprints/sprint-04/CRX-048.md)

## Contexto

El alcance de Sprint 4 fue simplificado al Inventario MVP, posponiendo al backlog Transferencias (`CREAT-32`), Reservas (`CREAT-34`), Existencias mínimas y alertas (`CREAT-35`) y Conteo físico avanzado (`CREAT-38`). Sobre el motor transaccional congelado en [ADR-0014](ADR-0014-motor-de-movimientos-de-inventario.md), Ola 4 incorpora apertura inicial, ajustes con control de concurrencia, consumos manuales/periódicos, Kardex cronológico y consulta general de existencias.

## Decisión

1. **Fuente única de verdad en `inventory_movements` e `inventory_movement_lines`:**
   - La migración aditiva `1762000000000-AddInventoryOperationsMetadata` incorpora `precision` (`REAL | ESTIMATED`), `adjustmentMode` (`DELTA | COUNTED | PERIODIC_REVIEW`) y `consumptionOrigin` en `inventory_movements`, `physicalBefore` en `inventory_movement_lines`, y el índice parcial `IDX_inventory_movements_tenant_confirmed` para Kardex.
   - Todas las mutaciones de Apertura (`OPENING`), Ajustes (`ADJUSTMENT`) y Consumos (`CONSUMPTION`) ejecutan exclusivamente a través de `InventoryMovementsService` (`postSystemMovement` / `createSystemDraft` / `confirmSystemDraft`), sin edición directa de `inventory_balances`.

2. **Política de Inventario inicial (`CREAT-30`):**
   - Una empresa nueva puede operar con stock en cero sin exigir apertura previa.
   - Se rechazan líneas con cantidad `0`, artículos sin control (`SERVICE` / `NONE`) y duplicados de `(warehouseId, locationId, variantId)` dentro del mismo documento.
   - Bajo bloqueo asesor `pg_advisory_xact_lock`, se bloquea cualquier apertura repetida para identidades que ya tengan movimientos `CONFIRMED`; se permite apertura incremental sobre identidades nuevas y las correcciones posteriores se canalizan por Ajustes.

3. **Control de concurrencia y trazabilidad en Ajustes (`CREAT-31`):**
   - Admite ajustes por diferencia directa (`DELTA`) o por saldo físico contado (`COUNTED` / `PERIODIC_REVIEW`), con motivo obligatorio, observación opcional, `physicalBefore`/`physicalAfter` exactos y reversión compensatoria vinculada.
   - Valida `expectedVersion` contra `inventory_balances.version` bajo bloqueo `FOR UPDATE` + `pg_advisory_xact_lock`, devolviendo `409 Conflict` ante modificaciones concurrentes o violación de saldo físico/reservas existentes.

4. **Consumos simplificados por modalidad (`CREAT-33`):**
   - Respeta `InventoryControl` del producto: `EXACT` registra consumo real (`REAL`), `ESTIMATED` registra consumo aproximado (`ESTIMATED`) sin exigir medición exacta de cinta, tinta, vinil o auxiliares, `PERIODIC` regulariza por saldo físico observado reutilizando `InventoryAdjustmentsService.createInTransaction` (evitando descuento doble tras estimaciones previas) y `NONE` / `SERVICE` se bloquean explícitamente.

5. **Kardex determinista (`CREAT-36`) y Existencias MVP (`CREAT-37`):**
   - Kardex exige variante controlada para garantizar unidad base comparable, ordena determinísticamente por `(confirmedAt ASC, movementId ASC, lineNumber ASC)` y calcula `runningBalance` sobre una CTE con `openingBalance` previo al rango para que la paginación nunca reinicie el saldo acumulado.
   - Existencias MVP muestra existencias físicas actuales por producto, variante, almacén y ubicación (incluyendo variantes controladas con saldo `0` y artículos sin control como `No aplica`), con indicadores por conteo de variantes y sin requerir reservas, tránsito ni transferencias.

6. **Navegación MVP de Inventario:**
   - La navegación principal de Inventario expone únicamente cinco pestañas: **Resumen**, **Existencias**, **Movimientos**, **Ajustes** y **Kardex**, con subpestañas operativas para Existencias (`Existencias` / `Modelo de saldos`), Movimientos (`Movimientos` / `Inventario inicial`) y Ajustes (`Ajustes` / `Consumos`).
