# ADR-0027 · Rentabilidad individual por pedido

- **Fecha:** 2026-12-19
- **Estado:** Aprobado
- **Historia:** `CRX-075` (`CREAT-64`) — Sprint 6 · Ola 5

## Contexto

La ficha del pedido necesita presentar una lectura financiera clara de rentabilidad individual reutilizando los importes comerciales (`CREAT-46`), los cobros registrados (`CREAT-47`) y los costos consolidados directos, indirectos y estimados (`CREAT-62` y `CREAT-63`), evitando errores críticos frecuentes en talleres: asumir costo cero cuando faltan costos, mezclar monedas heterogéneas sin conversión explícita, confundir cobros de caja con ingresos/utilidad o dividir por cero cuando la venta es gratuita.

## Decisión

1. **Endpoint autoritativo único reutilizando `OrderCostsService`:**
   - `GET /api/tenants/active/orders/:orderId/costs/profitability?analysisCurrency=ORDER|BASE` (permiso `OPERATIONS_VIEW`).
   - Reutiliza `loadUnifiedOrderCosts` y `buildSummary` sin duplicar consultas ni fórmulas, garantizando exclusión de costos `REPLACED` y `VOIDED` (cero doble cómputo).
2. **Completitud explícita — prohibido asumir costo cero o sumar monedas sin tasa:**
   - `NO_COSTS` (`activeCostsCount === 0`): marca `isProvisional = true`, devuelve `totalCostAmount = null`, `profitAmount = null` y `marginPercent = null` con aviso explícito indicando que no se asume costo cero.
   - `INCOMPLETE_CONVERSION` (`unconvertedCostsCount > 0`): bloquea el cálculo de utilidad/margen (`null`) y expone los totales originales por moneda sin mezclarlos.
   - `PROVISIONAL` (`estimatedCostsCount > 0`): calcula utilidad y margen provisionales señalando los costos estimados pendientes.
   - `CONFIRMED`: todos los costos activos son reales y convertidos con snapshots históricos congelados.
3. **Fórmulas exactas en `BigInt` y venta cero:**
   - `Utilidad = Venta neta - Costos activos`.
   - `Margen % = (Utilidad / Venta neta) * 100` redondeado half-up a 2 decimales en `BigInt`.
   - Si `Venta neta <= 0`: `marginApplicable = false`, `marginPercent = null` y etiqueta `No aplicable (venta en 0,00)`.
4. **Separación visual y contractual entre Ingreso, Cobros y Costos:**
   - Expone de forma separada `netSaleAmount`, `collectedAmount`, `clientBalanceAmount`, `realCostAmount`, `estimatedCostAmount` y `conversionTrace` (tasas históricas congeladas, sin recalcular con tasas actuales).
5. **Integración en la ficha existente `/pedidos/:id`:**
   - Nueva pestaña **Rentabilidad** (`OrderProfitabilityPanelComponent`) junto a **Costos**, sin duplicar la ficha del pedido.

## Consecuencias

- No requiere nuevas migraciones ni tablas.
- La Ola 6 (dashboard y validación integral de Sprint 6) puede consumir directamente `OrderCostsService` sin duplicar lógica financiera.
