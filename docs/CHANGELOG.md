# Changelog

## 2026-12-16 · Sprint 5 · Ola 3 (CRX-056 y CRX-057)

- Se implementa **Ola 3** de Gestión comercial ([ADR-0018](decisions/ADR-0018-personalizaciones-adjuntos-descuentos-y-monedas.md)):
  - [Personalizaciones y archivos adjuntos por pedido](sprints/sprint-05/CRX-056.md) (`CREAT-45`): múltiples personalizaciones por línea y por unidad (`unitIndex`), validación de restricciones dimensionales en cm contra el producto, aprobación, archivos privados `ORIGINAL` y `PRINTABLE` con descarga autorizada, preparación de datos para Mesa DTF y `OrderCustomizationDrawerComponent`.
  - [Cálculo de importes, descuentos y monedas](sprints/sprint-05/CRX-057.md) (`CREAT-46`): descuentos editables por línea y generales del pedido, cálculo autoritativo en backend con `BigInt` y snapshot de moneda + tasa de cambio integrado con `ExchangeRatesService`.

## 2026-12-16 · Sprint 5 · Ola 2 (CRX-054 y CRX-055) y ajustes Ola 1

- Se implementa **Ola 2** de Gestión comercial ([ADR-0017](decisions/ADR-0017-modelo-de-pedidos-y-colaboracion-multiusuario.md)):
  - [Modelo y creación de pedidos](sprints/sprint-05/CRX-054.md) (`/pedidos`, `/pedidos/nuevo`, `/pedidos/:id/editar`) con numeración única por empresa, colaboración multiusuario (`createdByUserId` inmutable, `ownerUserId` reasignable, **Todos** por defecto y **Mis pedidos** por responsable), permisos comerciales separados y auditoría `order_events` + `CRX-010`.
  - [Detalle de productos, variantes y cantidades](sprints/sprint-05/CRX-055.md) con búsqueda de catálogo vendible, consulta de existencias sin reservas avanzadas, diferenciación personalizable vs listo para venta, precio unitario editable, cálculo exacto `BigInt` y snapshots comerciales inmutables.
- Ajustes sobre Ola 2 (revisión): `salesChannelId` y `deliveryMethodId` ahora son opcionales al guardar un pedido en borrador y obligatorios al confirmar (migración `1767000000000-MakeOrderChannelAndDeliveryNullableForDrafts`), con enlaces directos a Configuración cuando falten catálogos activos; el historial de actividad del pedido pasó a su propia pestaña **Historial** fuera del resumen económico.
- Ajustes sobre Ola 1: estilos oficiales de inputs en todos los formularios comerciales, detalle de campaña en `cx-drawer` bajo demanda y soporte para direcciones de agencias de envíos (MRW, Zoom, Tealca, Domesa, etc.) con preservación en snapshot de entrega.

## 2026-12-16 · Sprint 5 · Ola 1 (CRX-051, CRX-052 y CRX-053)

- Se implementa el módulo comercial `CommercialModule` y las vistas de **Ola 1** del Sprint 5 ([ADR-0016](decisions/ADR-0016-gestion-comercial-clientes-y-campanas.md)):
  - [Gestión de clientes](sprints/sprint-05/CRX-051.md) (`/clientes` y `/clientes/:id`), con búsqueda por nombre/documento/teléfono, documento opcional, detección no bloqueante de duplicados/homónimos y `ClientFormDrawerComponent` reutilizable para alta rápida desde pedidos.
  - [Direcciones y contactos del cliente](sprints/sprint-05/CRX-052.md) en `/clientes/:id`, con múltiples registros, principal opcional bajo bloqueo transaccional y contrato `buildDeliverySnapshot` para Olas 2 y 4.
  - [Campañas comerciales](sprints/sprint-05/CRX-053.md) (`/campanas`), con fechas, campañas permanentes, estados, filtros y asociación opcional a pedidos.
  - Navegación comercial (`CommercialNavComponent`) integrada bajo **Ventas** en la barra inferior flotante de 7 opciones.

