# ADR-0026 · Costos directos, indirectos y estimados por pedido

- **Fecha:** 2026-12-19
- **Estado:** Aprobado
- **Historias:** `CRX-073` (`CREAT-62`) y `CRX-074` (`CREAT-63`) — Sprint 6 · Ola 4

## Contexto

Los pedidos de Creatix pueden incurrir en costos desde tres fuentes heterogéneas: compras asignadas parcial o totalmente al pedido (Ola 3A), gastos directos asociados al pedido (Ola 3B) y costos operativos adicionales registrados manualmente (mano de obra externa, consumo documentado de stock propio sin valoración automática, o costos indirectos/estimados simples como tinta, cinta térmica o electricidad). Se requiere consolidarlos dentro de la ficha del pedido sin duplicar documentos ni sumar a la vez un estimado y su costo real sustituto, y sin exigir prorrateos industriales ni mediciones exactas de consumibles.

## Decisión

1. **Lectura en vivo de compras asignadas y gastos directos (cero duplicación):**
   - `OrderCostsService` consulta en vivo `purchase_order_allocations` (excluyendo compras `CANCELLED`) y `expenses` (`scope = 'ORDER'`, `status = 'POSTED'`) y los proyecta en el contrato unificado de costos del pedido con sus enlaces navegables (`/compras/:purchaseId` y `/compras/gastos`).
   - Las referencias a `#CMP-XXXX` o `#GST-XXXX` ya vinculados al pedido se bloquean al registrar costos manuales para prevenir doble cómputo.
2. **Tabla dedicada `order_costs` para costos manuales, consumo manual de stock e indirectos/estimados:**
   - Migración `1775000000000-AddOrderCosts` con FK compuesta `(tenantId, orderId)` hacia `orders`, separación explícita de `costClass` (`DIRECT | INDIRECT`), `costType`, `precision` (`REAL | ESTIMATED`), `sourceKind` (`MANUAL | STOCK_MANUAL`) y `status` (`ACTIVE | REPLACED | VOIDED`).
   - El consumo de stock sin valoración automática se documenta mediante `costType = 'STOCK_USAGE'` y `sourceKind = 'STOCK_MANUAL'`.
3. **Sustitución trazable de estimados por reales sin doble cómputo:**
   - Un costo `ESTIMATED` activo puede pasar a `REPLACED` mediante `POST /orders/:orderId/costs` (`replaceEstimatedCostId`) o `POST /orders/:orderId/costs/:costId/replace`, apuntando a una compra asignada (`PURCHASE_ALLOCATION`), un gasto directo (`EXPENSE`) o un costo real manual (`MANUAL_COST`).
   - Todos los agregados autoritativos del backend (`totalsByCurrency`, `orderCurrencyTotals`, `baseCurrencyTotals`) excluyen registros `REPLACED` y `VOIDED`.
4. **Precisión decimal y multimoneda sin mezclar monedas:**
   - Todos los cálculos usan aritmética `BigInt` (escala 2 en dinero, escala 8 en tasas).
   - Cada costo conserva moneda original, tasa histórica a moneda base y equivalencia congelada a la moneda del pedido (`orderCurrencyAmount`) cuando existe tasa válida; cuando no existe, se contabiliza en `unconvertedCount` y `totalsByCurrency` siempre presenta totales separados por moneda.
5. **Reutilización para Ola 5 (Rentabilidad):**
   - `OrderCostsService.loadUnifiedOrderCosts` y `buildSummary` quedan exportados en `PurchasingModule` para alimentar directamente la pestaña **Rentabilidad** (`CREAT-64`) sin duplicar consultas ni fórmulas.

## Consecuencias

- La ficha existente `/pedidos/:id` suma la pestaña **Costos** sin duplicar la ficha ni alterar los flujos comerciales ni el inventario.
- Toda creación, edición, sustitución y anulación de `order_costs` queda auditada en `CRX-010` dentro de la misma transacción.
