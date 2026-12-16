# ADR-0016 · Gestión comercial Ola 1: Clientes, direcciones/contactos y campañas

## Estado

Aprobado e implementado (Sprint 5 · Ola 1).

## Contexto

El Sprint 5 incorpora la gestión comercial multiusuario de Creatix (clientes, campañas, pedidos personalizados, pagos y entregas). Antes de construir Pedidos (Ola 2), es necesario consolidar la identidad multi-tenant de clientes, sus múltiples direcciones y contactos con snapshot de entrega y las campañas comerciales opcionales, manteniendo aislamiento estricto por empresa, trazabilidad de actores y compatibilidad con las futuras olas.

## Decisión

1. **Módulo dedicado `CommercialModule` (`back/src/modules/commercial/`):**
   - Encapsula `clients`, `client_addresses`, `client_contacts` (`CREAT-40`/`CREAT-41`) y `campaigns` (`CREAT-42`), evitando mezclar entidades comerciales en `CatalogsModule` o `InventoryModule`.
   - Expone `/api/tenants/active/clients` (con subrecursos `/addresses`, `/contacts`, `/delivery-options` y `/check-duplicates`) y `/api/tenants/active/campaigns`.
2. **Aislamiento multi-tenant y colaboración multiusuario:**
   - Todas las tablas usan `tenantId` con claves únicas compuestas `(tenantId, id)` para habilitar FKs compuestas desde direcciones, contactos y futuros pedidos.
   - Se persisten `createdByUserId` (inmutable, derivado del JWT) y `updatedByUserId`, más eventos de auditoría `CRX-010` en la misma transacción.
   - Autorización en servidor mediante `OPERATIONS_VIEW` (OWNER, ADMIN, MEMBER, VIEWER) y `OPERATIONS_MANAGE` (OWNER, ADMIN, MEMBER).
3. **Detección de duplicados sin bloquear homónimos (`CREAT-40`):**
   - El documento es opcional; cuando se omite `documentNumber`, `documentType` también queda `null`.
   - Se indexan `normalizedName`, `normalizedDocument`, `normalizedWhatsapp` y `normalizedPhone` sin índice único bloqueante. `POST /check-duplicates` y la respuesta de alta informan coincidencias (`DOCUMENT`, `PHONE`, `NAME`) permitiendo registrar clientes homónimos.
4. **Principal opcional y snapshot de entrega (`CREAT-41`):**
   - `client_addresses` y `client_contacts` usan índices únicos parciales `WHERE "isPrimary" = true AND "isActive" = true`, garantizando a lo sumo un principal activo (siendo opcional no tener ninguno).
   - Los cambios de principal adquieren `FOR UPDATE` sobre el registro padre en `clients`. Desactivar limpia `isPrimary` y conserva referencias históricas.
   - `ClientsService.buildDeliverySnapshot(...)` entrega el contrato de snapshot inmutable que consumirán Pedidos (Ola 2) y Entregas (Ola 4).
5. **Campañas opcionales (`CREAT-42`):**
   - Unicidad normalizada por empresa `(tenantId, normalizedName)`, estados `PLANNED | ACTIVE | FINISHED | INACTIVE`, validación `endDate >= startDate` y soporte para campañas permanentes (`isPermanent = true`, sin fechas límite).
   - Ninguna venta exige campaña; el filtro `selectableForOrder=true` devuelve únicamente campañas `ACTIVE` y `PLANNED`.
6. **Navegación e interfaz Angular:**
   - Se conserva la barra inferior flotante de 7 opciones. El acceso **Ventas** redirige a `/clientes` e incorpora `CommercialNavComponent` (`Clientes | Campañas`) siguiendo el patrón de `InventoryNavComponent`.
   - `ClientFormDrawerComponent` se diseña como componente reutilizable tanto para `/clientes` y `/clientes/:id` como para el alta rápida desde Nuevo Pedido en Ola 2.

## Consecuencias

- Ola 2 (`CREAT-43` y `CREAT-44`) puede enlazar por FK compuesta a `clients` y `campaigns` (opcional), reutilizar `ClientFormDrawerComponent` para alta rápida y consumir `ClientsService.buildDeliverySnapshot` sin cambios disruptivos.
- Las pestañas de Pedidos y Pagos en la ficha del cliente y el detalle de campaña muestran estados vacíos reales y la columna **Responsable** preparada para Olas 2–5.
