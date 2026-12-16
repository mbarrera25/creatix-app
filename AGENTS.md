# AGENTS.md

## Propósito

Este archivo establece las instrucciones permanentes para todos los agentes que trabajen sobre Creatix.

## Antes de comenzar cualquier tarea

1. Leer `AGENTS.md`.
2. Leer `docs/PROJECT_CONTEXT.md`.
3. Leer `docs/PROJECT_STATUS.md`.
4. Leer `docs/SESSION_CONTEXT.md`.
5. Consultar `docs/ARCHITECTURE.md` y `docs/DEVELOPMENT_RULES.md`.
6. Consultar la historia de usuario correspondiente.
7. Revisar los acuerdos y decisiones arquitectónicas aplicables.
8. Inspeccionar el código relacionado antes de cambiarlo.
9. Identificar dependencias y funcionalidad existente.
10. Evitar duplicar implementaciones.

## Durante el desarrollo

- Respetar la arquitectura existente y el monolito modular.
- Mantener las convenciones de nombres, carpetas y tipos existentes.
- Reutilizar servicios, utilidades y componentes existentes.
- No modificar funcionalidades ajenas a la tarea sin justificación.
- No introducir tecnologías innecesarias.
- No cambiar decisiones aprobadas sin registrar el motivo y solicitar aprobación.
- Mantener el aislamiento multi-tenant en backend y frontend.
- No usar datos hardcodeados para funcionalidades reales.
- No añadir secretos al código o a la documentación.
- Mantener la identidad visual de Creatix.
- Implementar las pruebas correspondientes.
- No marcar una historia como DONE por la sola existencia de archivos.

## Después de finalizar cualquier tarea

Actualizar la documentación afectada. Como mínimo:

- `docs/PROJECT_STATUS.md`
- `docs/SESSION_CONTEXT.md`
- `docs/CHANGELOG.md`
- Estado de la historia de usuario
- ADR nuevos o modificados
- Reglas de negocio nuevas o modificadas
- Cambios de base de datos
- Endpoints nuevos o modificados
- Componentes reutilizables creados
- Deuda técnica identificada
- Resultados reales de compilación y pruebas

Una tarea no está finalizada si su documentación está desactualizada. No afirmar que una prueba pasó si no fue ejecutada.

### Reinicio local y entrega para pruebas

- Antes de entregar cada tarea, reiniciar el backend y el frontend del entorno local de Creatix. En Docker Compose, reconstruir y recrear los servicios cuyas imágenes cambiaron y reiniciar los demás servicios de aplicación con su imagen vigente. Conservar PostgreSQL y sus datos.
- Después del reinicio, comprobar que el frontend y el endpoint `/api/health` respondan. Dejar la aplicación levantada e indicar el resultado real en la entrega.
- Incluir en la entrega la URL o ruta exacta, los requisitos previos como el rol o la empresa cuando apliquen, los pasos de prueba manual y el resultado esperado de cada paso. Registrar la guía en la historia si la tarea tiene una asociada.

## Referencia visual permanente

