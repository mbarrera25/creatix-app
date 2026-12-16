# ADR-0013 · Ubicaciones internas y modelo de existencias por variante

- **Estado:** Aprobado
- **Fecha:** 2026-12-16
- **Historias:** [CRX-038 / CREAT-27](../sprints/sprint-04/CRX-038.md) · [CRX-039 / CREAT-28](../sprints/sprint-04/CRX-039.md)

## Contexto

Para habilitar el motor transaccional de inventario en Ola 3 se requiere estabilizar la identidad de ubicaciones internas por almacén y el modelo de existencias por variante con precisión decimal exacta, concurrencia segura y separación entre existencias físicas, reservadas, disponibles y en tránsito.

## Decisión

1. **Ubicación lógica predeterminada obligatoria (`warehouse_locations`):**
   - Cada almacén cuenta con exactamente una ubicación lógica predeterminada (`code = 'GENERAL'`, `isDefault = true`, `parentId = NULL`, `isActive = true`), garantizada de forma idempotente por `WarehouseLocationsService.ensureDefaultLocation` al crear almacenes y mediante migración (`1759000000000-AddWarehouseLocations`) para almacenes preexistentes.
   - Clave única compuesta `("tenantId", "warehouseId", "id")` para FK multi-tenant en jerarquías (`parentId`) y en `inventory_balances`.
   - Código único por almacén sin distinción de mayúsculas (`UQ_warehouse_locations_warehouse_code`).
   - Se impiden ciclos, padres de otro almacén, desactivación de `GENERAL`, desactivación con sub-ubicaciones activas y desactivación con saldo/reserva/tránsito mediante `WAREHOUSE_LOCATION_DEACTIVATION_CHECKS`.

2. **Identidad de existencias (`inventory_balances`):**
   - Clave única `("tenantId", "warehouseId", "locationId", "variantId")` con `locationId NOT NULL` y FK compuesta a `warehouse_locations("tenantId", "warehouseId", "id")` y `product_variants("tenantId", "id")`. Incluye la variante predeterminada (`combinationKey = ''`) de productos simples.
   - `ownership = 'OWNED'` (separando explícitamente existencias propias de futura custodia de terceros).
   - Precisión decimal exacta `numeric(30, 12)` compatible con Sprint 3 (`ProductUnitEquivalence` / `ProductComponent`), operada en TypeScript mediante `BigInt` con escala 12 (`inventory-decimal.ts`), sin `float`.
   - Restricciones PostgreSQL: `physicalQuantity >= 0`, `reservedQuantity >= 0`, `transitQuantity >= 0`, `reservedQuantity <= physicalQuantity`.
   - `availableQuantity = physicalQuantity - reservedQuantity` únicamente cuando `warehouse.type = 'PHYSICAL' AND NOT warehouse.isTransit`; en almacenes virtuales o de tránsito es siempre `'0'`.
   - Artículos `ProductType.SERVICE` o `InventoryControl.NONE` no generan existencias (rechazados en consulta de identidad y mutación interna).
   - Saldos inexistentes equivalen a `'0'` solo para artículos controlados (`GET /api/tenants/active/inventory/balances/identity`).

3. **Contrato de mutación transaccional (sin CRUD HTTP directo):**
   - `InventoryBalancesController` es estrictamente de solo lectura (`GET`).
   - El motor de movimientos de Ola 3+ mutará saldos exclusivamente a través de `InventoryBalancesService.applyDelta(manager, input)` dentro de la transacción del movimiento, utilizando creación idempotente (`ON CONFLICT DO NOTHING`) seguida de bloqueo pesimista (`SELECT ... FOR UPDATE`) e incremento de `version`.

4. **Integración de bloqueos de desactivación:**
   - `InventoryBalancesWarehouseBlocker` e `InventoryBalancesLocationBlocker` se registran en `WAREHOUSE_DEACTIVATION_CHECKS` y `WAREHOUSE_LOCATION_DEACTIVATION_CHECKS` para bloquear desactivación cuando `physicalQuantity > 0 OR reservedQuantity > 0 OR transitQuantity > 0`.
