# ADR-0017 · Gestión comercial Ola 2: Pedidos, colaboración multiusuario y líneas con snapshots

## Estado

Aprobado e implementado (Sprint 5 · Ola 2).

## Contexto

La Ola 2 del Sprint 5 introduce el modelo operativo de pedidos (`CREAT-43` / `CRX-054`) y el detalle de líneas de productos, variantes y cantidades (`CREAT-44` / `CRX-055`). Los pedidos pertenecen a la empresa (no a un usuario individual), requieren colaboración multiusuario con responsable reasignable y creador inmutable, numeración única secuencial por empresa y snapshots comerciales inmutables para evitar que ediciones futuras del catálogo o direcciones alteren pedidos históricos.

## Decisión

1. **Separación de permisos comerciales (`CommercialAuthorizationService`):**
   - Reutiliza `TenantAuthorizationService.getRole(...)` sin alterar la matriz histórica `TENANT_PERMISSION_MATRIX`.
   - Separa `ORDERS_VIEW` (OWNER, ADMIN, MEMBER, VIEWER), `ORDERS_MANAGE` / `ORDERS_PAYMENTS_MANAGE` / `ORDERS_DELIVERIES_MANAGE` / `ORDERS_PRODUCTION_MANAGE` (OWNER, ADMIN, MEMBER) y `ORDERS_REASSIGN` / `ORDERS_PAYMENTS_REVERSE` / `ORDERS_CANCEL` (OWNER, ADMIN).
   - La propiedad del pedido (`ownerUserId`) nunca concede permisos ni actúa como frontera de seguridad.
2. **Modelo transaccional y numeración secuencial (`1765000000000-AddCommercialOrders`):**
   - `order_document_sequences` genera numeración única por tenant (`PED-0001`, etc.) con `INSERT ... ON CONFLICT DO UPDATE RETURNING` atómico dentro de la transacción.
   - `orders` persiste `tenantId`, FKs compuestas a cliente, sucursal, campaña opcional, canal de venta y modalidad de entrega (ambos opcionales en `DRAFT` por `1767000000000-MakeOrderChannelAndDeliveryNullableForDrafts` y obligatorios al confirmar o en pedidos confirmados), moneda habilitada (`currencyId` + `currencyCode`), estados independientes (`status`, `paymentStatus`, `productionStatus`), `deliveryMethodSnapshot`, `deliverySnapshot` (incluyendo soporte de agencias de envío `STANDARD | AGENCY` de `1766000000000-AddClientAddressAgencyFields`), y actores `createdByUserId` (inmutable), `ownerUserId` (reasignable, por defecto creador) y `updatedByUserId`.
   - `order_events` registra eventos cronológicos del pedido (creación, edición, confirmación y reasignación con `previousOwnerUserId`/`newOwnerUserId` y actor), coordinado con `audit_logs` (`CRX-010`) en la misma transacción.
3. **Líneas de producto, snapshots y consulta de existencias (`CREAT-44`):**
   - `order_lines` guarda FKs compuestas a `products` y `product_variants` junto a snapshots comerciales (`productCodeSnapshot`, `productNameSnapshot`, `variantLabelSnapshot`, `skuSnapshot`, `productTypeSnapshot`, `inventoryControlSnapshot`, `isCustomizable`, `requiresCustomization`).
   - Diferencia productos personalizables de productos listos para venta (rechazando `requiresCustomization = true` en productos no personalizables y rechazando productos con `sellable = false`).
   - Consulta existencias disponibles en vivo desde `inventory_balances` (almacenes activos no de tránsito) sin exigir reservas avanzadas.
   - Calcula subtotales y totales en backend con aritmética decimal exacta `BigInt` (`order-decimal.ts`, redondeo half-up a 2 decimales).
4. **Experiencia en Angular:**
   - `/pedidos` reemplaza el placeholder por un listado compartido con **Todos los pedidos** por defecto, **Mis pedidos** por `ownerUserId`, filtro por responsable y columna **Responsable** en tabla desktop y tarjetas móviles.
   - `/pedidos/nuevo` y `/pedidos/:id/editar` implementan una pantalla única en 2 columnas con resumen económico lateral sticky, pestaña **Historial** separada para eventos de auditoría del pedido, alta rápida reutilizando `ClientFormDrawerComponent`, selector de responsable autorizado, búsqueda de catálogo con existencias y reasignación auditada.

## Consecuencias

- Ola 3 (`CREAT-45`, `CREAT-46`) extiende `order_lines` con personalizaciones/adjuntos y `orders` con descuentos y snapshot de tasa de cambio sin romper los contratos de Ola 2.
- Ola 4 (`CREAT-47`, `CREAT-48`, `CREAT-49`) reutiliza `paymentStatus`, `productionStatus`, `order_events`, `deliverySnapshot` y `deliveredQuantity` ya preparados.