- El prototipo aprobado de Creatix App es `docs/prototypes/users-management.html`.
- La referencia de la vista principal de Configuración es `docs/prototypes/configuracion-creatix-v2.html`. `/configuracion` funciona como centro de navegación, con grupos en un menú lateral o en acordeones y una búsqueda de las opciones autorizadas.
- Las tarjetas de Configuración abren rutas completas con Angular Router. Reservar `cx-drawer` para operaciones internas de cada funcionalidad, como alta, edición, detalle y preferencias.
- La referencia específica de Atributos es `docs/prototypes/attributes-management.html`.
- La referencia específica de Valores de atributos es `docs/prototypes/attribute-values-management.html`.
- La referencia específica de Colores es `docs/prototypes/colors-management.html`.
- La referencia específica de Técnicas de personalización es `docs/prototypes/techniques-management.html`.
- La referencia específica de Unidades de medida es `docs/prototypes/units-management.html`.
- La referencia específica de Monedas es `docs/prototypes/currencies-management-drawer.html`.
- La referencia específica de Tasas de cambio es `docs/prototypes/exchange-rates-management.html`.
- La referencia específica de Modalidades de entrega es `docs/prototypes/delivery-methods-management.html`.
- La referencia específica de Canales de venta es `docs/prototypes/sales-channels-management.html`.
- La referencia específica de Motivos de cancelación y devolución es `docs/prototypes/cancellation-return-reasons-management.html`.
- Los CRUD empresariales deben seguir el patrón de página con breadcrumb, encabezado, indicadores, toolbar, tabla, paginación, estados vacíos y drawer.
- Usar `cx-breadcrumb` para la navegación contextual. En escritorio, iniciar con Inicio y su icono de casa, enlazar los niveles anteriores por Angular Router y marcar la página actual con `aria-current="page"`. A 680 px o menos, mostrar **Volver a [nivel padre]** con un área táctil de al menos 44 px. El componente concentra colores, espaciado, iconos y foco. [Sistema de diseño](docs/DESIGN_SYSTEM.md#ruta-de-navegación).
- El patrón de navegación aprobado usa el header compacto y el menú inferior flotante de 7 opciones.
- Los componentes visuales compartidos viven en `libs/components`; no duplicar equivalentes dentro de las páginas.
- Las pantallas reales deben consumir backend; no usar datos ficticios en producción.
- Verificar desktop, tablet y móvil. El menú inferior debe conservar una reserva inferior suficiente para no ocultar contenido.

## Catálogos maestros

- Reutilizar `CATALOGS_VIEW`, `CATALOGS_MANAGE` y la auditoría de CRX-010 con el tenant activo. Guardar la mutación y los eventos en la misma transacción.
- Utilizar `cx-action-menu` y `cx-drawer` en los CRUD de catálogos. Desactivar registros conserva las referencias históricas.
- Usar UUID de unidades activas al crear asociaciones de Medida. Las unidades estándar son globales y de solo lectura en Creatix App. Conservar los factores como decimales.
- Los datos ISO de Monedas son globales y de solo lectura en Creatix App. Las preferencias apuntan a monedas habilitadas de la empresa. Los módulos financieros deben registrar sus verificadores y coordinar sus escrituras con el bloqueo empresarial de CRX-020.
- Identificar los criptoactivos con `kind=CRYPTO` en el catálogo compartido de Monedas.
- Reutilizar `ExchangeRatesService` para resolver tasas con fuente, método e instante explícitos. Conservar los UUID de las revisiones aplicadas en las operaciones futuras.
- Registrar las tareas programadas con el `ScheduleModule` del backend principal. Coordinar la sincronización de tasas con el bloqueo de sesión y el registro de disparos de CRX-021. Abrir la transacción de persistencia después de las solicitudes HTTPS.
- Para nuevas asociaciones de pedidos, validar que la modalidad de entrega pertenece al tenant activo y sigue activa. Conservar el UUID y los requisitos aplicados en cada pedido histórico.
- Validar que el canal de venta esté activo y pertenezca al tenant al asociarlo por UUID a nuevas cotizaciones y pedidos. Conservar la referencia de las operaciones históricas.
- En Cancelaciones y Devoluciones, validar el tenant, el estado activo y el tipo del motivo. Registrar su uso y la operación en la misma transacción. Exigir observaciones no vacías en frontend y backend cuando `requiresObservations` esté habilitado. [ADR-0005](docs/decisions/ADR-0005-proteccion-del-tipo-de-motivo.md).

## Plantillas empresariales

- Usar `docs/prototypes/catalog-templates-management.html` como referencia de Plantillas empresariales.
- Publicar revisiones por migración y conservar las claves canónicas compartidas. Reutilizar las validaciones y el bloqueo empresarial de Catálogos. Preservar los destinos vinculados y registrar el resultado de cada ejecución con CRX-010. [ADR-0006](docs/decisions/ADR-0006-aprovisionamiento-de-plantillas.md).

## Productos

- Usar la sección del ticket en `docs/prototypes/productos.html` y el [mapa de Sprint 3](docs/prompts/sprint-03/README.md).
- Preservar el UUID de producto y variante interna, usar claves compuestas por tenant en nuevas referencias y comprobar maestros activos en nuevas asociaciones. Extender la ficha mediante rutas hijas de `/productos/:id`. [ADR-0007](docs/decisions/ADR-0007-identidad-de-productos-y-variantes.md).
- Reutilizar las asociaciones y UUID de Ola 2 al extender variantes, dimensiones y componentes. Para nuevas operaciones validar maestros y asociaciones activos y conservar el factor decimal aplicado a la operación. [ADR-0008](docs/decisions/ADR-0008-configuracion-de-productos.md).
- Conservar las combinaciones de variantes y sus UUID incluso al regresar al modo simple. Para dimensiones, editar la asociación de personalización existente con unidad de longitud. [ADR-0009](docs/decisions/ADR-0009-variantes-y-dimensiones.md).
- Mantener la reserva histórica de identificadores por variante, servir las imágenes comerciales desde la API autorizada y usar las unidades de Consumo al configurar componentes de kits. Reutilizar el bloqueo empresarial al escribir en el grafo de componentes. [ADR-0010](docs/decisions/ADR-0010-identificadores-imagenes-y-componentes.md).
- Vincular los eventos CRX-010 con el UUID del producto en su transacción. La consulta de Historial requiere `CATALOGS_VIEW` y el acceso de auditoría de la empresa activa. Conservar la sección Componentes cuando el producto tenga composición histórica. [ADR-0011](docs/decisions/ADR-0011-historial-de-productos.md).
