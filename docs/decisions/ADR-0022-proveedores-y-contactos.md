# ADR-0022: Módulo Purchasing — Proveedores y contactos por empresa

## Estado

Aprobado e implementado en Sprint 6 · Ola 1 (`CREAT-55` / `CRX-066`, `CREAT-56` / `CRX-067`).

## Contexto

Para soportar compras, recepción a inventario, gastos, cuentas por pagar y costeo real/estimado por pedido en el Sprint 6, Creatix requiere un directorio de proveedores empresariales (personas naturales y jurídicas) con contactos múltiples y alta rápida reutilizable, manteniendo el aislamiento multiempresa, la auditoría transaccional `CRX-010` y la consistencia con el resto del monolito modular.

## Decisión

1. **Nuevo módulo NestJS `PurchasingModule` (`back/src/modules/purchasing/`):**
   - Migración `1770000000000-AddSuppliersAndContacts` (verificada en `run` / `revert` / reaplicación) creando las tablas `suppliers` y `supplier_contacts`.
   - Clave única compuesta `UQ_suppliers_tenant_id (tenantId, id)` y FK compuesta `(tenantId, supplierId) REFERENCES suppliers(tenantId, id)` en `supplier_contacts` (y reutilizable por futuras tablas de compras, gastos y pagos en Olas 2–3B).
   - `documentType` y `documentNumber` opcionales; `personType` restringido a `NATURAL | LEGAL`.
   - Índice único parcial `UQ_supplier_contacts_primary` en `(tenantId, supplierId) WHERE "isPrimary" = true AND "isActive" = true`, garantizando a lo sumo un contacto principal activo sin hacerlo obligatorio.
2. **Duplicados no bloqueantes y preservación histórica:**
   - `POST /api/tenants/active/suppliers/check-duplicates` detecta coincidencias normalizadas por documento, teléfono/WhatsApp o nombre sin bloquear el alta (permitiendo homónimos legítimos).
   - Desactivar un proveedor o contacto (`PATCH /status`) preserva el registro y su trazabilidad; desactivar un contacto principal limpia `isPrimary` para liberar el índice único parcial.
   - Permisos empresariales reutilizados: `OPERATIONS_VIEW` (lectura y duplicados) y `OPERATIONS_MANAGE` (mutaciones), con eventos `CRX-010` dentro de la misma transacción.
3. **Contrato preparado para Olas 2–3B sin datos ficticios:**
   - `SupplierResponseDto` expone `purchasesCount: 0` y `pendingBalancesByCurrency: []` como contrato estable listo para conectarse a compras y cuentas por pagar en Olas 2 y 3B.
4. **Navegación de Compras y gastos:**
   - Se incorpora el acceso **Compras** (`/compras` → `/compras/proveedores`) en la barra inferior flotante de 7 opciones y la barra de pestañas horizontales `PurchasingNavComponent` (`Resumen | Compras | Proveedores | Gastos | Cuentas por pagar`), además de `SupplierFormDrawerComponent` (drawer 460 px reutilizable para alta rápida en Ola 2).

## Consecuencias

- Las Olas 2–6 del Sprint 6 pueden referenciar `suppliers(tenantId, id)` con integridad multiempresa garantizada por PostgreSQL y reutilizar `SupplierFormDrawerComponent` sin duplicar formularios.
