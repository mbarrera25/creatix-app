# ADR-0021: Dashboard comercial multimoneda y cierre integral del Sprint 5

## Estado

Aprobado e implementado en Sprint 5 · Ola 6 (`CREAT-53`, `CREAT-54`).

## Contexto

El dashboard principal de Creatix (`/dashboard`) mostraba datos visuales de demostración. Para cerrar el Sprint 5 (Gestión comercial) era necesario:

1. Exponer un dashboard comercial real alimentado desde PostgreSQL por empresa activa y respetando permisos comerciales (`ORDERS_VIEW`).
2. Evitar dos errores financieros críticos en contextos multimoneda (p. ej. USD y VES): **nunca sumar monedas heterogéneas** y **nunca confundir ventas (totales de pedidos no cancelados) con cobros recibidos (pagos `POSTED` en la moneda cobrada)**.
3. Incorporar filtros globales por alcance (`Toda la empresa` por defecto / `Mis pedidos`), responsable específico, campaña, sucursal y período, preservando la distinción entre el responsable actual del pedido (`ownerUserId`) y el usuario que registró cada cobro (`recordedByUserId`).
4. Validar de forma integral el flujo comercial completo y su convivencia sin regresiones con Catálogos, Productos e Inventario.

## Decisión

1. **Endpoint `GET /api/tenants/active/orders/dashboard` (`OrdersService.getDashboard`):**
   - Exige JWT, empresa activa y `ORDERS_VIEW`.
   - Acepta `scope` (`all` por defecto | `mine`), `ownerUserId`, `campaignId`, `branchId`, `dateFrom` y `dateTo`.
   - Devuelve bloques estrictamente separados:
     - `kpis`: conteos operativos (`totalOrders`, `activeOrders`, `draftOrders`, `confirmedOrders`, `deliveredOrders`, `cancelledOrders`, `pendingDeliveryOrders`, `pendingPaymentOrders`, `pendingCustomizationApprovals`).
     - `salesByCurrency`: pedidos no cancelados agrupados por `o.currencyCode` (`ordersCount`, `salesTotal`, `appliedPaidTotal`, `pendingBalanceTotal`).
     - `collectionsByCurrency`: pagos vigentes (`POSTED`) agrupados por `p.currencyCode` (`paymentsCount`, `collectedTotal`, `vesEquivalentTotal`), aplicando `dateFrom`/`dateTo` sobre `p.paymentDate`.
     - `productionBreakdown`, `byOwner`, `recentOrders` y `recentPayments` (mostrando `recordedByName` y `orderOwnerName` por separado).
2. **Dashboard real en `/dashboard` (`DashboardComponent`):**
   - Sustituye los datos ficticios por el consumo en vivo del endpoint, mostrando todos los montos en formato venezolano a 2 decimales, paneles separados de Ventas vs Cobros por moneda, carga por responsable con `cx-avatar`, barras de estado de producción, alertas operativas reales y enlaces a `/pedidos/:id`, `/clientes/:id`, `/pedidos/nuevo` y `/campanas`.
   - Muestra estado restringido controlado ante `403` si el rol no tiene `ORDERS_VIEW`.
3. **Suite de validación integral (`commercial-wave-6.e2e-spec.ts`):**
   - Verifica el flujo multiusuario A/B completo, reasignación y rechazos (`403`/`400`), inmutabilidad de creador, separación de ventas/cobros y monedas en dashboard, aislamiento cross-tenant en todos los endpoints y regresión conjunta contra Olas 1–5 comerciales, Catálogos, Productos e Inventario.

## Consecuencias

- Cero datos hardcodeados en `/dashboard`.
- Cero nuevas migraciones requeridas (39 migraciones vigentes en PostgreSQL 17).
- Cobertura E2E completa de todo el Sprint 5 y regresión verificada con módulos previos.