## 2026-12-16 · Sprint 4 · Ola 4 MVP (CRX-041, CRX-042, CRX-044, CRX-047 y CRX-048)

- Se implementa **Ola 4 MVP** de Inventario sobre el motor transaccional de Ola 3 ([ADR-0015](decisions/ADR-0015-operaciones-mvp-de-inventario-ola-4.md)):
  - [Inventario inicial](sprints/sprint-04/CRX-041.md) (`/inventario/movimientos/apertura`), [Ajustes de inventario](sprints/sprint-04/CRX-042.md) (`/inventario/ajustes`), [Consumos manuales y periódicos](sprints/sprint-04/CRX-044.md) (`/inventario/ajustes/consumos`), [Kardex](sprints/sprint-04/CRX-047.md) (`/inventario/kardex`) y [Consulta general de existencias MVP](sprints/sprint-04/CRX-048.md) (`/inventario/existencias`).
  - Se unifica la navegación principal de Inventario con las cinco pestañas MVP (`Resumen`, `Existencias`, `Movimientos`, `Ajustes`, `Kardex`), excluyendo las funcionalidades pospuestas al backlog (`CREAT-32`, `CREAT-34`, `CREAT-35`, `CREAT-38`).


## 2026-12-16 · Sprint 4 · Ola 3 (CRX-040)

- Se implementa el [Motor de movimientos de inventario](sprints/sprint-04/CRX-040.md) con cabecera, líneas, factores históricos de unidad, borradores sin impacto, confirmación atómica e idempotente, bloqueo anti-deadlock, inmutabilidad por triggers PostgreSQL, reversión compensatoria vinculada y contrato `postSystemMovement` / `INVENTORY_MOVEMENT_HOOKS` ([ADR-0014](decisions/ADR-0014-motor-de-movimientos-de-inventario.md)).
- Se incorpora la vista **Inventario → Movimientos** (`/inventario/movimientos`) con pestañas subrayadas hacia **Modelo de saldos**.


## 2026-12-16 · Sprint 4 · Ola 2 (CRX-038 y CRX-039)

- Se incorporan [Ubicaciones internas](sprints/sprint-04/CRX-038.md) en Configuración → Inventario → Ubicaciones (`/configuracion/inventario/ubicaciones`) con ubicación lógica predeterminada `GENERAL` idempotente, jerarquía sin ciclos y protección de desactivación.
- Se incorpora el [Modelo de existencias por variante](sprints/sprint-04/CRX-039.md) con aritmética decimal exacta `numeric(30, 12)`, contrato transaccional `applyDelta` con bloqueo `FOR UPDATE`, exclusión de servicios/sin control, vista técnica de solo lectura en `/inventario/modelo-saldos` y bloqueo real de desactivación para almacenes y ubicaciones con saldo. [ADR-0013](decisions/ADR-0013-ubicaciones-internas-y-modelo-de-existencias.md).


## 2026-12-16 · Sprint 4 · Ola 1 (CRX-037)

- Se incorpora el módulo `InventoryModule` y el CRUD de [Almacenes por sucursal](sprints/sprint-04/CRX-037.md) en Configuración → Inventario → Almacenes (`/configuracion/inventario/almacenes`).
- Se define la estrategia de ubicación lógica por defecto (`GENERAL`) y la desactivación protegida extensible en [ADR-0012](decisions/ADR-0012-almacenes-y-ubicacion-por-defecto.md).


## 2026-12-16 · Repositorio inicial

