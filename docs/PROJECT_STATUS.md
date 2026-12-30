# Estado del proyecto

## Estado general

- El código, las pruebas y la documentación se versionan en `main`. [Repositorio de Creatix](https://github.com/mbarrera25/creatix-app).
- Sprint actual: 6, Proveedores, compras, gastos y costos (Olas 1, 2, 3A, 3B, 4 y 5 en `IN_REVIEW`, Jira: `en revision`; **Ola 6 implementada y verificada**, Jira `CREAT-66` pendiente de transición tras revisión).
- Ola 6 Sprint 6 implementada ([CRX-077 · Listados, dashboard y validación integral de compras](sprints/sprint-06/CRX-077.md), `CREAT-66`): dashboard `/compras/resumen` + filtros avanzados en `/compras/listado` + batería E2E integral y regresión (`18/18` suites, `38/38` pruebas).
- Ola 5 Sprint 6 en `IN_REVIEW` (Jira: `en revision`). Incorpora [CRX-075 · Rentabilidad individual por pedido](sprints/sprint-06/CRX-075.md) (`CREAT-64`) ([ADR-0027](decisions/ADR-0027-rentabilidad-individual-por-pedido.md)).
- Ola 4 Sprint 6 en `IN_REVIEW` (Jira: `en revision`). Incorpora [CRX-073 · Costos directos por pedido](sprints/sprint-06/CRX-073.md) (`CREAT-62`) y [CRX-074 · Costos indirectos y estimados](sprints/sprint-06/CRX-074.md) (`CREAT-63`) ([ADR-0026](decisions/ADR-0026-costos-directos-indirectos-y-estimados-por-pedido.md)).
- Ola 3B Sprint 6 en `IN_REVIEW` (Jira: `en revision`). Incorpora [CRX-072 · Registro de gastos empresariales](sprints/sprint-06/CRX-072.md) (`CREAT-61`) y [CRX-076 · Pagos y cuentas por pagar a proveedores](sprints/sprint-06/CRX-076.md) (`CREAT-65`) ([ADR-0025](decisions/ADR-0025-gastos-empresariales-y-cuentas-por-pagar.md)).
- Ola 3A Sprint 6 en `IN_REVIEW` (Jira: `en revision`). Incorpora [CRX-070 · Compras asociadas a pedidos](sprints/sprint-06/CRX-070.md) (`CREAT-59`) y [CRX-071 · Recepción de compras a inventario](sprints/sprint-06/CRX-071.md) (`CREAT-60`) ([ADR-0024](decisions/ADR-0024-asignacion-de-compras-a-pedidos-y-recepcion-a-inventario.md)).
- Ola 2 Sprint 6 en `IN_REVIEW` (Jira: `en revision`). Incorpora [CRX-068 · Registro de compras](sprints/sprint-06/CRX-068.md) (`CREAT-57`) y [CRX-069 · Detalle de compras y artículos libres](sprints/sprint-06/CRX-069.md) (`CREAT-58`) ([ADR-0023](decisions/ADR-0023-registro-y-detalle-de-compras.md)).
- Ola 1 Sprint 6 en `IN_REVIEW` (Jira: `en revision`). Incorpora [CRX-066 · Gestión de proveedores](sprints/sprint-06/CRX-066.md) (`CREAT-55`) y [CRX-067 · Contactos de proveedores](sprints/sprint-06/CRX-067.md) (`CREAT-56`) ([ADR-0022](decisions/ADR-0022-proveedores-y-contactos.md)).
- Sprint 5, Gestión comercial (**Olas 1 a 6 completas en `IN_REVIEW`**, Jira: `en revision`).
- Ola 6 Sprint 5 en `IN_REVIEW` (Jira: `en revision`). Incorpora [CRX-064 · Dashboard comercial](sprints/sprint-05/CRX-064.md) (`CREAT-53`) y [CRX-065 · Validación integral y regresión del Sprint 5](sprints/sprint-05/CRX-065.md) (`CREAT-54`) ([ADR-0021](decisions/ADR-0021-dashboard-comercial-y-cierre-sprint-5.md)).
- Ola 5 Sprint 5 en `IN_REVIEW` (Jira: `en revision`). Incorpora [CRX-061 · Listado y filtros de pedidos](sprints/sprint-05/CRX-061.md) (`CREAT-50`), [CRX-062 · Ficha integral del pedido y agregaciones](sprints/sprint-05/CRX-062.md) (`CREAT-51`) y [CRX-063 · Comprobante PDF no fiscal y resumen WhatsApp](sprints/sprint-05/CRX-063.md) (`CREAT-52`) ([ADR-0020](decisions/ADR-0020-listado-ficha-integral-y-comprobante-no-fiscal.md)).
- Ola 4 Sprint 5 en `IN_REVIEW` (Jira: `en revision`). Incorpora [CRX-058 · Pagos y abonos](sprints/sprint-05/CRX-058.md) (`CREAT-47`), [CRX-059 · Estados e historial](sprints/sprint-05/CRX-059.md) (`CREAT-48`) y [CRX-060 · Gestión de entregas](sprints/sprint-05/CRX-060.md) (`CREAT-49`) ([ADR-0019](decisions/ADR-0019-pagos-estados-cancelacion-y-entregas.md)).
- Ola 3 Sprint 5 en `IN_REVIEW` (Jira: `en revision`). Incorpora [CRX-056 · Personalizaciones y archivos adjuntos por pedido](sprints/sprint-05/CRX-056.md) (`CREAT-45`) y [CRX-057 · Cálculo de importes, descuentos y monedas](sprints/sprint-05/CRX-057.md) (`CREAT-46`) con múltiples personalizaciones por línea/unidad, límites dimensionales, archivos privados `ORIGINAL`/`PRINTABLE`, descuentos por línea y generales en `BigInt`, y snapshot de tasa de cambio con `ExchangeRatesService` ([ADR-0018](decisions/ADR-0018-personalizaciones-adjuntos-descuentos-y-monedas.md)).
- Ola 2 Sprint 5 en `IN_REVIEW` (Jira: `en revision`). Incorpora [CRX-054 · Modelo y creación de pedidos](sprints/sprint-05/CRX-054.md) (`CREAT-43`) y [CRX-055 · Líneas, productos, variantes y cantidades](sprints/sprint-05/CRX-055.md) (`CREAT-44`) con colaboración multiusuario, creador inmutable, responsable reasignable y soporte de direcciones de agencia de envíos (MRW, Zoom, etc.) ([ADR-0017](decisions/ADR-0017-modelo-de-pedidos-y-colaboracion-multiusuario.md)).
- Ola 1 Sprint 5 en `IN_REVIEW` (Jira: `en revision`). Incorpora [CRX-051 · Clientes](sprints/sprint-05/CRX-051.md) (`CREAT-40`), [CRX-052 · Direcciones y contactos](sprints/sprint-05/CRX-052.md) (`CREAT-41`) y [CRX-053 · Campañas comerciales](sprints/sprint-05/CRX-053.md) (`CREAT-42`) ([ADR-0016](decisions/ADR-0016-gestion-comercial-clientes-y-campanas.md)).
- Sprint 4, Inventario MVP (Olas 1–4 en `IN_REVIEW`).
- Ola 1 Sprint 4 en `IN_REVIEW`. [CRX-037 · Almacenes por sucursal](sprints/sprint-04/CRX-037.md).
- Ola 2 Sprint 4 en `IN_REVIEW`. Incorpora [CRX-038 · Ubicaciones internas](sprints/sprint-04/CRX-038.md) y [CRX-039 · Modelo de existencias por variante](sprints/sprint-04/CRX-039.md).
- Ola 3 Sprint 4 en `IN_REVIEW`. Incorpora [CRX-040 · Motor de movimientos de inventario](sprints/sprint-04/CRX-040.md) y congela el contrato transaccional para Ola 4 y Ola 5 ([ADR-0014](decisions/ADR-0014-motor-de-movimientos-de-inventario.md)).
- Ola 4 Sprint 4 (MVP simplificado) en `IN_REVIEW`. Incorpora [CRX-041 · Inventario inicial](sprints/sprint-04/CRX-041.md), [CRX-042 · Ajustes](sprints/sprint-04/CRX-042.md), [CRX-044 · Consumos](sprints/sprint-04/CRX-044.md), [CRX-047 · Kardex](sprints/sprint-04/CRX-047.md) y [CRX-048 · Existencias](sprints/sprint-04/CRX-048.md) ([ADR-0015](decisions/ADR-0015-operaciones-mvp-de-inventario-ola-4.md)). Excluidas al backlog post-MVP: `CREAT-32` (Transferencias), `CREAT-34` (Reservas), `CREAT-35` (Existencias mínimas y alertas) y `CREAT-38` (Conteo físico avanzado).
- Historia completada en Sprint 2 [CRX-012 · Gestión de categorías y subcategorías](sprints/sprint-02/CRX-012.md).
- Historia completada en Sprint 2 [CRX-013 · Gestión de atributos dinámicos](sprints/sprint-02/CRX-013.md).
- Historia completada en Sprint 2 [CRX-014 · Gestión de valores de atributos](sprints/sprint-02/CRX-014.md).
- Historia completada en Sprint 2 [CRX-015 · Gestión de colores](sprints/sprint-02/CRX-015.md).
- Ola 1 en `IN_REVIEW`. [CRX-027 · Productos y modalidades de operación](sprints/sprint-03/CRX-027.md).
- Ola 2 en `IN_REVIEW`. Incorpora [Atributos](sprints/sprint-03/CRX-028.md), [Personalización](sprints/sprint-03/CRX-031.md) y [Unidades](sprints/sprint-03/CRX-034.md) en la ficha. Las próximas dependencias se consultan en el [mapa de Sprint 3](prompts/sprint-03/README.md).
- Ola 3 en `IN_REVIEW`. Incorpora [Variantes](sprints/sprint-03/CRX-029.md) y [Dimensiones](sprints/sprint-03/CRX-032.md) en la misma ficha.
- Ola 4 en `IN_REVIEW`. Incorpora [SKU y códigos](sprints/sprint-03/CRX-030.md), [Imágenes](sprints/sprint-03/CRX-033.md) y [Componentes](sprints/sprint-03/CRX-035.md).
- Ola 5 en `IN_REVIEW`. Integra las secciones de la ficha y su historial paginado con los permisos de CRX-010. [CRX-036 · Ficha integral](sprints/sprint-03/CRX-036.md).
- Estado del backlog local `DONE` para CRX-001 a CRX-017, CRX-019 a CRX-021 y CRX-023 a CRX-026.

## Implementado

### Frontend

- Configuración centralizada de entorno en `front/src/environments/environment.ts` y `front/src/environments/environment.development.ts` (`apiUrl: 'http://localhost:3000/api'`), con `fileReplacements` en `front/angular.json` y todos los servicios de `front/src/app/core/services/` más los llamados directos en `AuditComponent` y `BranchesComponent` apuntando a `environment.apiUrl`.
- El componente compartido `cx-table` y los estilos globales de tablas aseguran ancho `100%`, altura vertical fija (`420px`) con scroll interno y encabezados `sticky` en todas las tablas de la aplicación, incluyendo `/compras/gastos`, `/compras/cuentas-por-pagar`, `/pedidos/:id` (Costos) y `/roles-permisos`.
- El breadcrumb compartido muestra la ruta completa en escritorio y **Volver a [nivel padre]** en móvil. En las pestañas de la ficha, el nombre del producto abre General. [Sistema de diseño](DESIGN_SYSTEM.md#ruta-de-navegación).
- Configuración → Catálogos → Productos abre `/productos` con listado, filtros de servidor, drawer de alta y edición y ficha General en pantalla completa.
- La ficha de producto permite configurar atributos y valores, pares de ubicación y técnica y unidades alternativas. Las tres pestañas usan el mismo listado paginado y formulario lateral.
- Variantes permite creación manual y selección parcial de combinaciones. Dimensiones muestra y edita límites de ancho y alto para una asociación de personalización.
- La ficha permite editar o generar SKU por variante, gestionar la galería de producto y variante y configurar componentes de kits comerciales. Las pestañas nuevas usan rutas propias y el selector de secciones mantiene visible la activa en pantallas estrechas.
- Historial presenta evento, responsable y fecha con búsqueda y filtro por sección. Componentes se muestra para kits y para productos con composición histórica.

- Login con formulario reactivo.
- Guard de autenticación.
- Dashboard comercial real en `/dashboard` conectado a `GET /api/tenants/active/orders/dashboard` (ventas y cobros separados por moneda, carga por responsable, estado de producción, alertas, pedidos y cobros recientes).
- Rutas protegidas para Inicio, Pedidos, Producción, Inventario, Ventas y Reportes.
- Layout principal con navegación inferior flotante.
- Biblioteca inicial de componentes `cx`.
- Refactor visual de usuarios basado en `docs/prototypes/users-management.html`.
- Centro de Configuración con ocho grupos, búsqueda por permisos de la empresa activa, tarjetas enlazadas a 20 accesos existentes y acordeones en pantallas pequeñas. [Guía y rutas](verification/settings-ui/README.md).
- Header compacto con perfil desplegable y navegación inferior de 7 opciones.
- Configuración → Catálogos de productos → Categorías y subcategorías con indicadores, tabla jerárquica, filtros y `cx-drawer`.
- `cx-action-menu` compartido sobre `cx-dropdown` en modo flotante.
- Configuración → Catálogos de productos → Atributos y valores con listado paginado, filtros, drawer de detalle y edición, y confirmación de estado. [Referencia visual](prototypes/attributes-management.html).
- Valores de atributos con acceso contextual, selector de atributos y tabla de valores paginados de forma independiente. [Referencia visual](prototypes/attribute-values-management.html).
- Configuración → Catálogos de productos → Colores con muestras, selector HEX y paginación de 10, 20 o 50 registros. [Referencia visual](prototypes/colors-management.html).
- Configuración → Personalización → Técnicas de personalización con búsqueda, filtro de estado, indicadores, formulario lateral y confirmación. [Referencia visual](prototypes/techniques-management.html).
- Configuración → Catálogos de productos → Unidades de medida con filtros de magnitud, origen y estado, equivalencias, formulario lateral y selector integrado en Atributos. [Referencia visual](prototypes/units-management.html).
- Configuración → Personalización → Ubicaciones de personalización con búsqueda, filtro de estado, indicadores globales, paginación de servidor y confirmaciones.

- Configuración → Finanzas → Monedas con disponibilidad por empresa, búsqueda, filtros, indicadores y drawer de preferencias. [Historia](sprints/sprint-02/CRX-020.md).
- Configuración → Finanzas → Tasas de cambio con historial empresarial, registro manual, filtros y sincronización. Sus indicadores tienen dimensiones uniformes por fila y la vista presenta las tasas con dos decimales en formato venezolano. [Historia](sprints/sprint-02/CRX-021.md).
- Configuración → Comercial → Modalidades de entrega con requisitos configurables, filtros, paginación de servidor y formulario lateral con pie fijo. [Historia](sprints/sprint-02/CRX-023.md).
- Configuración → Comercial → Canales de venta con búsqueda, estado, orden por nombre y paginación en servidor. [Historia](sprints/sprint-02/CRX-024.md).
- Configuración → Comercial → Motivos de cancelación y devolución con filtros combinados, observaciones configurables y bloqueo visible del tipo. [Historia](sprints/sprint-02/CRX-025.md).

- Configuración → Plantillas empresariales → Inicialización de catálogos empresariales con cinco actividades, selección por catálogo, vista previa, confirmación e historial paginado. [Historia](sprints/sprint-02/CRX-026.md).

### Backend

- El módulo de Productos registra catálogo por empresa, variante interna, validación de categoría y unidad base, unicidad de código y auditoría transaccional. [ADR-0007](decisions/ADR-0007-identidad-de-productos-y-variantes.md).
- Productos consulta y guarda configuraciones por tenant y producto. Conserva los vínculos históricos y calcula las pruebas de equivalencia con aritmética decimal exacta. [ADR-0008](decisions/ADR-0008-configuracion-de-productos.md).
- PostgreSQL conserva la combinación única y las elecciones de cada variante, además de los límites decimales en la asociación de personalización. [ADR-0009](decisions/ADR-0009-variantes-y-dimensiones.md).
- La API de Productos conserva reservas de identificadores, sirve imágenes WebP de catálogo bajo autorización y guarda componentes por tenant con referencias a producto, variante y equivalencia de Consumo. Las tres funcionalidades registran la auditoría en la transacción. [ADR-0010](decisions/ADR-0010-identificadores-imagenes-y-componentes.md).

- API NestJS con prefijo `/api` y CORS configurable mediante `CORS_ORIGIN` (lista separada por comas, por defecto `http://localhost:4200`, con `credentials: true` y métodos `GET, POST, PUT, PATCH, DELETE, OPTIONS`).
- El backend programa tasas mediante `@nestjs/schedule` y coordina la actualización con un bloqueo de sesión PostgreSQL. [ADR-0004](decisions/ADR-0004-sincronizacion-de-tasas-de-cambio.md).
- Swagger.
- Login, refresh y logout.
- JWT y refresh tokens.
- Entidades Tenant, User y RefreshToken.
- Migración inicial.
- Seed de Cielo Print y usuario demo.
- Docker Compose con PostgreSQL 17.
- Estados y roles SaaS en entidades.
- Membresías usuario-tenant.
- Validación de membresía al login y renovación.
- Endpoints de tenants limitados a membresías autorizadas.
- Prueba negativa de acceso cruzado entre tenants.
- Consulta de empresa activa.
- Pantalla Mi empresa.
- Edición de configuración empresarial para OWNER y ADMIN.
- Gestión de usuarios empresariales.
- Matriz empresarial de roles y permisos.
- Cambio de empresa activa.
- Perfil personal.
- Sucursales.
- Auditoría básica.
- Catálogo de categorías por empresa con jerarquía de dos niveles, validación de duplicados, activación, desactivación y auditoría transaccional.
- Permisos empresariales `CATALOGS_VIEW` y `CATALOGS_MANAGE`.
- Catálogo de atributos por empresa con siete tipos, unidad para Medida, indicador de variantes y auditoría.
- Catálogo de unidades con 14 estándar compartidas y unidades empresariales, conversiones exactas y protección de referencias por UUID desde atributos Medida.
- Valores de Selección por empresa con búsquedas, filtros, orden, activación y desactivación con auditoría transaccional.
- Catálogo empresarial de colores sólidos, multicolores y estampados con permiso y auditoría de Catálogos. Los listados se filtran y paginan en PostgreSQL.
- Catálogo empresarial de técnicas con unicidad por nombre y código, paginación en PostgreSQL, detalle, listado de activas y auditoría de altas, edición y estados.
- Catálogo empresarial de ubicaciones con unicidad por nombre y código, detalle por UUID, paginación en PostgreSQL y auditoría transaccional.
- Catálogo empresarial de modalidades de entrega con cuatro requisitos independientes, unicidad por nombre y código y cambios auditados en la transacción.
- Catálogo empresarial de canales de venta con identidad por UUID, unicidad normalizada y auditoría transaccional.
- Catálogo empresarial de motivos con unicidad por tipo, protección de la clasificación histórica y auditoría transaccional.

- Monedas globales de solo lectura y configuración empresarial con integridad en PostgreSQL, auditoría de CRX-010 y validación financiera extensible.

- Plantillas globales versionadas, aprovisionamiento por empresa con vínculos canónicos, conservación de registros personalizados y auditoría transaccional. [ADR-0006](decisions/ADR-0006-aprovisionamiento-de-plantillas.md).

## Parcialmente implementado

- Autenticación: API real sin fallback demo.
- Gestión de tenants: existe creación básica, listado, consulta y seed.
- Multi-tenancy: existe membresía y autorización básica; faltan permisos granulares completos.

## Pendiente

- Gestión operativa de activación/suspensión mediante UI.
- Permisos personalizables por operación.
- Asociar modalidades de entrega en Pedidos y conservar los requisitos aplicados en cada operación histórica. [Reglas de negocio](BUSINESS_RULES.md#modalidades-de-entrega).
- Asociar canales activos a futuras cotizaciones y pedidos y conservar el UUID para reportes históricos. [Reglas de negocio](BUSINESS_RULES.md#canales-de-venta).
- Integrar los motivos en las futuras cancelaciones y devoluciones, con referencia empresarial por tipo y validación de observaciones. [ADR-0005](decisions/ADR-0005-proteccion-del-tipo-de-motivo.md).

- Integrar las consultas de operaciones y obligaciones en el primer módulo financiero. [ADR-0003](decisions/ADR-0003-configuracion-monetaria-empresarial.md).

## Verificación

Cada entrega deja backend y frontend reiniciados en el entorno local, con comprobación de disponibilidad y pasos de prueba manual. [Regla de entrega](../AGENTS.md) · [Prueba manual de categorías](sprints/sprint-02/CRX-012.md#qué-probar-manualmente).

### Sprint 5

- Ola 2 (`CREAT-43`, `CREAT-44`) + ajustes de revisión Ola 1 (estilos de formularios, detalle de campaña en `cx-drawer` bajo demanda y direcciones de agencias de envíos MRW/Zoom/etc.). Migraciones `1765000000000-AddCommercialOrders` y `1766000000000-AddClientAddressAgencyFields` probadas en `run`, `revert` y reaplicación en PostgreSQL 17. Compilaron NestJS (`nest build`), Angular (`ng build`) y ambas imágenes Docker (`back` y `front`), conservando PostgreSQL. Pasaron ESLint sin errores, 39 pruebas unitarias (10 suites) y las suites E2E `commercial-wave-1.e2e-spec.ts` + `commercial-wave-2.e2e-spec.ts` (4/4 en PostgreSQL 17, incluyendo colaboración multiusuario, reasignación autorizada/no autorizada, creador inmutable, desactivación histórica, existencias y aislamiento multi-tenant). [ADR-0017](decisions/ADR-0017-modelo-de-pedidos-y-colaboracion-multiusuario.md).
- Ola 1 (`CREAT-40`, `CREAT-41`, `CREAT-42`). Migraciones `1763000000000-AddClientsAndContacts` y `1764000000000-AddCampaigns` probadas en `run`, `revert` y reaplicación en PostgreSQL 17. Compilaron NestJS (`nest build`), Angular (`ng build`) y ambas imágenes Docker (`back` y `front`), manteniendo PostgreSQL y sus datos intactos. Pasaron ESLint sin errores, 37 pruebas unitarias (9 suites) y la suite E2E `commercial-wave-1.e2e-spec.ts` (3/3 en PostgreSQL 17, incluyendo aislamiento multi-tenant, homónimos, principal opcional, snapshot de entrega, fechas de campaña y permisos). `/api/health` devolvió `ok` y `/clientes`, `/campanas` y `/ventas` respondieron HTTP 200. [ADR-0016](decisions/ADR-0016-gestion-comercial-clientes-y-campanas.md).

### Sprint 4

- Ola 4 MVP (`CREAT-30`, `CREAT-31`, `CREAT-33`, `CREAT-36`, `CREAT-37`). Migración `1762000000000-AddInventoryOperationsMetadata` probada en `run`, `revert` y reaplicación en PostgreSQL 17. Compilaron NestJS (`nest build`) y las imágenes Docker de backend y frontend (Angular producción con las advertencias de budget de estilos existentes y ~11 B en estilos de inventario). Pasaron ESLint sin errores, 34 pruebas unitarias (8 suites) y 5 suites E2E de Inventario (17 pruebas) en PostgreSQL 17. Docker recreó `back` y `front` conservando `postgres`; `/api/health` devolvió `ok` y las rutas `/inventario/*` devolvieron HTTP 200. [ADR-0015](decisions/ADR-0015-operaciones-mvp-de-inventario-ola-4.md).

### Sprint 3

- Ola 5. Pasaron los builds de NestJS, Angular y Docker, 26 pruebas unitarias, 125 E2E de API en PostgreSQL 17, la ficha integral en Chrome a 1440, 768 y 390 px y las cuatro regresiones de Productos. La migración se revirtió y reaplicó con datos históricos en la base aislada. Docker recreó backend y frontend con el PostgreSQL original. `/productos` respondió HTTP 200 y `/api/health` devolvió `ok`. Sigue abierta TD-004. [Resultados y guía manual](sprints/sprint-03/CRX-036.md).

- Ola 4. Compilaron NestJS, Angular y las dos imágenes Docker. Pasaron `npm test -- --runInBand` (26 pruebas), `npm run test:e2e -- --runInBand` (121 pruebas, 13 de Ola 4) y ESLint de los archivos nuevos de backend y del registro del módulo. Una repetición de API durante los builds agotó el tiempo de espera en dos suites. La verificación final con `npm run test:e2e -- --runInBand --testTimeout=20000` pasó las 121 pruebas de las 20 suites. Las tres migraciones se aplicaron, revirtieron y reaplicaron en PostgreSQL 17 aislado y figuran instaladas en el entorno local.
- Chrome verificó SKU y códigos, carga y edición de imágenes, acceso de solo lectura, alta de componentes y rutas directas a 1440, 768 y 390 px con `front/test/product-wave-4.browser.cjs`. Pasaron las regresiones de Productos, configuración de producto y Variantes y Dimensiones. Docker recreó `back` y `front` y conservó el contenedor y volumen de PostgreSQL. `/productos` devolvió HTTP 200, `/api/health` devolvió `ok` y Swagger publicó las rutas de la ola. Sigue abierta TD-004 con 132 bytes de exceso en los estilos del dashboard.

- Estándar visual de breadcrumbs. Angular compiló localmente y en Docker. Pasaron los 17 flujos de Chrome, incluidos estilos, navegación por teclado, historial, niveles padres y la vista móvil de nombres largos a 320 px. Se reconstruyó el frontend y se reinició el backend con su imagen vigente. Productos respondió HTTP 200 y `/api/health` devolvió `ok`. Sigue abierta TD-004. [Sistema de diseño](DESIGN_SYSTEM.md#ruta-de-navegación).

- Ajuste de breadcrumbs. Chrome verificó el regreso desde Variantes a General, Productos y Configuración, el historial sin recarga y el acceso directo al grupo Finanzas. Pasaron también los flujos de Variantes y Dimensiones y de Valores de atributos. Se reconstruyó el frontend, se reinició el backend y se conservó PostgreSQL. El frontend respondió HTTP 200 y la API devolvió `ok`.

- Ola 3. Compilaron NestJS, Angular y Docker. Pasaron 26 pruebas unitarias, 108 E2E de API (cinco de Ola 3), ESLint del backend de la entrega y el flujo de Chrome en escritorio, tablet y móvil. Pasaron las regresiones de Productos y Ola 2. Las dos migraciones se aplicaron, revirtieron y reaplicaron en la base de verificación. Docker instaló las migraciones y recreó backend y frontend, con el PostgreSQL original. El frontend devolvió HTTP 200 y la API devolvió `ok`. Sigue abierta TD-004.

- Ola 2. Pasaron los builds de NestJS, Angular y Docker, 26 pruebas unitarias, 103 E2E de API (seis de Ola 2) y ESLint de los archivos nuevos del backend. Chrome verificó las tres pestañas a 1440, 768 y 390 px y pasó la regresión de Productos. Las tres migraciones se aplicaron, revirtieron y reaplicaron en la base de verificación y quedaron instaladas en Docker local. Tras recrear ambos servicios, `/productos` respondió HTTP 200 y `/api/health` devolvió `ok`. PostgreSQL conservó su contenedor y datos. Sigue abierta TD-004.

- CRX-027. Compilaron NestJS, Angular y Docker. Pasaron 26 pruebas unitarias, 97 E2E de API y el flujo de Productos en Chrome en escritorio, tablet y móvil. Docker aplicó la migración al recrear backend y frontend y conservó PostgreSQL. El frontend devolvió HTTP 200 y la API devolvió `ok`. [Resultados y guía manual](sprints/sprint-03/CRX-027.md).

### Sprint 2

- CRX-026. Compilaron NestJS, Angular y Docker. Pasaron 26 unitarias, 92 E2E de API, ESLint de las fuentes nuevas y cuatro flujos de catálogos en Chrome. Plantillas se verificó en escritorio, tablet y móvil. La migración pasó aplicación, reversión y reaplicación en PostgreSQL aislado y se aplicó localmente. El frontend devolvió HTTP 200 y la API devolvió `ok` tras el reinicio. [Guía manual](sprints/sprint-02/CRX-026.md).

- CRX-025. Compilaron NestJS, Angular y Docker. Pasaron 26 unitarias, 85 E2E de API y los doce flujos de catálogos en Chrome entre la regresión y las repeticiones. Motivos se verificó en escritorio, tablet y móvil. La migración pasó aplicación, reversión y reaplicación en PostgreSQL aislado y se aplicó localmente. El frontend respondió HTTP 200, la API devolvió `ok` y se conservó PostgreSQL. [Guía manual](sprints/sprint-02/CRX-025.md).

- CRX-024. Compilaron NestJS, Angular y Docker. Pasaron 26 unitarias, 78 E2E de API y los flujos de Canales y Modalidades en Chrome. La migración pasó reversión y reaplicación en PostgreSQL aislado y se aplicó localmente. Tras recrear los servicios de aplicación, el frontend devolvió HTTP 200 y la API `ok`. [Guía manual](sprints/sprint-02/CRX-024.md).

- CRX-023. Compilaron NestJS, Angular y Docker. Pasaron 26 unitarias, 72 E2E de API y diez flujos de catálogos en Chrome. Modalidades se verificó con API real en escritorio, tablet y móvil. La migración se aplicó, revirtió y reaplicó en PostgreSQL aislado y se aplicó en Docker local. Los servicios se reiniciaron y el frontend devolvió HTTP 200 y la API `ok`. [Historia y prueba manual](sprints/sprint-02/CRX-023.md).

- CRX-020. Compilaron NestJS, Angular y las imágenes Docker. Pasaron 12 unitarias y 56 E2E de API sobre PostgreSQL 17, incluidas nueve de Monedas. Pasaron ocho flujos de Chromium, incluido Monedas con API real en escritorio, tablet y móvil. Se verificaron la reversión y reaplicación en la base aislada, la migración local, HTTP 200 del frontend y `ok` de `/api/health`. [Resultados y guía manual](sprints/sprint-02/CRX-020.md).

- CRX-019. Compilaron backend, frontend e imágenes Docker. Pasaron 12 unitarias, 47 E2E de API y siete flujos Chromium. La migración se aplicó en local y se revirtió y reaplicó en PostgreSQL aislado. Tras reiniciar los servicios de aplicación, el frontend respondió HTTP 200 y `/api/health` devolvió `ok`. La revisión ESLint de la entrega pasó y la revisión general mantiene TD-006. [Guía manual y resultados](sprints/sprint-02/CRX-019.md).

- CRX-017. Compilaron backend, frontend e imágenes Docker. Pasaron 12 unitarias, 40 E2E de API y seis flujos Chromium. La migración se aplicó localmente y su reversión y reaplicación pasaron en la base aislada. Tras recrear backend y frontend, la ruta devolvió HTTP 200, `/api/health` devolvió `ok` y Swagger mostró seis operaciones. [Historia y verificación](sprints/sprint-02/CRX-017.md) · [Capturas](verification/units-ui/README.md).

- CRX-016. Compilaron backend, frontend e imágenes Docker. Pasaron 12 unitarias y 34 E2E de API sobre PostgreSQL 17, incluidas 7 de Técnicas. Chromium aprobó los cinco flujos de catálogos del Sprint 2. [Capturas y reproducción](verification/techniques-ui/README.md).
- La migración de Técnicas se aplicó en Docker local y pasó la reversión y reaplicación en la base aislada. Se recrearon backend y frontend. Swagger publicó seis operaciones, la ruta del frontend devolvió HTTP 200 y `/api/health` respondió `ok`. La advertencia de 132 bytes del dashboard sigue registrada como TD-004. [Historia y guía manual](sprints/sprint-02/CRX-016.md).

- CRX-015. Compilaron NestJS, Angular y las imágenes Docker. Pasaron 12 unitarias y 27 E2E en PostgreSQL 17, incluidas 7 de Colores. Swagger publicó las seis operaciones. Se aplicó la migración en la base aislada y la local, se levantaron los servicios de aplicación, el frontend devolvió HTTP 200 y `/api/health` respondió `ok`.
- Chromium verificó Colores, Categorías, Atributos y Valores de atributos en escritorio, tablet y móvil. [Evidencia de Colores](verification/colors-ui/README.md).

- CRX-014. Compilaron NestJS, Angular y las imágenes de Docker. Pasaron 12 pruebas unitarias y 20 E2E de API en PostgreSQL 17, incluidas 5 de valores. La migración quedó aplicada en la base aislada y en el entorno local. Swagger publicó las siete operaciones. El frontend respondió HTTP 200 y `/api/health` devolvió `ok` tras recrear los servicios de aplicación.
- Chromium verificó CRX-014 y las regresiones de Atributos y Categorías en escritorio, tablet y móvil. [Evidencias y reproducción](verification/attribute-values-ui/README.md).

- Ajuste visual CRX-013. Compiló el frontend con la advertencia existente del dashboard. Chromium verificó el detalle, el interruptor de variantes, la confirmación centrada y los filtros móviles. La API y la pantalla respondieron tras el reinicio.
- CRX-013. Compilaron backend, frontend e imágenes Docker. Pasaron 12 pruebas unitarias y 15 E2E de API sobre PostgreSQL 17, incluidas 6 de atributos.
- Se aplicó `1736000000000-AddProductAttributes` en la base aislada de verificación y en Docker local. Swagger publicó los cuatro endpoints y el entorno respondió después de recrear backend y frontend.
- Chromium aprobó Atributos y la regresión de Categorías en escritorio, tablet y móvil.

- Backend build aprobado. Pruebas unitarias, 5 suites y 12 pruebas aprobadas. Pruebas E2E de API, 2 suites y 9 pruebas aprobadas en PostgreSQL 17.
- Frontend build aprobado con la advertencia existente del dashboard, 132 bytes sobre el límite de estilos.
- Migración `1735000000000-AddProductCategories` aplicada tanto en la base aislada de verificación como en el PostgreSQL 17 local de Docker Compose.
- Swagger publicó los cuatro endpoints del catálogo. La API local respondió en `/api/health`.
- Chromium pasó el flujo de categorías en 1440 × 1000, 768 × 1024 y 390 × 844, con login real y datos temporales. [Capturas y prueba](verification/categories-ui/README.md).

### Sprint 1

- Backend build: pasó.
- Backend tests: 5 suites y 12 pruebas pasaron.
- Frontend build: pasó con advertencia: `dashboard.component.ts` excede el budget de componentes por 132 bytes.
- Migración `1731000000000-AddTenantMemberships`: aplicada sobre PostgreSQL 17.
- Docker: API, frontend y PostgreSQL levantados y saludables.
- Login real con Cielo Print: pasó.
- Acceso entre tenants sin membresía: pasó con HTTP 401.
- Migración `1732000000000-AddTenantConfiguration`: aplicada sobre PostgreSQL 17.
- Actualización real de configuración empresarial: pasó.
- Migración `1734000000000-AddBranchesAndAudit`: aplicada.
- Cambio de tenant, perfil, sucursal y auditoría probados.
- Refactor visual de usuarios y configuración probado en navegador.
- Capturas desktop, tablet y móvil guardadas en `docs/verification/users-ui/`.
- Roles y permisos dispone de una ruta independiente en `/roles-permisos`.

