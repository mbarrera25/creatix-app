# Sprint 3 · Ola 1

**Tickets:** CREAT-16

Ejecutar como tarea independiente.

## Instrucciones comunes para Codex

- Trabaja desde la raíz real del repositorio Creatix. Lee AGENTS.md y las instrucciones de cada subdirectorio, inspecciona arquitectura, entidades, migraciones, rutas, guards, permisos y componentes existentes antes de editar. No supongas nombres de tablas ni endpoints.
- Usa como referencia obligatoria el prototipo **`docs/prototypes/productos.html`**. El HTML es una referencia de UX, no código de producción; no copies datos ficticios ni JavaScript del demo. Abre la pestaña correspondiente al ticket. Mantén encabezado y navegación global actuales, tokens y estilos existentes.
- Listados de gestión: indicadores cuando aporten valor, búsqueda con debounce, filtros combinables, orden estable, paginación real en backend (5/10/20/50, total filtrado), reset al cambiar filtros y estados de carga/error/vacío. Menú contextual de tres puntos, confirmación para acciones destructivas o cambio de estado, toast y refresco sin perder contexto. Reutiliza `_catalog-page.scss`, `cx-action-menu`, `cx-drawer` si existen; comprueba sus contratos. Drawer derecho ~460 px, overlay, encabezado y pie fijos, scroll independiente del cuerpo, accesibilidad, foco, Escape y aviso de cambios sin guardar. Ficha compleja en ruta completa, no dentro de drawer; CRUD puntual en drawer.
- Backend: aislamiento por empresa desde identidad autenticada, no confiar en tenant recibido; permisos explícitos, guards, DTOs validados, restricciones/índices de BD, transacciones y concurrencia cuando corresponda. Reutiliza CRX-010 para auditoría; proteger referencias, no borrar historial, usar decimales exactos para cantidades/factores. Migraciones compatibles con datos existentes, sin reset de BD. UI en español y responsive.
- Catálogo opcional para ventas futuras, stock no obligatorio para aceptar pedido, abastecimiento híbrido o bajo pedido, consumo exacto no obligatorio, costeo independiente de existencias. No implementar pedidos, compras, movimientos, producción, costos, precios, pagos ni Creatix Admin. No imponer FK obligatoria al catálogo en contratos futuros de líneas libres. No modificar módulos Sprint 2 salvo integración imprescindible documentada.
- Antes de editar: confirma dependencias integradas y revisa git status. Para paralelo usa worktree/rama independiente por ticket, misma base integrada; no edites trabajo ajeno. Coordina archivos compartidos (registro de módulos/rutas, permisos, migraciones, ficha) mediante un único integrador; cada agente entrega cambios locales aislados o fragmentos documentados. Reserva identificadores de migración únicos; integra y ejecuta migraciones en orden de dependencia. No hacer commits, pushes ni cambios en Jira sin autorización. No ocultar conflictos ni sobrescribir cambios.
- Ejecuta pruebas unitarias, integración y frontend pertinentes, build/lint según scripts reales; casos positivos/negativos, permisos y tenant cruzado. Reporta comandos, resultados, archivos, migraciones, API, diferencias del prototipo, pendientes y criterios por ticket. Actualiza documentación y AGENTS.md según convenciones (si es archivo compartido, entregar propuesta al integrador). No declarar terminado si hay fallos sin explicar.

## Prompt independiente — CREAT-16 / CRX-027: Productos y modalidades de operación

Jira: https://devboxteam.atlassian.net/browse/CREAT-16

Estimación preliminar: 5 SP. Dependencias: Sprint 2 finalizado.

Implementa exclusivamente CREAT-16 aplicando todas las instrucciones comunes.

**Alcance:** CRUD de productos con código, nombre, descripción, categoría, material, unidad base, tipo, estado y capacidades vendible, comprable, personalizable y fabricable. Tipos: materia prima, insumo, base, terminado, kit, servicio. Control exacto, estimado, periódico o ninguno; abastecimiento preferido inventario, bajo pedido o híbrido, no restrictivo. Servicio sin stock. Variante interna predeterminada para producto simple; coordinar transición a variantes sin perder identidad ni referencias. No exigir existencias para guardar.

**Interfaz y aceptación:** Listado y drawer de creación/edición básica; ficha completa para configuraciones avanzadas. Probar código único por tenant, servicio sin stock, producto bajo pedido, desactivación y referencias.

**Referencia:** `docs/prototypes/productos.html#creat-16`.

**Salida:** informe independiente y cambios listos para revisión; no avanzar automáticamente al siguiente ticket.

## Contrato de integración obligatorio
Definir identidad de producto/variante, FK por tenant, DTO y puntos de extensión de ficha; documentar contratos de lectura y escritura, estado y unidad base, política de variante simple y nombres reales de rutas. Publicar mapa de archivos compartidos antes de liberar ola 2. Preparar contenedor de pestañas extensible sin implementar funcionalidades futuras.