- La configuración de Docker Compose lee `.env`. Se exige un secreto JWT y se retiran las contraseñas fijas del seed, del login y de los flujos de prueba.
- El [inicio rápido](../README.md#inicio-rápido) documenta la configuración local y la creación de la cuenta de prueba.
- El menú de acciones de Almacenes usa el indicador de acción destructiva del componente compartido.

## 2026-12-16 · Sprint 3 · Ola 5

- La [ficha integral](sprints/sprint-03/CRX-036.md) reúne las secciones de Productos y consulta Historial con los permisos de CRX-010. Componentes se mantiene accesible cuando hay registros históricos.
- El historial consulta y filtra por evento, responsable y sección con paginación de servidor. La migración recupera y organiza las referencias históricas por empresa y producto.

## 2026-12-15 · Sprint 3 · Ola 4

- [SKU y códigos](sprints/sprint-03/CRX-030.md) incorpora identificadores opcionales por variante y vista previa de generación de SKU.
- [Imágenes](sprints/sprint-03/CRX-033.md) incorpora galería de producto y variante, selección de principal y respaldo a la galería del producto.
- [Componentes](sprints/sprint-03/CRX-035.md) incorpora la composición comercial de kits con cantidades decimales, unidades de Consumo y validación de ciclos.
- La ficha mantiene visible la pestaña activa al abrir una ruta directa o navegar en pantallas estrechas.

## 2026-12-15 · Estándar visual de breadcrumbs

- `cx-breadcrumb` incorpora casa, chevrons, tipografía de 13 px y enlace compacto al nivel padre en móvil. Las pantallas que usan el componente comparten el estándar y la navegación por Angular Router. [Sistema de diseño](DESIGN_SYSTEM.md#ruta-de-navegación).

## 2026-12-15 · Navegación por breadcrumbs

- Los breadcrumbs usan Angular Router para volver a las pantallas anteriores. La ficha de Productos permite regresar a General mediante el nombre del producto, y los catálogos de Configuración enlazan al grupo correspondiente.

## 2026-12-15 · Sprint 3 · Ola 3

- [Variantes](sprints/sprint-03/CRX-029.md) permite crear combinaciones manuales y en lote, desactivarlas y recuperar la variante predeterminada usando su UUID original.
- [Dimensiones](sprints/sprint-03/CRX-032.md) incorpora límites opcionales y notas sobre el par de personalización, con una unidad de longitud y validación decimal.

## 2026-12-15 · Sprint 3 · Ola 2

- La ficha de Productos incorpora [Atributos](sprints/sprint-03/CRX-028.md), [Personalización](sprints/sprint-03/CRX-031.md) y [Unidades](sprints/sprint-03/CRX-034.md). Cada pestaña ofrece filtros, orden, paginación y edición por rol.
- Tres migraciones guardan las asociaciones por producto con referencias protegidas, auditoría empresarial y equivalencias decimales.

## 2026-12-15 · Sprint 3 · CRX-027

- Listado de Productos con indicadores, filtros y paginación, drawer de alta y edición, y ficha General en pantalla completa.
- API empresarial con variante interna, validación de maestros, estado reversible y auditoría CRX-010. [Historia y verificación](sprints/sprint-03/CRX-027.md).

## 2026-12-15 · Centro de Configuración

- `/configuracion` incorpora menú lateral, acordeones, ilustraciones SVG por grupo y búsqueda de opciones autorizadas por empresa activa. Las tarjetas enlazan a los 19 destinos existentes y el historial restaura el grupo y la búsqueda. [Guía de prueba](verification/settings-ui/README.md).
- Se actualizó `cx-settings-card` con enlaces de Angular Router y un diseño adaptable. Los drawers de cada CRUD siguen dedicados a sus operaciones internas.
- Pasaron las compilaciones del frontend, la prueba de Configuración y las 13 regresiones de catálogos en Chrome. Tras recrear el frontend y reiniciar el backend, Configuración devolvió HTTP 200 y la API devolvió `ok`.

## 2026-12-15 · Sprint 2 · CRX-026

- Se incorporaron plantillas empresariales con selección parcial, vista previa, aplicación transaccional e historial paginado. La versión 1 incluye Personalización textil, Sublimación, Papelería, Producción artesanal y Configuración general. [Historia](sprints/sprint-02/CRX-026.md).
- La migración `1747000000000-AddCatalogTemplates` instala las definiciones de solo lectura. Las claves canónicas reutilizan registros entre plantillas y conservan las personalizaciones empresariales. [ADR-0006](decisions/ADR-0006-aprovisionamiento-de-plantillas.md).

- Pasaron los builds, 26 unitarias, 92 E2E de API y cuatro flujos de Chrome. Los servicios de aplicación quedaron disponibles después de aplicar la migración y recrearlos con PostgreSQL conservado.

## 2026-12-15 · Sprint 2 · CRX-025

- Se incorporó el catálogo empresarial de motivos de cancelación y devolución. Incluye observaciones configurables, filtros combinados y bloqueo de tipo para motivos referenciados. [Historia y guía manual](sprints/sprint-02/CRX-025.md).
- Se aplicó `1746000000000-AddCancellationReturnReasons`. Pasaron los builds, 26 unitarias, 85 E2E de API, ESLint de la entrega y los doce flujos de catálogos en Chrome entre la regresión y las repeticiones. Backend y frontend quedaron levantados con PostgreSQL conservado.

## 2026-12-15 · Sprint 2 · CRX-024

- Nuevo catálogo empresarial de canales de venta con búsqueda, filtros, orden por nombre y auditoría transaccional. La vista reutiliza el formulario lateral y la tabla de Catálogos. [Historia y guía manual](sprints/sprint-02/CRX-024.md).
- La migración `1745000000000-AddSalesChannels` se aplicó localmente. Los builds, 26 unitarias, 78 E2E de API y los flujos de Canales y Modalidades en Chrome pasaron. Los servicios de aplicación se recrearon conservando PostgreSQL.

## 2026-12-15 · Sprint 2 · CRX-023

- Se agregó el catálogo empresarial de modalidades de entrega con requisitos independientes, filtros y paginación en PostgreSQL. La interfaz usa el drawer de 460 px con pie fijo y confirmación de estado. [Historia y guía manual](sprints/sprint-02/CRX-023.md).
- `1744000000000-AddDeliveryMethods` incorpora `delivery_methods`. Los cinco endpoints reutilizan permisos de Catálogos y auditoría transaccional. [API](API.md#modalidades-de-entrega).
- Pasaron builds, 26 unitarias, 72 E2E, ESLint de la entrega y diez flujos de catálogos en Chrome. El backend y frontend quedaron levantados después del reinicio.

## 2026-12-15 · Sprint 2 · CRX-021 · Ajuste visual

- Se uniformaron las cuatro tarjetas de indicadores y se aplicó el formato venezolano de dos decimales en tarjetas de proveedores, historial, detalle y equivalencias. La captura manual conserva el valor decimal original. [Historia y prueba manual](sprints/sprint-02/CRX-021.md).

## 2026-12-15 · Sprint 2 · CRX-021

- Se incorporó el catálogo empresarial de tasas de cambio con registro manual, historial paginado y consultas automáticas de BCV y Binance P2P. Monedas distingue USDT como criptoactivo. [Historia](sprints/sprint-02/CRX-021.md).
- El cron de NestJS usa un horario configurable. PostgreSQL coordina las réplicas mediante un bloqueo de sesión y conserva el registro de disparos. La migración mantiene las correcciones y registra un resultado por empresa. [ADR-0004](decisions/ADR-0004-sincronizacion-de-tasas-de-cambio.md).
- Pasaron los builds, 26 pruebas unitarias, 65 E2E y nueve flujos en Chrome. La aplicación local quedó levantada tras recrear los servicios de aplicación con PostgreSQL conservado. [Verificación y pasos manuales](sprints/sprint-02/CRX-021.md#qué-probar-manualmente).

## 2026-12-15 · Sprint 2 · CRX-020

- Catálogo global con USD, EUR, VES, COP y MXN. Disponibilidad, moneda base y predeterminada independientes por empresa.
- La migración `1742000000000-AddCurrencies` conserva asociaciones deshabilitadas. La API pagina en PostgreSQL, bloquea cambios incompatibles y guarda la auditoría en la transacción.
- Configuración → Catálogos → Monedas incorpora búsqueda, indicadores, filtros, drawer y confirmaciones con los componentes compartidos. [Historia, verificación y guía manual](sprints/sprint-02/CRX-020.md).

## 2026-12-15 · Sprint 2 · CRX-019

- Se incorporó CREAT-8 en Configuración → Catálogos con búsqueda, filtro de estado, indicadores empresariales y páginas de 10, 20 o 50 registros.
- La migración `1741000000000-AddCustomizationLocations` añade unicidad empresarial para nombres y códigos. La API incorpora cinco operaciones con permisos de Catálogos y auditoría transaccional.
- Pasaron las compilaciones, 12 pruebas unitarias, 47 E2E de API y siete flujos Chromium. El entorno local quedó disponible tras reiniciar backend y frontend. [Historia y verificación](sprints/sprint-02/CRX-019.md).

## 2026-12-14 · Sprint 2 · CRX-017

- Se incorporó el catálogo CREAT-6 con 14 unidades estándar, unidades empresariales, conversiones decimales, búsqueda, filtros, paginación y drawer con vista previa.
- La migración vincula atributos Medida por UUID y conserva el texto histórico pendiente de resolver. Se añadieron seis operaciones de API con permisos y auditoría de catálogos.
- Pasaron las compilaciones, 12 unitarias, 40 E2E de API y seis flujos Chromium. La aplicación local respondió tras recrear sus servicios. [Historia](sprints/sprint-02/CRX-017.md) · [Evidencia](verification/units-ui/README.md).

## 2026-12-14 · Sprint 2 · CRX-016

- Se incorporó CREAT-5 en Configuración > Catálogos > Producción > Técnicas de personalización, con búsqueda, filtro, indicadores empresariales, paginación de 10, 20 o 50 y confirmaciones de estado.
- Se creó `personalization_techniques` y se documentaron seis operaciones REST, incluido el listado paginado de activas para futuras asociaciones. Las escrituras y la auditoría de CRX-010 comparten transacción. [Contratos](API.md#técnicas-de-personalización).
- Compilaron backend, frontend y Docker. Aprobaron 12 unitarias, 34 E2E de API y los cinco flujos Chromium de catálogos. La migración quedó aplicada en PostgreSQL local y la aplicación respondió después del reinicio. [Historia](sprints/sprint-02/CRX-016.md) · [Evidencia visual](verification/techniques-ui/README.md).

## 2026-12-14 · Sprint 2 · CRX-015

- Catálogo empresarial de colores sólidos, multicolores y estampados, accesible desde Configuración y desde los atributos de tipo Color.
- Búsqueda, filtros, indicadores globales y paginación de 10, 20 o 50 en servidor. Nuevos componentes `cx-color-picker` y `cx-color-swatch` para el HEX y la vista previa de paletas.
- Migración `1738000000000-AddProductColors`, seis operaciones en Swagger y auditoría transaccional de datos, tipo, tonos y estado.
- Builds aprobados, 12 unitarias, 27 E2E de API en PostgreSQL 17 y flujos en Chromium de Colores, Categorías, Atributos y Valores. API y frontend disponibles tras la actualización local.

## 2026-12-14 · Sprint 2 · CRX-014

- Gestión de valores de atributos de Selección con paginación independiente del selector y de la tabla, búsqueda, indicadores, filtro de estado y movimientos de orden que cruzan páginas.
- Migración `1737000000000-AddProductAttributeValues`, siete operaciones REST y auditoría transaccional. Se reutilizan los permisos de Catálogos, la clave compuesta de CRX-013 y los componentes `cx` de listado y formulario.
- Builds de backend, frontend y Docker aprobados. Pasaron 12 unitarias, 20 E2E en PostgreSQL 17 y las pruebas Chromium de Valores, Atributos y Categorías. Entorno local actualizado con frontend y API disponibles.

## 2026-12-14 · Sprint 2 · CRX-013

- Atributos adopta `docs/prototypes/attributes-management.html` como referencia para indicadores, tabla, detalle, formulario y confirmación de estados. Compilación de frontend y prueba en Chromium completadas.
- Catálogo de atributos por empresa con siete tipos, unidad para Medida, uso descriptivo o generador de variantes, y activación o desactivación.
- Migración `1736000000000-AddProductAttributes`, cuatro endpoints y auditoría transaccional. Se añadió el contrato de integridad para la gestión de valores de CRX-014.
- Atributos reutiliza `cx-action-menu`, `cx-drawer` y el patrón de listado de Creatix. Categorías y Atributos comparten estilos y validaciones de catálogo.
- Compilaron backend, frontend e imágenes Docker. Pasaron 12 pruebas unitarias y 15 E2E de API sobre PostgreSQL 17.
- Chromium aprobó Atributos y la regresión de Categorías en escritorio, tablet y móvil. CRX-013 quedó `DONE` en el backlog local.

## 2026-12-14 · Sprint 2 · CRX-012

- Categorías y subcategorías por empresa en Creatix App, con jerarquía expandible, indicadores, búsqueda, filtros, paginación y drawer.
- Migración `1735000000000-AddProductCategories` aplicada en PostgreSQL 17. Cuatro endpoints documentados en Swagger.
- Permisos de catálogos asignados a la matriz empresarial y auditoría transaccional de altas, cambios, movimientos y estados.
- `cx-action-menu` incorporado como estándar para acciones de fila. Se ajustó el dropdown cerrado y el logo del header para evitar desbordamientos móviles.
- Backend y frontend compilaron. Pasaron 12 pruebas unitarias y 9 E2E de API. Se mantuvo la advertencia de estilos del dashboard por 132 bytes.
- Verificado en Chromium con backend real en escritorio, tablet y móvil. CRX-012 quedó en `DONE` en el backlog local.
- La regla de entrega requiere reiniciar y verificar backend y frontend locales e indicar cómo probar cada tarea. CRX-012 incluye su guía de prueba manual.

## Added

- Base inicial de documentación técnica y funcional.
- Estructura de backlog y Sprint 1.
- ADR-0001 App First, SaaS Ready.
- Estados de tenant y roles de plataforma.
- Membresías usuario-tenant.
- Validación de pertenencia en login, refresh y endpoints de tenants.
- Migración `1731000000000-AddTenantMemberships`.
- Pruebas negativas iniciales de aislamiento.
- Migración aplicada sobre PostgreSQL 17.
- Login real con Cielo Print y aislamiento tenant verificados.

## Changed

- `CRX-001` y `CRX-002` quedaron en estado `DONE`.
- Añadida consulta de tenant activo.
- Añadida pantalla Mi empresa.
- Eliminado el fallback demo de autenticación.
- Configuración general editable en Mi empresa.
- Migración `1732000000000-AddTenantConfiguration`.
- Gestión de usuarios empresariales.
- Alta, cambio de rol y desactivación dentro del tenant activo.
- Matriz empresarial de roles y permisos.
- Endpoint `/api/tenants/active/permissions`.
- Corregida la navegación de Roles y permisos; ahora abre una vista independiente de Usuarios.
- Agregada pantalla Angular de matriz de roles y permisos.
- Cambio de empresa activa.
- Perfil personal editable.
- Sucursales.
- Auditoría básica.
- Migración `1734000000000-AddBranchesAndAudit`.
- Nuevo patrón visual para usuarios y configuración.
- Nuevos componentes `cx-breadcrumb`, `cx-page-header`, `cx-stat-card`, `cx-avatar`, `cx-select`, `cx-drawer`, `cx-dropdown`, `cx-table-toolbar`, `cx-table`, `cx-empty-state`, `cx-pagination` y `cx-settings-card`.
- Pantalla de usuarios alineada al prototipo aprobado.

## Fixed

- Ninguno.

## Security

- Implementada la validación inicial de membresía y aislamiento de endpoints de tenants.

