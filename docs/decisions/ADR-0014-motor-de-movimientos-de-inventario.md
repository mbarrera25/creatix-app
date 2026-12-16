# ADR-0014 · Motor transaccional de movimientos de inventario (contrato congelado)

- **Estado:** Aprobado
- **Fecha:** 2026-12-16
- **Historia:** [CRX-040 / CREAT-29](../sprints/sprint-04/CRX-040.md)

## Contexto

Ola 3 introduce el libro de movimientos con cabecera y líneas (`inventory_movements`, `inventory_movement_lines`) y congela el contrato transaccional del motor de inventario antes de habilitar apertura, ajustes, transferencias, consumos, reservas y conteos en Ola 4 y Ola 5.

## Decisión

1. **Cabecera, líneas y numeración por empresa:**
   - `inventory_document_sequences` genera numeración secuencial atómica por empresa y tipo (`MOV-000001`, `REV-000001`, `INI-000001`, `AJU-000001`, `TRS-000001`, `TRE-000001`, `CNT-000001`, `CON-000001`).
   - Cada línea conserva `quantity` original, `unitId`, `unitEquivalenceId`, `factor` histórico (`numeric(30, 12)`), `baseQuantity` calculada con multiplicación exacta sin redondeo (`multiplyDecimalsExact`), `reservedDelta`, `transitDelta` y `physicalAfter` resultante.
   - Los borradores (`DRAFT`) nunca alteran `inventory_balances`.

2. **Inmutabilidad enforced en API y PostgreSQL:**
   - Los triggers `protect_confirmed_inventory_movement` y `protect_confirmed_inventory_movement_line` bloquean cualquier `UPDATE`/`DELETE` sobre movimientos confirmados y cualquier `INSERT`/`UPDATE`/`DELETE` sobre sus líneas (permitiendo únicamente borrado en cascada por eliminación de tenant mediante `pg_trigger_depth() > 1` y FKs diferidas `ON DELETE NO ACTION DEFERRABLE INITIALLY DEFERRED`).

3. **Confirmación atómica, anti-deadlock e idempotente:**
   - Clave de idempotencia (`Idempotency-Key` o `idempotencyKey`) serializada con `pg_advisory_xact_lock` y respaldada por índice único parcial `UQ_inventory_movements_idempotency ("tenantId", "idempotencyKey")`.
   - Bloqueo determinista de saldos: todas las identidades únicas `(warehouseId, locationId, variantId)` de un movimiento se ordenan lexicográficamente antes de ejecutar `INSERT ... ON CONFLICT DO NOTHING` + `SELECT ... FOR UPDATE`, evitando deadlocks y condiciones de carrera entre salidas concurrentes.
   - Validación en aritmética `BigInt` escala 12 (sin `float`): impide saldo físico negativo (`physical >= 0`), impide reservas negativas y protege unidades reservadas ajenas (`reserved <= physical`). Si falla cualquier línea, se revierte toda la transacción.

4. **Reversión compensatoria vinculada:**
   - `POST /api/tenants/active/inventory/movements/:id/reverse` crea y confirma un documento `REVERSAL` con `reversalOfId = original.id`, invierte direcciones y deltas conservando el `factor` histórico, aplica exactamente las mismas validaciones de existencias/reservas y bloquea doble reversión mediante `UQ_inventory_movements_reversal_of`.

5. **Contrato congelado para consumidores (Ola 4 y Ola 5):**
   - `InventoryMovementsService.postSystemMovement(manager, PostSystemMovementInput)`: punto de entrada transaccional único para apertura (`OPENING`), ajustes (`ADJUSTMENT`), transferencias (`TRANSFER_OUT`/`TRANSFER_IN`), consumos (`CONSUMPTION`) y conteos (`COUNT`), con soporte nativo para `reservedDelta`, `transitDelta`, `idempotencyKey` y `allowVirtualWarehouse`.
   - `INVENTORY_MOVEMENT_HOOKS` (`InventoryMovementHook`: `onBeforeConfirm`, `onAfterConfirm`): extensión transaccional para reservas, tránsito y alertas sin modificar el motor.
