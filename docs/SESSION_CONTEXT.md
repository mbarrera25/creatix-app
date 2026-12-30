# Contexto de la última sesión

## 2026-12-26 · Configuración de CORS multi-origen en backend (`CORS_ORIGIN`)

Se actualizó `app.enableCors()` en `back/src/main.ts` sin alterar el resto del `bootstrap`:

- Lee orígenes permitidos desde `process.env.CORS_ORIGIN` separados por comas (haciendo `.trim()` y filtrando vacíos), con `['http://localhost:4200']` como valor por defecto.
- Habilita `credentials: true` y métodos `['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']`.
- **Verificación:** `nest build` (exit code 0), `eslint src/main.ts` (0 errores en el código agregado; persiste 1 advertencia/error Prettier preexistente en `ValidationPipe`), pruebas unitarias `jest --runInBand` (**11/11 suites, 43/43 pruebas**), reconstrucción de la imagen `creatix-back` y recreación de `creatix-back-1` + reinicio de `creatix-front-1` conservando `creatix-postgres-1`, `http://localhost:3000/api/health` = `ok`, `http://localhost:4200/` = HTTP `200`, y preflight `OPTIONS /api/health` (`Origin: http://localhost:4200`) devolviendo HTTP `204` con `Access-Control-Allow-Origin: http://localhost:4200`, `Access-Control-Allow-Credentials: true` y `Access-Control-Allow-Methods: GET,POST,PUT,PATCH,DELETE,OPTIONS`.

## 2026-12-26 · Centralización de `environment` en frontend

Se creó la configuración de entornos en Angular (`front/src/environments/`) y se reemplazaron todas las URLs hardcodeadas en los servicios y componentes del frontend para consumir `environment.apiUrl`:

- **Configuración (`front/src/environments/` y `front/angular.json`):**
  - `front/src/environments/environment.ts` (`production: true`, `apiUrl: 'http://localhost:3000/api'`) y `front/src/environments/environment.development.ts` (`production: false`, `apiUrl: 'http://localhost:3000/api'`).
  - `fileReplacements` configurado en `front/angular.json` bajo `configurations.development`.
- **Servicios y componentes actualizados (25 archivos):**
  - Todos los servicios en `front/src/app/core/services/` (`AuthService`, `CampaignsService`, `CatalogRecordsApi` —que cubre Productos, Variantes, Componentes, Configuración, Identificadores, Imágenes, Ubicaciones, Técnicas, Modalidades de entrega, Canales de venta y Motivos—, `CatalogTemplatesApi`, `ClientsService`, `CurrenciesService`, `ExchangeRatesApi`, `ExpensesPayablesService`, `InventoryBalancesService`, `InventoryMovementsService`, `InventoryOperationsService`, `OrderCostsService` —alineado de `/api/...` a `${environment.apiUrl}/...`—, `OrdersService`, `ProductAttributesService`, `ProductCategoriesService`, `ProductColorsService`, `PurchasesService`, `SuppliersService`, `TenantUsersService`, `TenantService`, `UnitsOfMeasureService`, `WarehouseLocationsService`, `WarehousesService`).
  - Componentes con llamadas HTTP directas: `AuditComponent` (`front/src/app/features/audit/audit.component.ts`) y `BranchesComponent` (`front/src/app/features/branches/branches.component.ts`).
- **Verificación:** `npx tsc -p tsconfig.app.json --noEmit` en `front/` (exit code 0), build de producción en imagen Docker `creatix-front` (`ng build`, exit code 0 con las advertencias de budget de estilos existentes), `creatix-front-1` recreado en red `creatix_default` y `creatix-back-1` reiniciado conservando `creatix-postgres-1` (usando comandos `docker` directos porque `docker compose` reportó un carácter `/` inesperado en la línea 8 de `.env`), `http://localhost:3000/api/health` devolviendo `ok` y `http://localhost:4200/` devolviendo HTTP 200.

## 2026-12-26 · Sprint 6 · Ola 6 (CREAT-66 / CRX-077) — Dashboard e integración

Se implementó la **Ola 6** del Sprint 6 (cierre de Compras, gastos y costos) directamente en `main` (sin cambiar el estado en Jira de `CREAT-66` conforme a la regla de no transicionar sin autorización). [CRX-077](sprints/sprint-06/CRX-077.md).

- **Backend (`PurchasingDashboardService`, `PurchasesController`, `PurchasesService`):**
  - `GET /api/tenants/active/purchases/dashboard`: agrega en `BigInt` compras confirmadas, gastos vigentes, pagos realizados y cuentas por pagar abiertas **separados por moneda**, soporta filtros `branchId`, `currencyId`, `analysisCurrencyId` y `dateFrom`/`dateTo`, calcula serie semanal (`weeklySeries`) usando snapshots históricos congelados (flag `hasIncompleteConversions` si falta tasa histórica), y devuelve `upcomingPayables` y `recentPurchases`.
  - `GET /api/tenants/active/purchases/form-options`: incluye `orders` (pedidos activos no cancelados) para alimentar el filtro por pedido asociado en `/compras/listado`.
- **Frontend (`/compras/resumen` y `/compras/listado`):**
  - `PurchasingDashboardComponent` en `/compras/resumen` (ruta predeterminada de `/compras`) y pestaña **Resumen** habilitada en `PurchasingNavComponent`: selectores de período, sucursal y moneda de análisis (colapsables en móvil 390 px), accesos rápidos (incluyendo alta rápida de proveedor en drawer), 4 KPIs y desglose por moneda, gráfica semanal Compras vs. gastos, próximos pagos pendientes y compras recientes.
  - `PurchasesComponent` (`/compras/listado`): sección **Más filtros** con filtros de servidor por Moneda, Estado de recepción, Pedido asociado (`orderId`) y Fecha desde / hasta.
- **Verificación:** `nest build`, ESLint (0 errores), `ng build` (en Docker), **11/11 suites unitarias (43/43 pruebas)**, `purchasing-wave-6.e2e-spec.ts` (**2/2 pruebas**) y batería de regresión E2E de Compras + Comercial + Inventario (**18/18 suites, 38/38 pruebas** en PostgreSQL 17).

## 2026-12-26 · Ajuste transversal de tablas en frontend (`CxTable` y estilos globales)

Se estandarizó el comportamiento visual de todas las tablas de la aplicación para que ocupen el `100%` del ancho disponible y mantengan una altura vertical fija con desplazamiento interno y encabezados fijos:

- **`libs/components/src/lib/table/cx-table.ts` (`CxTable`):** `:host` en `display: block; width: 100%; min-width: 0` y contenedor `.scroll` con `height: var(--cx-table-height, 420px); overflow: auto; border-bottom: 1px solid #eef0f5`.
- **`front/src/styles.scss`:** reglas globales para `cx-table table` (`width: 100%`, `border-collapse: collapse`) y encabezados fijos (`position: sticky; top: 0; z-index: 2`) junto con estilos base de celdas y hover.
- **`expenses.component.scss` y `payables.component.scss`:** estilos completos de tabla (ancho completo, encabezados, bordes de filas y hover) que faltaban en `/compras/gastos` y `/compras/cuentas-por-pagar`.
- **`order-costs-panel.component.scss` y `roles-permissions.component.ts`:** alineación de `.desktop-table-wrap` y `.table-wrap` con la altura fija `var(--cx-table-height, 420px)` y encabezados `sticky`.
- **Verificación:** imagen `front` reconstruida y recreada en Docker Compose (`ng build` producción exit code 0), `back` reiniciado conservando `postgres`, HTTP 200 en `/compras/gastos` y `/api/health`.

## 2026-12-19 · Sprint 6 · Ola 5 (CREAT-64)

Se implementó la **Ola 5** del Sprint 6 (Rentabilidad individual por pedido) directamente en `main`, actualizando `CREAT-64` en Jira a `en revision`. [ADR-0027](decisions/ADR-0027-rentabilidad-individual-por-pedido.md).

- **Backend (`OrderCostsService.getProfitability`, `GET /api/tenants/active/orders/:orderId/costs/profitability`):**
  - Reutiliza `loadUnifiedOrderCosts` y `buildSummary` sin nuevas migraciones ni duplicación de cálculos.
  - Soporta `analysisCurrency=ORDER|BASE` con snapshots históricos congelados, aritmética `BigInt`, separación explícita de venta neta vs cobros del cliente vs saldo, estados `NO_COSTS` (no asume costo cero), `INCOMPLETE_CONVERSION` (no suma monedas heterogéneas), `PROVISIONAL` y `CONFIRMED`, margen `No aplicable` en venta cero, desglose por tipo/origen y trazabilidad de tasas (`conversionTrace`).
- **Frontend (`OrderProfitabilityPanelComponent` integrado en `/pedidos/:id`):**
  - Pestaña **Rentabilidad** junto a **Costos** en la ficha existente del pedido, con selector de moneda de análisis, banners contextuales, 4 KPIs uniformes, barra de composición visual, desglose por tipo de costo, desglose financiero separado y trazabilidad de tasas históricas.
- **Verificación:** `nest build`, ESLint 0 errores, `ng build`, suites E2E `purchasing-wave-4` y `purchasing-wave-5` (**2/2 suites, 4/4 pruebas** en PostgreSQL 17), Docker Compose reconstruido (`back` y `front` conservando `postgres`), `/api/health` = `ok` y HTTP 200 en `/pedidos`.

## 2026-12-19 · Sprint 6 · Ola 4 (CREAT-62, CREAT-63)

Se implementó la **Ola 4** del Sprint 6 (Costos directos por pedido + Costos indirectos y estimados) directamente en `main`, actualizando `CREAT-62` y `CREAT-63` en Jira a `en revision`. [ADR-0026](decisions/ADR-0026-costos-directos-indirectos-y-estimados-por-pedido.md).

