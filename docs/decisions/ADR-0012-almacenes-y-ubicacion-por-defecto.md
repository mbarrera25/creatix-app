# ADR-0012 · Almacenes por sucursal y estrategia de ubicación por defecto

- **Estado:** Aprobado
- **Fecha:** 2026-12-16
- **Historia:** [CRX-037 / CREAT-26](../sprints/sprint-04/CRX-037.md)

## Contexto

El módulo de Inventario requiere administrar almacenes físicos y virtuales asociados a cada sucursal de la empresa activa, garantizando aislamiento multi-tenant en base de datos y API, y definiendo un contrato claro antes de implementar ubicaciones internas (CREAT-27) y modelo de existencias por variante (CREAT-28).

## Decisión

1. **Módulo `InventoryModule`:** Se crea `back/src/modules/inventory/` como módulo independiente del monolito modular, reutilizando `TenantAuthorizationService` (`CATALOGS_VIEW` / `CATALOGS_MANAGE`), `AuditService` (CRX-010) y el bloqueo de fila de `tenants` en mutaciones.
2. **Identidad y claves compuestas:** `warehouses` expone la clave única compuesta `("tenantId", "id")` (`UQ_warehouses_tenant_id`) y referencia a `branches("tenantId", "id")` (`UQ_branches_tenant_id`). El código es único por empresa sin distinción de mayúsculas (`UQ_warehouses_tenant_code`).
3. **Tipos y disponibilidad:**
   - `WarehouseType`: `PHYSICAL` (físico) y `VIRTUAL` (virtual).
   - `isTransit`: bandera booleana exclusiva de almacenes `VIRTUAL` (`CHK_warehouses_transit`).
   - `countsTowardAvailable`: únicamente `type === 'PHYSICAL' && !isTransit` suma a disponibilidad física. Los almacenes virtuales de tránsito nunca se suman a disponible.
   - `isDefault`: opcional, único entre almacenes activos por empresa (`UQ_warehouses_tenant_default`), no permitido en almacenes de tránsito ni inactivos. Al activar `isDefault` en un almacén, el servicio desmarca el predeterminado anterior en la misma transacción.
4. **Estrategia de ubicación lógica por defecto (contrato para CREAT-27 y CREAT-28):**
   - Cada almacén cuenta con una ubicación lógica por defecto identificada por `defaultLocationCode = 'GENERAL'` (`Ubicación general`), sin requerir configuración adicional en CREAT-26.
   - CREAT-27 materializará `warehouse_locations` con FK compuesta a `warehouses("tenantId", "id")`, creará de forma idempotente la ubicación `GENERAL` (`isDefault = true`) para todos los almacenes existentes mediante migración y expondrá un servicio/hook compartido para crearla en la misma transacción al dar de alta nuevos almacenes.
5. **Desactivación protegida extensible:** Se introduce `WAREHOUSE_DEACTIVATION_CHECKS` (`WarehouseDeactivationRestrictions`) para que los módulos de saldos, reservas y transferencias (CREAT-28, CREAT-32, CREAT-34) registren verificadores sin crear dependencias circulares.

## Consecuencias

- Las tablas futuras de inventario pueden referenciar `warehouses("tenantId", "id")` con integridad multi-tenant garantizada por PostgreSQL.
- No se permiten mutaciones directas de saldos desde CREAT-26 ni dependencias obligatorias hacia módulos futuros.
