# Sprint 3 · Ola 4

**Tickets:** CREAT-19, CREAT-22, CREAT-24

Ejecutar solo después de integrar las dependencias de cada ticket. Los tickets de esta ola pueden trabajarse en paralelo con contratos estables y archivos aislados.

## Instrucciones comunes para Codex

- Trabaja desde la raíz real del repositorio Creatix. Lee AGENTS.md y las instrucciones de cada subdirectorio, inspecciona arquitectura, entidades, migraciones, rutas, guards, permisos y componentes existentes antes de editar. No supongas nombres de tablas ni endpoints.
- Usa como referencia obligatoria el prototipo **`docs/prototypes/productos.html`**. El HTML es una referencia de UX, no código de producción; no copies datos ficticios ni JavaScript del demo. Abre la pestaña correspondiente al ticket. Mantén encabezado y navegación global actuales, tokens y estilos existentes.
- Listados de gestión: indicadores cuando aporten valor, búsqueda con debounce, filtros combinables, orden estable, paginación real en backend (5/10/20/50, total filtrado), reset al cambiar filtros y estados de carga/error/vacío. Menú contextual de tres puntos, confirmación para acciones destructivas o cambio de estado, toast y refresco sin perder contexto. Reutiliza `_catalog-page.scss`, `cx-action-menu`, `cx-drawer` si existen; comprueba sus contratos. Drawer derecho ~460 px, overlay, encabezado y pie fijos, scroll independiente del cuerpo, accesibilidad, foco, Escape y aviso de cambios sin guardar. Ficha compleja en ruta completa, no dentro de drawer; CRUD puntual en drawer.
- Backend: aislamiento por empresa desde identidad autenticada, no confiar en tenant recibido; permisos explícitos, guards, DTOs validados, restricciones/índices de BD, transacciones y concurrencia cuando corresponda. Reutiliza CRX-010 para auditoría; proteger referencias, no borrar historial, usar decimales exactos para cantidades/factores. Migraciones compatibles con datos existentes, sin reset de BD. UI en español y responsive.
- Catálogo opcional para ventas futuras, stock no obligatorio para aceptar pedido, abastecimiento híbrido o bajo pedido, consumo exacto no obligatorio, costeo independiente de existencias. No implementar pedidos, compras, movimientos, producción, costos, precios, pagos ni Creatix Admin. No imponer FK obligatoria al catálogo en contratos futuros de líneas libres. No modificar módulos Sprint 2 salvo integración imprescindible documentada.
- Antes de editar: confirma dependencias integradas y revisa git status. Para paralelo usa worktree/rama independiente por ticket, misma base integrada; no edites trabajo ajeno. Coordina archivos compartidos (registro de módulos/rutas, permisos, migraciones, ficha) mediante un único integrador; cada agente entrega cambios locales aislados o fragmentos documentados. Reserva identificadores de migración únicos; integra y ejecuta migraciones en orden de dependencia. No hacer commits, pushes ni cambios en Jira sin autorización. No ocultar conflictos ni sobrescribir cambios.
- Ejecuta pruebas unitarias, integración y frontend pertinentes, build/lint según scripts reales; casos positivos/negativos, permisos y tenant cruzado. Reporta comandos, resultados, archivos, migraciones, API, diferencias del prototipo, pendientes y criterios por ticket. Actualiza documentación y AGENTS.md según convenciones (si es archivo compartido, entregar propuesta al integrador). No declarar terminado si hay fallos sin explicar.

## Prompt independiente — CREAT-19 / CRX-030: SKU y códigos de barras

Jira: https://devboxteam.atlassian.net/browse/CREAT-19

Estimación preliminar: 3 SP. Dependencias: CREAT-18.

Implementa exclusivamente CREAT-19 aplicando todas las instrucciones comunes.

**Alcance:** SKU por variante, generación configurable, edición y búsqueda; código de barras opcional. Unicidad por tenant de identificadores informados, normalización y protección de historial; no imponer SKU a futuras líneas libres.

**Interfaz y aceptación:** Tabla de identificadores y drawer de edición, vista previa de SKU generado. Probar colisiones, concurrencia, códigos vacíos opcionales y búsqueda.

**Referencia:** `docs/prototypes/productos.html#creat-19`.

**Salida:** informe independiente y cambios listos para revisión; no avanzar automáticamente al siguiente ticket.

## Prompt independiente — CREAT-22 / CRX-033: Imágenes

Jira: https://devboxteam.atlassian.net/browse/CREAT-22

Estimación preliminar: 3 SP. Dependencias: CREAT-16, CREAT-18.

Implementa exclusivamente CREAT-22 aplicando todas las instrucciones comunes.

**Alcance:** Imágenes opcionales de producto/variante, principal, orden y fallback; reutilizar almacenamiento autorizado, validar contenido, tamaño y acceso. Separar archivos de pedidos.

**Interfaz y aceptación:** Galería con tabla paginada de gestión, drawer de carga/edición y confirmación de eliminación. Probar archivos inválidos, acceso cruzado, principal única y fallback.

**Referencia:** `docs/prototypes/productos.html#creat-22`.

**Salida:** informe independiente y cambios listos para revisión; no avanzar automáticamente al siguiente ticket.

## Prompt independiente — CREAT-24 / CRX-035: Kits y productos compuestos

Jira: https://devboxteam.atlassian.net/browse/CREAT-24

Estimación preliminar: 5 SP. Dependencias: CREAT-18, CREAT-23.

Implementa exclusivamente CREAT-24 aplicando todas las instrucciones comunes.

**Alcance:** Componentes producto/variante, cantidad positiva y unidad válida. Diferenciar kit comercial de BOM; evitar ciclos directos/indirectos y duplicados. Combos libres futuros sin catálogo.

**Interfaz y aceptación:** Tabla y drawer de componente en ficha de kit; validar ciclos, referencias inactivas, unidades y cantidad; sin costeo ni disponibilidad.

**Referencia:** `docs/prototypes/productos.html#creat-24`.

**Salida:** informe independiente y cambios listos para revisión; no avanzar automáticamente al siguiente ticket.