- **Base de datos:** migración `1775000000000-AddOrderCosts` (verificada en `run` → `revert` → `run`, **45 migraciones** vigentes en PostgreSQL 17) creando la tabla `order_costs` con FK compuestas `(tenantId, orderId)`, soporte de moneda original, tasa histórica a moneda base y equivalencia congelada a la moneda del pedido, `costClass` (`DIRECT | INDIRECT`), `precision` (`REAL | ESTIMATED`), `sourceKind` (`MANUAL | STOCK_MANUAL`) y trazabilidad de sustitución (`REPLACED`) y anulación (`VOIDED`).
- **Backend (`OrderCostsService`, `OrderCostsController` en `PurchasingModule`):**
  - `GET /api/tenants/active/orders/:orderId/costs`: consolida en vivo compras asignadas (`purchase_order_allocations`, enlace `/compras/:purchaseId`), gastos directos (`expenses` `scope=ORDER`, enlace `/compras/gastos`), costos manuales y consumo documentado de stock (`STOCK_MANUAL`), con filtros, paginación `5/10/20/50` y resumen autoritativo en `BigInt` (`totalsByCurrency` sin mezclar monedas + `orderCurrencyTotals` + `baseCurrencyTotals`), listo para alimentar Ola 5 (Rentabilidad).
  - `GET /resolve-rate`, `POST /`, `PATCH /:costId`, `POST /:costId/replace` y `POST /:costId/void`: bloqueo anti-duplicado contra `#CMP-XXXX`/`#GST-XXXX` ya vinculados, sustitución atómica de estimados por compra asignada, gasto directo o costo real manual sin doble cómputo, permisos `OPERATIONS_VIEW`/`OPERATIONS_MANAGE` y auditoría `CRX-010`.
- **Frontend (`OrderCostsPanelComponent` integrado en `/pedidos/:id`):**
  - Pestaña **Costos** dentro de la ficha existente del pedido (sin duplicarla), con 4 KPIs de altura uniforme, banner ámbar de costos provisionales, píldoras de totales por moneda, filtros, tabla desktop, tarjetas móviles (390 px), paginación `5/10/20/50`, drawer 460 px de alta/edición (con opción de sustituir estimado al vuelo), drawer de sustitución de estimado por real y drawer de anulación con motivo obligatorio.
- **Verificación:** migración 45 (`run` → `revert` → `run`), `nest build`, ESLint 0 errores, `ng build`, suites E2E `purchasing-wave-1`, `purchasing-wave-2`, `purchasing-wave-3a`, `purchasing-wave-3b` y `purchasing-wave-4` (**5/5 suites, 8/8 pruebas** en PostgreSQL 17), Docker Compose reconstruido (`back` y `front` conservando `postgres`), `/api/health` = `ok` y HTTP 200 en `/pedidos`.

## 2026-12-17 · Catálogo de agencias MRW/Zoom Venezuela y etiqueta de envío PDF (Pedidos)

Antes de iniciar la Ola 4 del Sprint 6, se implementó la mejora solicitada para envíos por agencia en Venezuela directamente en `main`:

- **Base de datos (Migración 44 · `1774000000000-AddCourierAgenciesCatalog`):** verificada en `run` → `revert` → `run` (**44 migraciones** vigentes en PostgreSQL 17). Crea la tabla `courier_agencies` (catálogo global + extensible por empresa) precargada con **258 agencias oficiales de MRW Venezuela** (24 estados y 100 ciudades) y **12 oficinas principales de ZOOM**.
- **Backend (`OrdersService`, `OrdersController`, `order-receipt-pdf.ts`):**
  - `GET /api/tenants/active/orders/courier-agencies`: lista filtrable por courier, estado, ciudad y texto.
  - `POST/PATCH /api/tenants/active/orders`: acepta `courierAgencyId` (o campos manuales de agencia nueva) y datos del destinatario (`recipientName`, `recipientDocument`, `recipientPhone`) sin exigir registrar dirección dentro de la ficha del cliente; los congela en `deliverySnapshot` y los muestra en el resumen de WhatsApp y comprobante.
  - `GET /api/tenants/active/orders/:id/shipping-label/pdf`: genera la **etiqueta de envío compacta (10 × 7 cm)** en PDF 1.4 sin banners ni texto promocional, lista para recortar y pegar al paquete (courier, #pedido, destinatario con nombre y apellido, cédula/RIF, teléfono, agencia destino con código y dirección, remitente y contenido resumido).
- **Frontend (`OrderEditorComponent`, `OrderDetailComponent`, `OrderOperationsPanelComponent`):**
  - Al elegir una modalidad de agencia (como `MRW` o `Zoom`) en Datos generales del pedido, reemplaza el selector de dirección del cliente por **dos selectores unificados con autocompletador** (**Ciudad** y **Agencia destino**, con búsqueda insensible a acentos por nombre, código o dirección + modo manual) + bloque de **Destinatario** precargado desde el cliente.
  - Botón **Etiqueta envío (PDF)** / **Imprimir etiqueta de envío (PDF)** disponible en `/pedidos/:id`, en la pestaña **Entregas** y en el editor (donde guarda automáticamente los cambios antes de generar el PDF para que siempre incluya la cédula y agencia más recientes).

## 2026-12-17 · Sprint 6 · Ola 3B (CREAT-61, CREAT-65) y ajuste de precisión de unidades en Ola 3A

Se implementó la **Ola 3B** del Sprint 6 (Registro de gastos empresariales + Pagos y cuentas por pagar a proveedores) directamente en `main`, actualizando `CREAT-61` y `CREAT-65` en Jira a `en revision`. [ADR-0025](decisions/ADR-0025-gastos-empresariales-y-cuentas-por-pagar.md).

- **Ajuste de revisión Ola 3A (precisión de unidades en asignación a pedidos):** se añadió la columna `purchase_order_allocations.baseQuantity` (`numeric(18,4)`) para guardar la cantidad exacta asignada en unidad base (evitando deriva decimal al convertir `1 ud` ↔ `0,0833 doc` → `0,9996 ud`, ahora muestra exactamente `1 ud` asignada y `5 ud` sin asignar).
- **Base de datos:** migración `1773000000000-AddExpensesAndPurchasePayments` (verificada en `run` → `revert` → `run`, **43 migraciones** vigentes en PostgreSQL 17) creando `expense_document_sequences`, `expenses` (con `CHK_expenses_scope_order`) y `purchase_payments` (con índice único parcial de idempotencia) y extendiendo `purchase_order_allocations`.
- **Backend (`ExpensesService`, `ExpensesController`, `PurchasePaymentsService`, `PayablesController`):**
  - Gastos (`/api/tenants/active/expenses`): CRUD paginado `5/10/20/50`, alcance `GENERAL | ORDER`, tasa histórica a moneda base (`VES`), bloqueo de duplicación de compras (`#CMP`), anulación auditada con motivo obligatorio y `totalsByCurrency` sin mezclar monedas.
  - Pagos y cuentas por pagar (`/api/tenants/active/purchases/:id/payments`, `/reverse`, `/api/tenants/active/payables`, `/resolve-rate`, `/suppliers/:supplierId/payments`): pagos totales/parciales multimoneda en `BigInt` (`MULTIPLY | DIVIDE`), idempotencia con `pg_advisory_xact_lock`, protección contra sobrepago (`400`) y referencias duplicadas (`409`), reversión auditada recalculando `paidAmount`/`balanceAmount`/`paymentStatus`, y `balancesByCurrency` separados por moneda.
- **Frontend:** pestañas **Gastos** (`/compras/gastos`) y **Cuentas por pagar** (`/compras/cuentas-por-pagar`) activadas en `PurchasingNavComponent`, vistas `ExpensesComponent` y `PayablesComponent` (desktop + tarjetas 390 px + paginación `5/10/20/50`), drawer reutilizable `PurchasePaymentDrawerComponent` (460 px), pestaña real **Pagos** y reversión auditada en `/compras/:id`, y pestañas reales **Pagos** y **Saldos pendientes** en `/compras/proveedores/:id`.
- **Verificación:** migración (`run`/`revert`/reaplicación), `nest build`, ESLint 0 errores, `ng build`, E2E `purchasing-wave-1`, `purchasing-wave-2`, `purchasing-wave-3a` y `purchasing-wave-3b` (**4/4 suites, 6/6 pruebas** en PostgreSQL 17), Docker Compose (`back` y `front` reconstruidos conservando `postgres`), `/api/health` = `ok` y HTTP 200 en `/compras/gastos`, `/compras/cuentas-por-pagar`, `/compras/listado` y `/compras/proveedores`.

## 2026-12-17 · Sprint 6 · Ola 3A (CREAT-59, CREAT-60) y ajustes de revisión Ola 2

Se implementó la **Ola 3A** del Sprint 6 (Compras asociadas a pedidos y recepción física a inventario) directamente en `main`, actualizando `CREAT-59` y `CREAT-60` en Jira a `en revision`. [ADR-0024](decisions/ADR-0024-asignacion-de-compras-a-pedidos-y-recepcion-a-inventario.md).

- **Ajustes de revisión Ola 2:** se agregó espaciado interno (`20px 22px`) a todas las tarjetas de `/compras/nueva` y `/compras/:id`, y se convirtió el buscador de catálogo en una lista desplegable interactiva con coincidencia insensible a acentos y plurales en español (ej. `corbatas` → `CORBATA`).
- **Base de datos:** migración `1772000000000-AddPurchaseAllocationsAndReceptions` (verificada en `run` → `revert` → `run`, **42 migraciones** vigentes en PostgreSQL 17) creando `purchase_order_allocations`, `purchase_reception_sequences`, `purchase_receptions` (con índice único parcial de idempotencia) y `purchase_reception_lines`, y habilitando `PURCHASE_RECEPTION` en `CHK_inventory_movements_source`.
- **Backend (`PurchaseOperationsService` + `InventoryMovementsService`):**
  - Endpoints `GET /order-options`, `GET /reception-options`, `PUT /:id/lines/:lineId/allocations`, `POST /:id/receptions` (idempotente) y `POST /:id/receptions/:receptionId/reverse`, más filtro `orderId` y `associatedOrderNumbers` en `GET /purchases`.
  - Distribución exacta en `BigInt` entre múltiples pedidos sin exceder cantidades ni duplicar costos y sin mutar el estado del pedido.
  - Recepción física total/parcial conectada al motor `CREAT-29` (`postSystemMovement` `ENTRY` + `reverseSystemMovementInTransaction`), conversión automática compatible por magnitud de unidad (ej. docena → unidad), exclusión de artículos libres/servicios/sin control y protección contra stock negativo al revertir.
- **Frontend:** drawers `PurchaseAllocationDrawerComponent` y `PurchaseReceptionDrawerComponent` (460 px) integrados en `/compras/:id`, pestañas reales **Recepción** y **Pedidos asociados** con enlaces navegables a `/pedidos/:orderId`, reversión auditada de recepciones y visualización de pedidos asociados en la columna Destino de `/compras/listado`.
- **Verificación:** migración (`run`/`revert`/reaplicación), `nest build`, ESLint 0 errores, `ng build`, E2E `purchasing-wave-1` + `purchasing-wave-2` + `purchasing-wave-3a` (**3/3 suites, 4/4 pruebas** en PostgreSQL 17), Docker Compose (`back` y `front` reconstruidos conservando `postgres`), `/api/health` = `ok` y HTTP 200 en rutas de Compras.

## 2026-12-17 · Sprint 6 · Ola 2 (CREAT-57, CREAT-58)

Se implementó la **Ola 2** del Sprint 6 (Registro y detalle de compras, artículos libres y contratos para Ola 3) directamente en `main`, actualizando `CREAT-57` y `CREAT-58` en Jira a `en revision`. [ADR-0023](decisions/ADR-0023-registro-y-detalle-de-compras.md).

- **Base de datos:** migración `1771000000000-AddPurchasesAndLines` (verificada en `run` → `revert` → `run`, **41 migraciones** vigentes en PostgreSQL 17) creando `purchase_document_sequences`, `purchases`, `purchase_lines` y `purchase_events` con claves compuestas `(tenantId, id)` y separación explícita de estados (`status`, `receptionStatus`, `paymentStatus`) más contratos `receivedQuantity`, `assignedQuantity`, `paidAmount`, `balanceAmount` y `baseLineSubtotal` listos para las Olas 3A y 3B.
- **Backend (`PurchasingModule`):** endpoints `/api/tenants/active/purchases` (`GET /form-options`, `GET /catalog-variants`, `GET /resolve-rate`, `GET /` paginado `5/10/20/50` con filtros/orden/stats, `GET /:id`, `POST /`, `PATCH /:id`, `POST /:id/confirm`, `POST /:id/cancel`). Soporta productos/variantes de catálogo (incluyendo materias primas e insumos `sellable = false`) y artículos/servicios libres (`CATALOG | FREE`, `GOOD | SERVICE`, destinos `INVENTORY | ORDER | INTERNAL_CONSUMPTION | UNASSIGNED`), aritmética exacta `BigInt` (`order-decimal.ts`) con tasa histórica en `VES`, confirmación sin generar movimientos de inventario ni pagos, anulación trazable con motivo obligatorio y auditoría `CRX-010`. `SuppliersService` ahora calcula en tiempo real `purchasesCount` y `pendingBalancesByCurrency`.
- **Frontend:** pestaña **Compras** activada en `PurchasingNavComponent` (`/compras` → `/compras/listado`), listado `/compras/listado` (`PurchasesComponent`, tabla desktop + tarjetas 390px + paginación `5/10/20/50`), editor en página completa `/compras/nueva` y `/compras/:id/editar` (`PurchaseEditorComponent` con alta rápida de proveedor reutilizando `SupplierFormDrawerComponent`), ficha integral `/compras/:id` (`PurchaseDetailComponent` con 3 estados independientes, 4 KPIs y 5 pestañas) y pestaña **Compras** real y paginada en la ficha del proveedor (`/compras/proveedores/:id`).
- **Verificación:** migración (`run`/`revert`/reaplicación), ESLint 0 errores, `nest build`, `ng build`, 42/42 pruebas unitarias (11 suites), E2E `purchasing-wave-1.e2e-spec.ts` + `purchasing-wave-2.e2e-spec.ts` (**2/2 suites, 3/3 pruebas** en PostgreSQL 17), Docker Compose (`back` y `front` reconstruidos conservando `postgres`), `/api/health` = `ok` y HTTP 200 en `/compras`, `/compras/listado`, `/compras/nueva` y `/compras/proveedores`.

## 2026-12-17 · Sprint 6 · Ola 1 (CREAT-55, CREAT-56)

Se implementó la **Ola 1** del Sprint 6 (Proveedores y contactos) directamente en `main`, incorporando el acceso **Compras** al menú inferior y actualizando `CREAT-55` y `CREAT-56` en Jira a `en revision`. [ADR-0022](decisions/ADR-0022-proveedores-y-contactos.md).

- **Base de datos:** migración `1770000000000-AddSuppliersAndContacts` (verificada en `run` / `revert` / reaplicación, 40 migraciones vigentes en PostgreSQL 17) creando `suppliers` (clave compuesta `(tenantId, id)`, persona `NATURAL | LEGAL`, documento opcional) y `supplier_contacts` (FK compuesta a `suppliers` e índice único parcial para principal activo opcional).
- **Backend (`PurchasingModule`):** endpoints `/api/tenants/active/suppliers` (CRUD paginado `5/10/20/50`, búsqueda sin acentos, filtros estado/tipo, orden, advertencia no bloqueante `POST /check-duplicates`, activar/desactivar preservando historial) y `/api/tenants/active/suppliers/:supplierId/contacts` (CRUD de múltiples contactos con principal opcional bajo bloqueo `FOR UPDATE`). Permisos `OPERATIONS_VIEW`/`OPERATIONS_MANAGE`, aislamiento multiempresa y auditoría transaccional `CRX-010`.
- **Frontend:** acceso **Compras** en el menú inferior (`/compras` → `/compras/proveedores`), barra compartida `PurchasingNavComponent` (`Resumen | Compras | Proveedores | Gastos | Cuentas por pagar`), listado `/compras/proveedores` (`SuppliersComponent`) con tabla desktop, tarjetas móvil 390 px, paginación `5/10/20/50` y `SupplierFormDrawerComponent` (drawer 460 px reutilizable para alta rápida en Ola 2), y ficha `/compras/proveedores/:id` (`SupplierDetailComponent`) con gestión completa de contactos sin datos ficticios de compras/pagos.
- **Verificación:** migración (`run`/`revert`/reaplicación), ESLint 0 errores, `nest build`, `ng build`, 42/42 unitarias (11 suites), E2E `purchasing-wave-1.e2e-spec.ts` (2/2 en PostgreSQL 17), Docker Compose (`back` y `front` reconstruidos conservando `postgres`), `/api/health` = `ok` y HTTP 200 en `/compras` y `/compras/proveedores`.

## 2026-12-16 · Sprint 5 · Ola 6 (CREAT-53, CREAT-54) — Cierre de Sprint 5

Se implementó la **Ola 6** (cierre del Sprint 5) directamente en `main`, actualizando `CREAT-53` y `CREAT-54` en Jira a `en revision`. Con esto, **todas las Olas 1 a 6 del Sprint 5** quedan desplegadas y listas para revisión. [ADR-0021](decisions/ADR-0021-dashboard-comercial-y-cierre-sprint-5.md).

- **Backend (`GET /api/tenants/active/orders/dashboard`):** indicadores reales por empresa activa con `ORDERS_VIEW`, filtros `scope` (`all` por defecto | `mine`), `ownerUserId`, `campaignId`, `branchId`, `dateFrom`/`dateTo`, separación estricta entre **ventas/saldos por moneda** (`salesByCurrency`, excluyendo cancelados) y **cobros recibidos por moneda** (`collectionsByCurrency`, pagos `POSTED`), sin sumar nunca monedas heterogéneas; incluye `productionBreakdown`, `byOwner`, `recentOrders` y `recentPayments` (diferenciando `recordedByName` de `orderOwnerName`).
- **Frontend (`/dashboard`):** `DashboardComponent` refactorizado sin datos de demostración, con filtros globales, 4 KPIs, bloques separados de Ventas vs Cobros por moneda (2 decimales VE), estado de producción, carga por responsable, alertas operativas reales, pedidos recientes y cobros recientes.
- **Ajuste de revisión en Campañas (`/campanas`) y Clientes (`/clientes/:id`):** los pedidos asociados se cargan desde servidor paginados de 10 en 10 (`cx-pagination`) con enlace **Ver todos en Pedidos →** prefiltrado por `campaignId` o `clientId` en `/pedidos`.
- **Ajustes visuales de revisión:** `cx-stat-card` y `cx-card` ahora igualan la altura por fila (`height: 100%`) y estilizan los íconos SVG proyectados con `tone="warning"`; se unificaron estilos de tabla en ficha de cliente, detalle de campaña y comprobante; se estandarizó el botón `Nuevo pedido` con el gradiente oficial; y se alinearon `Canal de venta` y `Modalidad de entrega` en `/pedidos/nuevo`.
- **Validación integral y regresión (`CREAT-54`):** suite `commercial-wave-6.e2e-spec.ts` cubriendo multiusuario A/B, reasignación y rechazos (`403`/`400`), creador inmutable, dashboard multimoneda y aislamiento cross-tenant. Batería de regresión **13/13 suites E2E (44/44 pruebas)** aprobadas en PostgreSQL 17 (Olas 1–6 comerciales + catálogos + productos + inventario), 42/42 unitarias (11 suites), ESLint 0 errores, `nest build`, `ng build`, Docker Compose reconstruido conservando `postgres`, `/api/health` = `ok` y HTTP 200 en `/dashboard`, `/pedidos`, `/pedidos/nuevo`, `/clientes` y `/campanas`.

## 2026-12-16 · Sprint 5 · Ola 5 (CREAT-50, CREAT-51, CREAT-52)

Se implementó la **Ola 5** del Sprint 5 directamente en `main`, actualizando `CREAT-50`, `CREAT-51` y `CREAT-52` en Jira a `en revision`. [ADR-0020](decisions/ADR-0020-listado-ficha-integral-y-comprobante-no-fiscal.md).

- **Base de datos:** sin nuevas migraciones (39 migraciones vigentes en PostgreSQL 17).
- **Backend (`CommercialModule`):**
  - `OrdersService.list()` extendido con filtros combinables en servidor (`paymentStatus`, `productionStatus`, `salesChannelId`, `dateFrom`, `dateTo`, además de `scope`, `ownerUserId`, `status`, `campaignId`, `currencyId`, `clientId`, `search`), ordenamiento (`recent | oldest | total_desc | total_asc | number`) e indicador `stats.pendingBalance`.
  - `ClientsService` y `CampaignsService` conectados con agregaciones reales de pedidos en PostgreSQL (`ordersCount`, `pendingBalancesByCurrency` y `totalPurchasedByCurrency` excluyendo pedidos cancelados).
  - Generador puro TypeScript `order-receipt-pdf.ts` (PDF 1.4 con WinAnsi + resumen copiable para WhatsApp) y endpoints `GET /api/tenants/active/orders/:id/receipt` y `GET /api/tenants/active/orders/:id/receipt/pdf` (comprobante **NO FISCAL**, sin envío automático y sanitizando adjuntos privados de diseño y evidencias).
- **Frontend:**
  - `/pedidos` (`OrdersComponent`): KPI `Pendientes de pago`, filtros avanzados desplegables en servidor, selector de orden, badges separados (Comercial, Pago, Producción), Total/Saldo con 2 decimales y enlace `# Pedido` hacia `/pedidos/:id`.
  - `/pedidos/:id` (`OrderDetailComponent`): nueva **Ficha integral del pedido** con cabecera, 3 estados + selector manual de producción, responsable actual + reasignación + creador inmutable, 3 KPIs financieros, enlace al cliente `/clientes/:id`, 6 pestañas (Resumen, Productos y diseños, Pagos y abonos, Entregas, Comprobante no fiscal + WhatsApp, Historial) y botones rápidos de PDF/WhatsApp/Cancelar.
  - `/clientes/:id` (`ClientDetailComponent`): pestaña **Pedidos** conectada con pedidos reales del cliente y columna Responsable, y pestaña **Pagos y saldos** con totales comprados y saldos pendientes reales por moneda.
- **Verificación:** ESLint 0 errores, `nest build`, `ng build`, 42 pruebas unitarias (11 suites incluyendo `order-receipt-pdf.spec.ts`), 5 suites E2E comerciales (`commercial-wave-1..5`, 8/8 en PostgreSQL 17), Docker Compose (`back` y `front` reconstruidos conservando `postgres`), `/api/health` = `ok` y HTTP 200 en `/pedidos`, `/pedidos/nuevo`, `/clientes` y `/campanas`.

## 2026-12-16 · Sprint 5 · Ola 4 (CREAT-47, CREAT-48, CREAT-49)

Se implementó la **Ola 4** del Sprint 5 directamente en `main`, actualizando `CREAT-47`, `CREAT-48` y `CREAT-49` en Jira a `en revision`. [ADR-0019](decisions/ADR-0019-pagos-estados-cancelacion-y-entregas.md).

- **Base de datos:** migración `1769000000000-AddOrderPaymentsDeliveriesAndCancellation` (probada en `run`/`revert`/reaplicación, 39 migraciones aplicadas) extendiendo `orders` con metadatos de cancelación/entrega y creando `order_payments`, `order_deliveries` y `order_delivery_lines`.
- **Backend (`OrderOperationsService`):** pagos múltiples con tasa histórica inmutable, equivalencia `VES`, anti-sobrepago `FOR UPDATE`, anti-duplicados por referencia, reversión auditada (`ORDERS_PAYMENTS_REVERSE`), producción manual (`ORDERS_PRODUCTION_MANAGE`), cancelación `ADR-0005` con bloqueo de abonos activos y registro en `cancellation_return_reason_uses`, y entregas parciales/totales con idempotencia y evidencia privada (`ORDERS_DELIVERIES_MANAGE` / `ORDERS_VIEW`).
- **Frontend:** `OrderOperationsPanelComponent` integrado en las nuevas pestañas **Pagos y abonos** y **Entregas** de `/pedidos/:id/editar`, badges separados (Comercial, Pago, Producción con selector inline) y drawer **Cancelar pedido** con validación de observaciones obligatorias. Además se incorporó `authRefreshInterceptor` para renovación automática de JWT, tasa a 2 decimales, tope visual de descuentos y estilos del campo Material en Productos.
- **Verificación:** migración (`run`/`revert`/reaplicación), ESLint 0 errores, `nest build`, `ng build`, 40 unitarias (10 suites), E2E `commercial-wave-1/2/3/4` (7/7 en PostgreSQL 17), Docker Compose (`back` y `front` reconstruidos conservando `postgres`), `/api/health` = `ok` y HTTP 200 en `/pedidos`.

## 2026-12-16 · Sprint 5 · Ola 3 (CREAT-45, CREAT-46)

Se implementó la **Ola 3** del Sprint 5 directamente en `main`, actualizando `CREAT-45` y `CREAT-46` en Jira a `en revision`. [ADR-0018](decisions/ADR-0018-personalizaciones-adjuntos-descuentos-y-monedas.md).

- **Base de datos:** migración `1768000000000-AddOrderCustomizationsAndPricing` (probada en `run`/`revert`/reaplicación, 38 migraciones aplicadas) extendiendo `orders` con desglose de descuentos y snapshot de moneda/tasa, y creando `order_line_customizations` y `order_customization_attachments`.
- **Backend (`CommercialModule` + `CatalogsModule`):**
  - `OrderCustomizationsService` y endpoints `/api/tenants/active/orders/products/:productId/customization-rules`, `/:orderId/lines/:lineId/customizations`, `/approval`, y `/attachments` (carga multipart <= 15 MB, MIME allowlist, SHA-256, descarga autorizada privada `Cache-Control: private, no-store`, eliminación).
  - `OrdersService` actualizado para preservar UUID de líneas al editar (evitando borrar personalizaciones/archivos), calcular descuentos por línea y generales en `BigInt`, y resolver/snapshotting de tasa de cambio con `ExchangeRatesService.resolve(...)` (`GET /resolve-rate`).
- **Frontend:** `OrderCustomizationDrawerComponent` (múltiples personalizaciones, modo por unidad, validación de límites cm, aprobación, carga/descarga privada original e imprimible, badge *Mesa DTF · Preparado*) e integración de descuentos y tasa de cambio en `OrderEditorComponent` (incluyendo resolución automática de tasa al abrir borradores previos a Ola 3 sin tasa guardada).
- **Verificación:** migración (`run`/`revert`/reaplicación), ESLint 0 errores, `nest build`, `ng build`, 40 unitarias (10 suites), E2E `commercial-wave-1` + `commercial-wave-2` + `commercial-wave-3` (6/6 en PostgreSQL 17), Docker Compose (`back` y `front` reconstruidos conservando `postgres`), `/api/health` = `ok` y HTTP 200 en `/pedidos` y `/pedidos/nuevo`.

## 2026-12-16 · Sprint 5 · Ola 2 (CREAT-43, CREAT-44) y ajustes de revisión Ola 1

Se implementó la **Ola 2** del Sprint 5 directamente en `main` junto con los ajustes solicitados durante la revisión de Ola 1, actualizando `CREAT-43` y `CREAT-44` en Jira a `en revision`. [ADR-0017](decisions/ADR-0017-modelo-de-pedidos-y-colaboracion-multiusuario.md).

- **Ajustes de revisión Ola 1:**
  - Estilos oficiales Creatix aplicados a todas las cajas de texto y textareas de los formularios comerciales.
  - Detalle de campaña movido a `cx-drawer` bajo demanda (solo aparece al hacer clic en una campaña o en *Ver detalle*).
  - Migración `1766000000000-AddClientAddressAgencyFields`: soporte para direcciones de tipo **Agencia de envíos** (`STANDARD | AGENCY`, `courierAgency` ej. MRW/Zoom/Tealca/Domesa y `agencyBranch`), preservadas en el `deliverySnapshot` del pedido.
- **Base de datos Ola 2:**
  - Migración `1765000000000-AddCommercialOrders` (`order_document_sequences`, `orders`, `order_lines`, `order_events`), probada en `run`, `revert` y reaplicación en PostgreSQL 17.
- **Backend (`CommercialModule`):**
  - `CommercialAuthorizationService` separando permisos comerciales (`ORDERS_VIEW`, `ORDERS_MANAGE`, `ORDERS_REASSIGN`, `ORDERS_PAYMENTS_MANAGE`, `ORDERS_PAYMENTS_REVERSE`, `ORDERS_DELIVERIES_MANAGE`, `ORDERS_PRODUCTION_MANAGE`, `ORDERS_CANCEL`) sobre los roles existentes sin alterar `TENANT_PERMISSION_MATRIX`.
  - `CREAT-43` / [CRX-054](sprints/sprint-05/CRX-054.md) y `CREAT-44` / [CRX-055](sprints/sprint-05/CRX-055.md): `/api/tenants/active/orders` (`GET /form-options`, `GET /owners`, `GET /catalog-variants`, `GET /`, `POST /`, `GET /:id`, `PATCH /:id`, `POST /:id/confirm`, `PATCH /:id/owner`), numeración secuencial por empresa, aritmética decimal exacta `BigInt` (`order-decimal.ts`), consulta de existencias en vivo sin reservas avanzadas, snapshots comerciales inmutables, `createdByUserId` inmutable, `ownerUserId` reasignable con historial en `order_events` y `CRX-010`, y aislamiento multi-tenant.
- **Frontend:**
  - `/pedidos` (`OrdersComponent`): listado operativo compartido con **Todos los pedidos** por defecto, **Mis pedidos** por `ownerUserId`, filtro por responsable, avatar/nombre del responsable en tabla desktop y tarjetas móviles, y reasignación autorizada.
  - `/pedidos/nuevo` y `/pedidos/:id/editar` (`OrderEditorComponent`): pantalla única en 2 columnas con resumen económico sticky, alta rápida reutilizando `ClientFormDrawerComponent`, selector de responsable autorizado y buscador de catálogo con stock disponible.
  - En `/clientes/:id` se habilitó el botón **＋ Nuevo pedido** enlazado a `/pedidos/nuevo?clientId=...`.
- **Ajustes de revisión Ola 2:**
  - Migración `1767000000000-MakeOrderChannelAndDeliveryNullableForDrafts` (probada en `run`/`revert`/reaplicación): `salesChannelId`, `deliveryMethodId` y `deliveryMethodSnapshot` opcionales en borrador (`DRAFT`) y obligatorios al confirmar (`CONFIRMED`) y en pedidos confirmados, con enlaces directos a Catálogos cuando falten registros activos.
  - Historial de actividad del pedido retirado del resumen económico y movido a la pestaña dedicada **Historial** en `/pedidos/:id/editar`.
- **Verificación:** migraciones (`run`/`revert`/reaplicación, 37 aplicadas), ESLint sin errores, `nest build`, `ng build`, 39 unitarias (10 suites), E2E `commercial-wave-2` (2/2 en PostgreSQL 17), Docker Compose recreado conservando `postgres`, `/api/health` = `ok` y HTTP 200 en `/pedidos`, `/pedidos/nuevo`, `/clientes` y `/campanas`.

## 2026-12-16 · Sprint 5 · Ola 1 (CREAT-40, CREAT-41, CREAT-42)

Se implementó la **Ola 1** del Sprint 5 (Gestión comercial) trabajando directamente en `main` conforme a la autorización de Mariana, con Jira actualizado a `en revision` para revisión. [ADR-0016](decisions/ADR-0016-gestion-comercial-clientes-y-campanas.md).

- **Base de datos:**
  - Migración `1763000000000-AddClientsAndContacts`: tablas `clients`, `client_addresses` y `client_contacts` con clave única compuesta `(tenantId, id)`, FKs compuestas, índices de búsqueda/duplicados (sin bloquear homónimos), índices únicos parciales para principal activo opcional y columnas `createdByUserId` / `updatedByUserId`.
  - Migración `1764000000000-AddCampaigns`: tabla `campaigns` con unicidad normalizada por empresa, validación `endDate >= startDate`, soporte `isPermanent` y estados `PLANNED | ACTIVE | FINISHED | INACTIVE`.
  - Ambas migraciones fueron verificadas en `run`, `revert` y reaplicación en PostgreSQL 17.
- **Backend (`CommercialModule`):**
  - `CREAT-40` / [CRX-051](sprints/sprint-05/CRX-051.md): `/api/tenants/active/clients` (CRUD paginado, búsqueda por nombre sin acentos/documento/teléfono/WhatsApp, documento opcional, `POST /check-duplicates` no bloqueante, alta reutilizable, auditoría `CRX-010`, permisos `OPERATIONS_VIEW`/`OPERATIONS_MANAGE` y aislamiento multi-tenant).
  - `CREAT-41` / [CRX-052](sprints/sprint-05/CRX-052.md): `/api/tenants/active/clients/:clientId/addresses`, `/contacts`, `/delivery-options` y método exportado `ClientsService.buildDeliverySnapshot(...)` para pedidos y entregas de Olas 2 y 4.
  - `CREAT-42` / [CRX-053](sprints/sprint-05/CRX-053.md): `/api/tenants/active/campaigns` (CRUD paginado, validación de fechas/permanentes, filtro `selectableForOrder`, auditoría `CRX-010` y aislamiento multi-tenant).
- **Frontend:**
  - `CommercialNavComponent` (`Clientes | Campañas`) bajo el acceso **Ventas** de la barra inferior de 7 opciones (`/ventas` → `/clientes`), `ClientFormDrawerComponent` reutilizable para alta rápida desde pedidos (Ola 2), `/clientes` (tabla desktop + tarjetas 390px + drawer), `/clientes/:id` (ficha integral con 4 pestañas y CRUD de direcciones/contactos) y `/campanas` (tarjetas responsive, detalle y drawer). Sin datos hardcodeados en pedidos/saldos futuros; columna **Responsable** contemplada en las tablas de pedidos asociados.
- **Verificación:** ESLint sin errores, `nest build`, `ng build`, 37 pruebas unitarias (9 suites), E2E `commercial-wave-1.e2e-spec.ts` (3/3 sobre PostgreSQL 17), Docker Compose recreado (`back` y `front` conservando `postgres`), `/api/health` = `ok` y HTTP 200 en `/clientes`, `/campanas` y `/ventas`.

## 2026-12-16 · Sprint 4 · Ola 4 MVP (CREAT-30, 31, 33, 36, 37)

Se completó **Ola 4 MVP** de Inventario conforme al alcance simplificado (excluyendo las tareas del backlog `CREAT-32`, `CREAT-34`, `CREAT-35` y `CREAT-38`, y conservando íntegramente Olas 1–3). [ADR-0015](decisions/ADR-0015-operaciones-mvp-de-inventario-ola-4.md).

- **Base de datos:** migración `1762000000000-AddInventoryOperationsMetadata` (probada en `run`, `revert` y reaplicación) agregando `precision`, `adjustmentMode` y `consumptionOrigin` en `inventory_movements`, `physicalBefore` en `inventory_movement_lines` e índice parcial `IDX_inventory_movements_tenant_confirmed`.
- **Backend (`InventoryModule`):**
  - `CREAT-30` / [CRX-041](sprints/sprint-04/CRX-041.md): `/api/tenants/active/inventory/openings` (borradores o confirmación inmediata idempotente, rechazo de cero/no controlados/duplicados, bloqueo concurrente de doble apertura y apertura incremental).
  - `CREAT-31` / [CRX-042](sprints/sprint-04/CRX-042.md): `/api/tenants/active/inventory/adjustments` (`DELTA` y `COUNTED`, `physicalBefore`/`physicalAfter`, validación optimista `expectedVersion` bajo `FOR UPDATE`, protección contra saldo negativo/reservas, auditoría CRX-010 y reversión compensatoria).
  - `CREAT-33` / [CRX-044](sprints/sprint-04/CRX-044.md): `/api/tenants/active/inventory/consumptions` y `/history` (consumos manuales reales/estimados sin exigir medición exacta de cinta/tinta/vinil/auxiliares; revisión periódica por saldo observado reutilizando Ajustes para evitar descuento doble; bloqueo de servicios/sin control).
  - `CREAT-36` / [CRX-047](sprints/sprint-04/CRX-047.md): `/api/tenants/active/inventory/kardex` (saldo de apertura previo al rango, orden determinista `(confirmedAt, movementId, lineNumber)`, saldo acumulado continuo entre páginas por CTE, reversiones vinculadas y factor histórico exacto).
  - `CREAT-37` / [CRX-048](sprints/sprint-04/CRX-048.md): `/api/tenants/active/inventory/stock` (existencias actuales por producto, variante, almacén y ubicación sin depender de reservas ni transferencias; artículos sin control como `No aplica`; indicadores por conteo de variantes).
- **Frontend:** componente compartido `InventoryNavComponent` con las 5 pestañas MVP (**Resumen**, **Existencias**, **Movimientos**, **Ajustes**, **Kardex**) y vistas en `/inventario/existencias`, `/inventario/movimientos/apertura`, `/inventario/ajustes`, `/inventario/ajustes/consumos`, `/inventario/kardex` y placeholder `/inventario/resumen` para Ola 5.
- **Verificación:** `nest build`, ESLint sin errores, 34 unitarias (8 suites), 5 suites E2E de Inventario (17 pruebas en PostgreSQL 17), Docker Compose (`back` y `front` reconstruidos y recreados conservando `postgres`), `/api/health` = `ok` y HTTP 200 en las 7 rutas de `/inventario/*`. Nota: la consulta directa a Jira se omitió por indicación explícita del usuario y las historias quedaron en `IN_REVIEW` sin commits/pushes.


## 2026-12-16 · Sprint 4 · Ola 3 (CREAT-29 / CRX-040)

Se completó el **Motor de movimientos de inventario** (`/inventario/movimientos`), congelando el contrato transaccional y de hooks para Ola 4 y Ola 5. [CRX-040](sprints/sprint-04/CRX-040.md) · [ADR-0014](decisions/ADR-0014-motor-de-movimientos-de-inventario.md).

- Migración `1761000000000-AddInventoryMovements` (probada en `run`, `revert` y reaplicación) con `inventory_document_sequences`, `inventory_movements`, `inventory_movement_lines`, triggers de inmutabilidad en PostgreSQL y FKs diferidas `ON DELETE NO ACTION DEFERRABLE INITIALLY DEFERRED`.
- Confirmación atómica e idempotente (`pg_advisory_xact_lock` + `UQ_inventory_movements_idempotency`), bloqueo de `inventory_balances` en orden determinista anti-deadlock, multiplicación exacta sin redondeo para factores históricos de equivalencias de unidad, protección contra físico negativo y salida de reservas ajenas, reversión compensatoria vinculada sin doble reversión y contrato `postSystemMovement` + `INVENTORY_MOVEMENT_HOOKS`.
- Pantalla Angular en `/inventario/movimientos` con pestañas subrayadas compartidas con `/inventario/modelo-saldos`, drawer de borrador multilínea con previsualización de factor, drawer de detalle y modales de confirmación/reversión con `Idempotency-Key`.
- Verificación: 34 unitarias, ESLint sin errores, 4 suites E2E de Inventario (13 pruebas, incluyendo doble envío concurrente, dos salidas concurrentes y rollback atómico), builds NestJS/Angular y Docker Compose recreados.


## 2026-12-16 · Sprint 4 · Ola 2 (CREAT-27 / CRX-038 y CREAT-28 / CRX-039)

Se implementaron **Ubicaciones internas** (`/configuracion/inventario/ubicaciones`) y el **Modelo de existencias por variante** (`/inventario/modelo-saldos`, vista técnica de solo lectura). [CRX-038](sprints/sprint-04/CRX-038.md) · [CRX-039](sprints/sprint-04/CRX-039.md) · [ADR-0013](decisions/ADR-0013-ubicaciones-internas-y-modelo-de-existencias.md).

- La migración `1759000000000-AddWarehouseLocations` crea `warehouse_locations` con jerarquía simple dentro del mismo almacén, unicidad de código por almacén y generación idempotente de `GENERAL` para almacenes existentes y nuevos (`WarehousesService.create`).
- La migración `1760000000000-AddInventoryBalances` crea `inventory_balances` con identidad `(tenantId, warehouseId, locationId, variantId)`, decimales exactos `numeric(30, 12)` (`BigInt` escala 12 en `inventory-decimal.ts`), `ownership = 'OWNED'`, tránsito separado y bloqueo pesimista `FOR UPDATE` en `InventoryBalancesService.applyDelta`.
- Se conectaron los verificadores reales de existencias/reservas/tránsito a `WAREHOUSE_DEACTIVATION_CHECKS` y `WAREHOUSE_LOCATION_DEACTIVATION_CHECKS`. Pasaron 33 unitarias, 3 suites E2E (9 pruebas), ESLint y builds de NestJS y Angular.


## 2026-12-16 · Repositorio inicial

Se inicializó `main` para publicar Creatix en GitHub. `.env.example` documenta las variables y `.env` permanece local. Se exige configurar el secreto JWT y las contraseñas de PostgreSQL y del seed. Se corrigió el menú de Almacenes para usar la propiedad `destructive` de `cx-action-menu`. [Inicio rápido](../README.md#inicio-rápido) · [CRX-037](sprints/sprint-04/CRX-037.md).

Compilaron ambas imágenes Docker. Se recrearon el backend y el frontend con el mismo contenedor de PostgreSQL. `/login` devolvió HTTP 200 y `/api/health` respondió `ok`.

Pasaron las 29 pruebas unitarias de NestJS. En Chrome pasó el flujo de la ficha integral de Productos en escritorio, tablet y móvil y la verificación de Almacenes con OWNER y MEMBER. Sigue vigente la advertencia de 132 bytes en los estilos del dashboard. [TD-004](TECHNICAL_DEBT.md).

Pasaron las 129 pruebas E2E de API en un PostgreSQL 17 aislado. El seed creó la cuenta de Cielo Print en esa misma base de prueba.

## 2026-12-16 · Sprint 4 · Ola 1 (CREAT-26 / CRX-037)

Se implementó la gestión de **Almacenes por sucursal** (`warehouses`) en el nuevo módulo `InventoryModule` y en **Configuración → Inventario → Almacenes** (`/configuracion/inventario/almacenes`). [Historia y guía](sprints/sprint-04/CRX-037.md) · [ADR-0012](decisions/ADR-0012-almacenes-y-ubicacion-por-defecto.md).

La migración `1758000000000-AddWarehouses` agrega la clave compuesta en `branches` y crea `warehouses` con unicidad de código por empresa, unicidad de almacén predeterminado activo y soporte explícito para almacenes `PHYSICAL` y `VIRTUAL` (incluyendo tránsito). Se publicó el contrato de ubicación lógica por defecto (`GENERAL`) y el punto de extensión `WAREHOUSE_DEACTIVATION_CHECKS` para bloquear desactivación con existencias, reservas o transferencias pendientes. Pasaron builds de NestJS y Angular, 29 pruebas unitarias, ESLint y 4 pruebas E2E en PostgreSQL 17.


## 2026-12-16 · Sprint 3 · Ola 5

CRX-036 quedó en `IN_REVIEW`. La ficha integra sus rutas hijas con Historial de CRX-010 para OWNER y ADMIN. La pestaña Componentes se conserva para productos con composición histórica aunque cambie su tipo. [Historia y guía](sprints/sprint-03/CRX-036.md) · [ADR-0011](decisions/ADR-0011-historial-de-productos.md).

La migración vinculó la auditoría histórica del mismo tenant y dejó un índice para la consulta paginada. Pasaron 26 pruebas unitarias, 125 pruebas de API y el flujo de ficha integral en Chrome. Se recrearon backend y frontend con PostgreSQL conservado. `/productos` devolvió HTTP 200 y `/api/health` respondió `ok`.

## 2026-12-15 · Sprint 3 · Ola 4

La ficha de Productos incorpora identificadores por variante, galería de imágenes de catálogo y composición de kits comerciales. Se reutilizaron los nombres de variantes, los permisos de Catálogos, el bloqueo empresarial y la auditoría CRX-010. La navegación horizontal muestra la pestaña activa al entrar por enlace directo. [ADR-0010](decisions/ADR-0010-identificadores-imagenes-y-componentes.md).

El workspace carece de metadatos Git. Se implementaron los tres tickets en archivos propios y se centralizó la integración de rutas, entidades y documentación compartida. Las historias quedaron en `IN_REVIEW`. [Backlog](BACKLOG.md#sprint-3--productos).

Docker reconstruyó y recreó backend y frontend con el PostgreSQL original. La ruta `/productos` devolvió HTTP 200 y `/api/health` respondió `ok`. [Resultados y guías de pruebas](PROJECT_STATUS.md#sprint-3).

## 2026-12-15 · Estándar visual de breadcrumbs

La referencia aprobada de Productos se aplicó en `cx-breadcrumb`. La ruta completa usa Inicio con casa morada y el modo móvil muestra **Volver a [nivel padre]**. Las pantallas existentes reutilizan el componente y los destinos anteriores. [Sistema de diseño](DESIGN_SYSTEM.md#ruta-de-navegación).

La biblioteca comparte el chevron de Configuración y reutiliza los tokens de Creatix y Angular Router. Pasaron la compilación local, el build de Docker y los 17 flujos de Chrome. El frontend respondió HTTP 200 y la API respondió `ok` tras el reinicio de ambos servicios. Se conservó PostgreSQL.

## 2026-12-15 · Navegación por breadcrumbs

`cx-breadcrumb` muestra enlaces a los niveles anteriores mediante Angular Router y marca la página actual con `aria-current`. Productos añade Configuración y, en las pestañas de la ficha, un enlace a General con el nombre del producto. Los breadcrumbs de catálogos abren el grupo correspondiente mediante el parámetro `grupo`. [Guía de Productos](sprints/sprint-03/CRX-027.md#qué-probar-manualmente).

Compiló el frontend de Docker. Chrome verificó Productos, Configuración, Variantes y Dimensiones y Valores de atributos. Backend y frontend quedaron levantados y la API respondió `ok`.

## 2026-12-15 · Sprint 3 · Ola 3

CREAT-18 incorpora la pestaña Variantes, con creación manual, vista previa acotada y selección parcial por producto. CREAT-21 incorpora Dimensiones y edita las restricciones de la asociación de Personalización. Ambas usan el bloqueo empresarial y CRX-010. [ADR-0009](decisions/ADR-0009-variantes-y-dimensiones.md).

Se trabajó en serie sobre las dependencias locales verificadas. El workspace carece de metadatos Git.

Las historias quedaron en `IN_REVIEW` con las migraciones aplicadas, los servicios locales levantados, 26 pruebas unitarias, 108 E2E de API y Chrome en tres resoluciones. [Resultados](PROJECT_STATUS.md#sprint-3).

## 2026-12-15 · Sprint 3 · Ola 2

La ficha extiende General con tres rutas hijas. CREAT-17 incorpora atributos por producto y vínculos de Selección y Color. CREAT-20 incorpora pares de ubicación y técnica con historial. CREAT-23 incorpora equivalencias dimensionales y comerciales y una prueba de cantidad. Se comparten la vista Angular, los contratos de paginación y los permisos de Catálogos. [Contratos](API.md#configuración-de-producto) · [ADR-0008](decisions/ADR-0008-configuracion-de-productos.md).

El workspace carece de metadatos Git. La Ola 2 se integró en serie sobre la entrega local verificada de CREAT-16.

Las tres historias quedaron en `IN_REVIEW` tras verificar compilación, migraciones, API y navegación de escritorio, tablet y móvil. Frontend y backend quedaron disponibles tras el reinicio local. [Resultados](PROJECT_STATUS.md#sprint-3).

## 2026-12-15 · Sprint 3 · CRX-027

CREAT-16 incorpora el listado, el formulario lateral y la ficha General de Productos. La migración agrega identidad empresarial de producto y variante y protege las referencias a categorías y unidades. El mapa de integración y los pasos de prueba se encuentran en [CRX-027](sprints/sprint-03/CRX-027.md). Los tickets siguientes conservan el orden de dependencias del [mapa de Sprint 3](prompts/sprint-03/README.md).

CRX-027 queda en `IN_REVIEW` con 26 pruebas unitarias, 97 E2E de API y un flujo de Chrome en escritorio, tablet y móvil. Frontend y backend quedaron levantados tras el reinicio local. Permanece TD-004 en el dashboard.

## 2026-12-15 · Centro de Configuración

- El directorio organiza 19 accesos en ocho grupos. Reutiliza `cx-breadcrumb`, `cx-empty-state` y `cx-settings-card`, y consulta los permisos de la empresa activa con `TenantUsersService`. [Rutas y guía de prueba](verification/settings-ui/README.md).
- La referencia de Configuración v2 se adapta a los cortes de 900 y 680 px. Se mantienen Perfil y el acceso directo a Valores de atributos. Materiales y Métodos de pago siguen pendientes de sus pantallas. Los drawers se reservan para operaciones internas de las pantallas enlazadas.
- El rediseño es transversal y las historias existentes conservan su estado. El cambio se concentra en Angular y la biblioteca visual. No hubo cambios de API, reglas de negocio, ADR ni base de datos.
- Pasaron las compilaciones local y Docker del frontend, la prueba de Configuración en cuatro tamaños y las 13 regresiones de catálogos en Chrome. El frontend respondió HTTP 200 y `/api/health` devolvió `ok` tras el reinicio local. Sigue abierta TD-004 por los 132 bytes de exceso en estilos del dashboard.

## 2026-12-15 · Sprint 2 · CRX-026

- CREAT-15 incorpora cinco plantillas globales aplicables de forma opcional. La vista previa, la selección parcial y el historial se encuentran en Configuración → Catálogos → Plantillas empresariales. [Historia y prueba manual](sprints/sprint-02/CRX-026.md).
- La migración `1747000000000-AddCatalogTemplates` instala la versión 1. Materiales permanece como referencia. Hoja se aprovisiona como unidad de cantidad y los demás estándares reutilizan los UUID del catálogo global. [ADR-0006](decisions/ADR-0006-aprovisionamiento-de-plantillas.md).

- Pasaron 26 unitarias, 92 E2E de API, ESLint de las fuentes nuevas y los flujos de Plantillas, Valores de atributos, Técnicas y Motivos en Chrome. Pasaron los builds de NestJS, Angular y Docker. Tras el reinicio quedaron disponibles el frontend y `/api/health` con PostgreSQL conservado. Sigue abierta TD-004.

## 2026-12-15 · Sprint 2 · CRX-025

- CREAT-14 incorpora Motivos de cancelación y devolución con observaciones configurables, filtros combinados, paginación y permisos de Catálogos. El drawer bloquea el tipo si hay referencias históricas y permite seguir editando los otros campos autorizados. [Historia y guía manual](sprints/sprint-02/CRX-025.md).
- `1746000000000-AddCancellationReturnReasons` crea el catálogo y la FK de uso histórico por tenant, UUID y tipo. Cancelaciones y Devoluciones deberán registrar el uso y conservar las observaciones aplicadas en la operación. [ADR-0005](decisions/ADR-0005-proteccion-del-tipo-de-motivo.md).
- Pasaron 26 unitarias, 85 E2E de API, ESLint de la entrega y los doce flujos de catálogos en Chrome entre la regresión y las repeticiones. Motivos se verificó en tres resoluciones. Los builds de NestJS, Angular y Docker pasaron. El frontend respondió HTTP 200 y la API devolvió `ok` tras el reinicio. PostgreSQL conservó su contenedor y datos. Sigue abierta TD-004.

## 2026-12-15 · Sprint 2 · CRX-024

- CREAT-13 incorpora Canales de venta en Configuración → Catálogos. La lista pagina en PostgreSQL y combina búsqueda, estado y orden. La vista de catálogo y el drawer de 460 px se comparten con Modalidades. [Historia y guía manual](sprints/sprint-02/CRX-024.md).
- `1745000000000-AddSalesChannels` crea un catálogo vacío y prepara la clave compuesta para futuras Cotizaciones y Pedidos. Se reutilizan permisos y auditoría de Catálogos. [API](API.md#canales-de-venta).
- Pasaron 26 unitarias y 78 E2E de API. Chrome verificó Canales y Modalidades en escritorio, tablet y móvil. Backend y frontend quedaron disponibles después de recrear ambos servicios y conservar PostgreSQL. Sigue abierta TD-004.

## 2026-12-15 · Sprint 2 · CRX-023

- CREAT-12 incorpora Modalidades de entrega en Configuración → Catálogos. La pantalla usa requisitos independientes, paginación de servidor e indicadores empresariales. El drawer de 460 px reutiliza el pie proyectado y el foco del componente compartido. [Historia y guía manual](sprints/sprint-02/CRX-023.md).
- La migración `1744000000000-AddDeliveryMethods` crea el catálogo vacío con clave compuesta para futuras relaciones de Pedidos. Las mutaciones y su auditoría CRX-010 comparten transacción. [API](API.md#modalidades-de-entrega) · [Reglas para Pedidos](BUSINESS_RULES.md#modalidades-de-entrega).
- Pasaron 26 unitarias, 72 E2E en PostgreSQL 17, ESLint de la entrega y diez flujos de catálogos en Chrome. Modalidades se verificó a 1440, 768 y 390 px. Se reconstruyeron y reiniciaron los servicios de aplicación, se conservó PostgreSQL y respondieron el frontend y `/api/health`. Sigue abierta TD-004.

## 2026-12-15 · Sprint 2 · CRX-021 · Ajuste visual

- Se unificaron las dimensiones y la tipografía de los indicadores de Tasas de cambio con `cx-stat-card`. Tarjetas de proveedores, historial, detalle y equivalencias muestran dos decimales en `es-VE`. La captura manual conserva su precisión y las tasas positivas que se ven como `0,00` incluyen un aviso. [Guía manual](sprints/sprint-02/CRX-021.md#qué-probar-manualmente).
- Angular compiló en Docker y Chrome verificó el flujo visual y el valor exacto guardado en PostgreSQL. Se recreó el frontend y se reinició el backend. La ruta devolvió HTTP 200 y `/api/health` respondió `ok`. [Verificación](sprints/sprint-02/CRX-021.md#ajuste-visual-de-indicadores-y-decimales).

## 2026-12-15 · Sprint 2 · CRX-021

- Se implementó Tasas de cambio en Catálogos. El servicio exportado resuelve por empresa, fuente, método e instante y conserva las referencias utilizadas en inversiones y cruces. [Historia y prueba manual](sprints/sprint-02/CRX-021.md).
- El backend principal usa `@nestjs/schedule`. El bloqueo distribuido de sesión cubre HTTPS y persistencia, y el registro de disparos evita repetir un horario reclamado. [ADR-0004](decisions/ADR-0004-sincronizacion-de-tasas-de-cambio.md).
- Pasaron 26 unitarias, 65 E2E de API, ESLint de CRX-021 y nueve flujos de catálogos en Chrome. La actualización real guardó USD/VES, EUR/VES y USDT/VES en la base aislada con TLS activo. La migración pasó reversión y reaplicación y se instaló en Docker local. Tras el reinicio, PostgreSQL se conservó, la API respondió `ok` y el frontend devolvió HTTP 200.

## 2026-12-15 · Sprint 2 · CRX-020

- Monedas permite habilitar registros ISO globales y elegir base y predeterminada en Configuración → Catálogos. La migración conserva la configuración pendiente hasta la primera asignación explícita y protege ambas referencias en PostgreSQL. [Historia](sprints/sprint-02/CRX-020.md).
- Se reutilizaron permisos de Catálogos, auditoría transaccional y componentes de tabla, paginación, menú y drawer. El primer módulo financiero deberá conectar sus consultas de operaciones y obligaciones al punto de integración de Monedas. [ADR-0003](decisions/ADR-0003-configuracion-monetaria-empresarial.md).
- Compilaron NestJS, Angular y Docker. Pasaron 12 unitarias, 56 E2E de API y ocho flujos Chromium, incluido Monedas en tres resoluciones. Se recrearon backend y frontend conservando PostgreSQL. El frontend devolvió HTTP 200 y la API respondió `ok`.

## 2026-12-15 · Sprint 2 · CRX-019

- CREAT-8 incorpora Ubicaciones de personalización en Configuración → Catálogos, con búsqueda por nombre o código, filtros, indicadores empresariales, drawer y confirmaciones. Se siguió el patrón aprobado de Técnicas ante la ausencia del prototipo específico y de CREAT-7 en el workspace. [Historia y guía manual](sprints/sprint-02/CRX-019.md).
- `1741000000000-AddCustomizationLocations` crea el catálogo vacío con unicidad empresarial en ambos estados. La API respeta los permisos de Catálogos y registra las mutaciones y sus eventos de CRX-010 en una transacción. [Contratos](API.md#ubicaciones-de-personalización).
- Pasaron 12 pruebas unitarias, 47 E2E de API y siete flujos Chromium. Compilaron NestJS, Angular y Docker. La migración se aplicó localmente y pasó reversión y reaplicación en la base aislada. Se reiniciaron backend y frontend y se verificaron sus respuestas, conservando PostgreSQL. Siguen abiertas TD-004 y TD-006.

## 2026-12-14 · Sprint 2 · CRX-017

- CREAT-6 agrega Unidades de medida en Configuración → Catálogos → Producción. PostgreSQL almacena 14 estándar y las unidades comerciales de cada empresa. El servicio convierte cantidades con aritmética exacta y la API publica listados con filtros, detalle y mutaciones auditadas.
- Los atributos de tipo Medida se vinculan por UUID. La migración asocia coincidencias históricas inequívocas y conserva los textos pendientes de selección. Las unidades referenciadas conservan magnitud y factor.
- Pasaron los builds, 12 unitarias, 40 E2E de API y seis flujos Chromium. PostgreSQL local conservó sus datos al recrear backend y frontend y ambos respondieron. [Historia y guía manual](sprints/sprint-02/CRX-017.md) · [Evidencia](verification/units-ui/README.md).

## 2026-12-14 · Sprint 2 · CRX-016

- CREAT-5 incorpora el catálogo empresarial de técnicas en Configuración > Catálogos > Producción. Reutiliza las validaciones y permisos de catálogos, las señales de contexto empresarial, el formulario lateral, el menú de fila y la confirmación centrada. La tabla se desplaza por encima de la barra inferior. [Historia y prueba manual](sprints/sprint-02/CRX-016.md).
- `1739000000000-AddPersonalizationTechniques` creó `personalization_techniques` con índices únicos que incluyen inactivos y una clave compuesta para referencias futuras. Los listados e indicadores se calculan en PostgreSQL. Las mutaciones y su auditoría de CRX-010 comparten transacción. [Contratos](API.md#técnicas-de-personalización).
- Sprint 3 deberá permitir múltiples técnicas por producto, validar empresa y estado activo al crear asociaciones y conservar referencias históricas al desactivar. [Reglas de negocio](BUSINESS_RULES.md#técnicas-de-personalización).
- Pasaron los builds de backend, frontend y Docker, 12 unitarias, 34 E2E de API y los cinco flujos Chromium de catálogos. Se verificaron la migración local, su reversión y reaplicación en la base aislada y los seis endpoints de Swagger. Backend y frontend se recrearon sin reemplazar PostgreSQL. El frontend respondió HTTP 200 y `/api/health` respondió `ok`. Angular mantiene TD-004. [Capturas](verification/techniques-ui/README.md).

## 2026-12-14 · Sprint 2 · CRX-015

- Se implementó CREAT-4 en Configuración > Catálogos > Productos > Colores. Los sólidos, multicolores y estampados comparten catálogo por empresa. Los atributos de tipo Color enlazan a ese catálogo. Los de Selección conservan sus valores de CRX-014.
- La decisión aprobada almacena tonos como JSONB ordenado y validado por PostgreSQL. La migración `1738000000000-AddProductColors` crea `product_colors`. Las referencias por UUID y la restricción de cambios incompatibles con asociaciones quedan para Sprint 3. [ADR-0002](decisions/ADR-0002-tonos-del-catalogo-de-colores.md).
- El backend filtra y pagina en PostgreSQL, devuelve indicadores globales de la empresa y audita cada cambio en la transacción. Angular reutiliza el patrón de catálogos e incorpora `cx-color-picker` y `cx-color-swatch`.
- Compilaron backend, frontend y Docker. Pasaron 12 pruebas unitarias y 27 E2E en PostgreSQL 17, con 7 casos de Colores. Pasaron los cuatro flujos Chromium del Sprint 2. [Historia y prueba manual](sprints/sprint-02/CRX-015.md) · [Capturas](verification/colors-ui/README.md).
- Tras recrear las imágenes actualizadas y reiniciar los servicios de aplicación, `/api/health` respondió `ok`, la ruta de Colores devolvió HTTP 200 y PostgreSQL conservó sus datos. El build de Angular conserva TD-004, con 132 bytes por encima del límite de estilos del dashboard.

## 2026-12-14 · Sprint 2 · CRX-014

- CREAT-3 incorpora los valores de atributos de Selección. El acceso contextual selecciona el atributo en el panel izquierdo y abre sus valores en el derecho. Los dos listados usan `cx-pagination` y consultan diez registros por página. Los indicadores se calculan sobre el atributo completo.
- Las flechas operan sobre el orden completo, incluso si el vecino está en otra página, inactivo o fuera del filtro. Los empates se resuelven por UUID. El drawer compartido se usa para alta, edición y confirmación de estado. Las acciones se muestran según el permiso y el estado del atributo.
- `1737000000000-AddProductAttributeValues` incorpora `product_attribute_values` y reutiliza la FK compuesta preparada por CRX-013. Se conserva el contrato de las definiciones y la arquitectura de ADR-0001.
- Backend y frontend compilaron. Pasaron 12 unitarias y 20 E2E de API en PostgreSQL 17, incluidas 5 de CRX-014. Chromium verificó ambos paginadores, orden, estados, drawer, permisos y adaptación en tres resoluciones. [Historia y prueba manual](sprints/sprint-02/CRX-014.md) · [Evidencia visual](verification/attribute-values-ui/README.md).
- Docker Compose recreó `back` y `front` con las imágenes nuevas y conservó PostgreSQL. La migración se comprobó en local y en la base aislada. El frontend respondió HTTP 200 y la API respondió `ok`.
- El build mantiene la advertencia de estilos del dashboard de 132 bytes. CRX-014 registra para Sprint 3 la validación de nuevas asociaciones de valores.

## 2026-12-14 · Sprint 2 · CRX-013

La pantalla de Atributos se adaptó a [su prototipo específico](prototypes/attributes-management.html). Incluye el nuevo resumen visual, detalle de solo lectura, ayuda por tipo, interruptor de variantes y confirmación centrada. La pantalla conserva las operaciones de CRX-013 y documenta en la historia los elementos del prototipo que dependen de persistencia adicional.

Se reconstruyó y recreó el frontend, y se reinició el backend local. La API respondió `ok` y la pantalla devolvió HTTP 200. Chromium verificó Atributos en escritorio, tablet y móvil. El frontend compiló con la advertencia existente de estilos del dashboard.

Se implementó [CRX-013 · Gestión de atributos dinámicos](sprints/sprint-02/CRX-013.md). El catálogo vive en Configuración > Catálogos > Atributos y distingue los atributos descriptivos de los que generan variantes. Medida exige una unidad de texto. La UI comparte componentes y estilos con Categorías.

- El módulo `catalogs` valida empresa y permisos con el servicio compartido y audita altas, ediciones y estados en la misma transacción.
- Se aplicó la migración `1736000000000-AddProductAttributes` en PostgreSQL 17 aislado y local. Su clave compuesta preserva la definición de tipo y unidad cuando CRX-014 guarde valores.
- Pasaron los builds de backend y frontend, las imágenes Docker, 12 pruebas unitarias y 15 E2E de API. Persiste el exceso de 132 bytes en los estilos del dashboard.
- Se reconstruyeron y recrearon ambos servicios locales. `/api/health` respondió `ok` y la ruta de Atributos devolvió HTTP 200.
- Pasaron los flujos de Atributos y Categorías en Chromium en los tres tamaños. CRX-013 quedó `DONE` en el backlog local. [Guía manual y pruebas](sprints/sprint-02/CRX-013.md).

## Entrega anterior · Sprint 2 · CRX-012

Se implementó [CRX-012](sprints/sprint-02/CRX-012.md) · [CREAT-1](https://devboxteam.atlassian.net/browse/CREAT-1) en Configuración > Catálogos > Productos > Categorías. La pantalla consume la API del tenant activo. Usa el logo oficial del layout, tres indicadores, búsqueda, filtros, jerarquía expandible, paginación por principales y drawer compartido.

El backlog local registra CRX-012 como `DONE` después de la verificación de API y navegador.

Se añadió a `AGENTS.md` el reinicio local al cerrar cada tarea y la entrega de una guía de prueba manual con ruta, requisitos, pasos y resultados esperados. La [guía manual de CRX-012](sprints/sprint-02/CRX-012.md#qué-probar-manualmente) cubre jerarquía, duplicados, estados, permisos y auditoría.

### Decisiones y cambios

- Principal y subcategoría son los dos niveles admitidos. La base impone unicidad normalizada por empresa para códigos y por ámbito de hermanas para nombres, incluidos los inactivos.
- OWNER y ADMIN consultan y administran. MEMBER consulta. VIEWER no obtiene permisos de catálogos.
- Se incorporó `product_categories` mediante `1735000000000-AddProductCategories`. La migración se ejecutó en la base aislada de verificación y en el PostgreSQL 17 local de Docker.
- La API ofrece GET, POST, PATCH de edición y PATCH de estado bajo `/api/tenants/active/catalogs/product-categories`. Los cambios y los eventos de CRX-010 comparten una transacción.
- `cx-action-menu` es el estándar para CRUD y utiliza el modo flotante de `cx-dropdown` con Popover nativo. PrimeNG no figura en las dependencias.
- El catálogo conserva categorías inactivas. El Sprint 3 debe conservarlas en consultas históricas de productos y restringir nuevas asociaciones a categorías activas.

### Verificación y deuda

- Backend `npm run build`, `npm test -- --runInBand` (12/12) y `npm run test:e2e -- --runInBand` (9/9 sobre PostgreSQL 17) aprobados.
- Frontend `npm run build` y builds de Docker aprobados. Persiste TD-004, con 132 bytes de exceso en los estilos del dashboard.
- Health de la API y publicación de los cuatro endpoints en Swagger verificados.
- Chromium pasó el flujo de alta, búsqueda, filtros, desactivación, perfil MEMBER y foco del drawer. El menú superpuesto y la reserva inferior se verificaron en escritorio, tablet y móvil. Los datos temporales se retiraron. [Evidencia](verification/categories-ui/README.md).

## Sesión anterior · Sprint 1

### Fecha

2026-12-14.

### Sprint

Sprint 1 - Fundamentos empresariales y SaaS.

### Historia de usuario

Sprint 1 completado: CRX-001 a CRX-011.

### Objetivo de la sesión

Refactorizar el frontend según el prototipo aprobado de gestión de usuarios y completar el patrón visual SaaS.

### Trabajo realizado

- Agregados estados de tenant y roles de plataforma.
- Creada la entidad `TenantMembership`.
- Agregada la migración de membresías.
- Validado tenant activo y membresía en login y refresh.
- Filtrados los endpoints de tenants por pertenencia.
- Agregado `POST /api/tenants` para administradores de plataforma.
- Agregadas pruebas negativas de aislamiento.
- Verificados backend y frontend.
- Aplicada la migración sobre PostgreSQL 17.
- Ejecutado el seed de Cielo Print.
- Reconstruidos y levantados los contenedores API y frontend.
- Probado login real y rechazo de acceso cruzado.
- Implementada consulta de tenant activo.
- Creada pantalla Angular Mi empresa.
- Eliminado fallback hardcodeado del login.
- Agregados campos de configuración al tenant.
- Agregado `PATCH /api/tenants/active`.
- Agregado formulario de configuración en Mi empresa.
- Agregada gestión de usuarios empresariales.
- Agregado listado, alta, cambio de rol y desactivación.
- Agregada matriz declarativa de permisos empresariales.
- Agregado endpoint de permisos activos.
- Agregado cambio de tenant y perfil personal.
- Agregadas sucursales y auditoría.
- Aplicada migración `1734000000000-AddBranchesAndAudit`.
- Creada biblioteca compartida de componentes visuales.
- Implementado directorio de Configuración.
- Refactorizada gestión de usuarios con filtros, tabla, paginación y drawer.
- Actualizado header y navegación inferior.
- Capturas verificadas en desktop, tablet y móvil.

### Archivos creados

- `back/src/modules/tenants/tenant-membership.entity.ts`
- `back/src/modules/tenants/dto.ts`
- `back/src/database/migrations/1731000000000-AddTenantMemberships.ts`
- Pruebas de tenants y autenticación.
- `front/src/app/features/my-company/my-company.component.ts`
- `front/src/app/core/services/tenant.service.ts`
- `back/src/database/migrations/1732000000000-AddTenantConfiguration.ts`
- `back/src/modules/tenants/tenant-users.service.ts`
- `front/src/app/features/team/team.component.ts`
- `back/src/modules/tenants/tenant-authorization.service.ts`
- `libs/components/src/lib/breadcrumb/cx-breadcrumb.ts`
- `libs/components/src/lib/page-header/cx-page-header.ts`
- `libs/components/src/lib/stat-card/cx-stat-card.ts`
- `libs/components/src/lib/avatar/cx-avatar.ts`
- `libs/components/src/lib/select/cx-select.ts`
- `libs/components/src/lib/drawer/cx-drawer.ts`
- `libs/components/src/lib/dropdown/cx-dropdown.ts`
- `libs/components/src/lib/table-toolbar/cx-table-toolbar.ts`
- `libs/components/src/lib/table/cx-table.ts`
- `libs/components/src/lib/empty-state/cx-empty-state.ts`
- `libs/components/src/lib/pagination/cx-pagination.ts`
- `libs/components/src/lib/settings-card/cx-settings-card.ts`
- `back/src/modules/tenants/branch.entity.ts`
- `back/src/modules/tenants/audit-log.entity.ts`
- `back/src/modules/tenants/branches.service.ts`
- `back/src/modules/tenants/audit.service.ts`
- `back/src/database/migrations/1734000000000-AddBranchesAndAudit.ts`
- Pantallas perfil, sucursales y auditoría.

### Archivos modificados

- Entidades Tenant, User y servicios Auth/Tenants.
- Seed y configuración TypeORM.
- Documentación técnica y Sprint 1.

### Decisiones adoptadas

- Tenant debe estar activo y la membresía activa para seleccionar empresa.
- Roles de plataforma son independientes de roles empresariales.
- CRX-001 quedó en `DONE` después de validar aislamiento real.

### Cambios en la base de datos

- Migración `1731000000000-AddTenantMemberships` crea tenant memberships, estados y rol de plataforma.
- Migración aplicada exitosamente sobre PostgreSQL 17.

### Endpoints afectados

- `POST /api/tenants`.
- Login y refresh incorporan `tenantRole` y `platformRole` al JWT.
- Endpoints list/find de tenants ahora requieren membresía.

### Componentes reutilizables

Se reutilizaron los componentes `cx-card` y `cx-badge`.

### Pruebas ejecutadas

- Backend: `npm test -- --runInBand` pasó 5 suites y 12 pruebas.
- Backend: `npm run build` pasó.
- Frontend: `npm run build` pasó con una advertencia de budget.
- PostgreSQL, API y frontend levantados con Docker Compose.
- Login real con Cielo Print pasó.
- Tenant activo sin membresía fue rechazado con HTTP 401.
- Login sin tenant seleccionó automáticamente Cielo Print.
- `/api/tenants/active` devolvió Cielo Print, OWNER y ACTIVE.
- Migración de configuración aplicada sobre PostgreSQL 17.
- Actualización real de configuración probada y datos temporales revertidos.
- Usuario temporal creado, cambiado a VIEWER y desactivado mediante API.
- Usuario temporal eliminado de la base.
- Endpoint real de permisos devolvió OWNER con 6 permisos.
- Migración final de sucursales y auditoría aplicada.
- Cambio de tenant, perfil, sucursal y auditoría probados.
- El flujo visual de creación de usuarios fue probado en navegador.
- El drawer cerró correctamente y la tabla actualizó resultados.
- Capturas desktop, tablet y móvil guardadas en `docs/verification/users-ui/`.
- Corregida la navegación de Roles y permisos: ahora apunta a `/roles-permisos`.
- Agregada matriz visual independiente basada en `GET /api/tenants/active/permissions`.

### Errores encontrados

- Advertencia de tamaño de CSS en `DashboardComponent`.
- No se ejecutaron pruebas E2E completas del frontend.


