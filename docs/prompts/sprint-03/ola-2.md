# Sprint 3 · Ola 2

**Tickets:** CREAT-17, CREAT-20, CREAT-23

Ejecutar solo después de integrar las dependencias de cada ticket. Los tickets de esta ola pueden trabajarse en paralelo con contratos estables y archivos aislados.

## Instrucciones comunes para Codex

- Trabaja desde la raíz real del repositorio Creatix. Lee AGENTS.md y las instrucciones de cada subdirectorio, inspecciona arquitectura, entidades, migraciones, rutas, guards, permisos y componentes existentes antes de editar. No supongas nombres de tablas ni endpoints.
- Usa como referencia obligatoria el prototipo **`docs/prototypes/productos.html`**. El HTML es una referencia de UX, no código de producción; no copies datos ficticios ni JavaScript del demo. Abre la pestaña correspondiente al ticket. Mantén encabezado y navegación global actuales, tokens y estilos existentes.
- Listados de gestión: indicadores cuando aporten valor, búsqueda con debounce, filtros combinables, orden estable, paginación real en backend (5/10/20/50, total filtrado), reset al cambiar filtros y estados de carga/error/vacío. Menú contextual de tres puntos, confirmación para acciones destructivas o cambio de estado, toast y refresco sin perder contexto. Reutiliza `_catalog-page.scss`, `cx-action-menu`, `cx-drawer` si existen; comprueba sus contratos. Drawer derecho ~460 px, overlay, encabezado y pie fijos, scroll independiente del cuerpo, accesibilidad, foco, Escape y aviso de cambios sin guardar. Ficha compleja en ruta completa, no dentro de drawer; CRUD puntual en drawer.
- Backend: aislamiento por empresa desde identidad autenticada, no confiar en tenant recibido; permisos explícitos, guards, DTOs validados, restricciones/índices de BD, transacciones y concurrencia cuando corresponda. Reutiliza CRX-010 para auditoría; proteger referencias, no borrar historial, usar decimales exactos para cantidades/factores. Migraciones compatibles con datos existentes, sin reset de BD. UI en español y responsive.
- Catálogo opcional para ventas futuras, stock no obligatorio para aceptar pedido, abastecimiento híbrido o bajo pedido, consumo exacto no obligatorio, costeo independiente de existencias. No implementar pedidos, compras, movimientos, producción, costos, precios, pagos ni Creatix Admin. No imponer FK obligatoria al catálogo en contratos futuros de líneas libres. No modificar módulos Sprint 2 salvo integración imprescindible documentada.
- Antes de editar: confirma dependencias integradas y revisa git status. Para paralelo usa worktree/rama independiente por ticket, misma base integrada; no edites trabajo ajeno. Coordina archivos compartidos (registro de módulos/rutas, permisos, migraciones, ficha) mediante un único integrador; cada agente entrega cambios locales aislados o fragmentos documentados. Reserva identificadores de migración únicos; integra y ejecuta migraciones en orden de dependencia. No hacer commits, pushes ni cambios en Jira sin autorización. No ocultar conflictos ni sobrescribir cambios.
- Ejecuta pruebas unitarias, integración y frontend pertinentes, build/lint según scripts reales; casos positivos/negativos, permisos y tenant cruzado. Reporta comandos, resultados, archivos, migraciones, API, diferencias del prototipo, pendientes y criterios por ticket. Actualiza documentación y AGENTS.md según convenciones (si es archivo compartido, entregar propuesta al integrador). No declarar terminado si hay fallos sin explicar.

## Prompt independiente — CREAT-17 / CRX-028: Atributos por producto

Jira: https://devboxteam.atlassian.net/browse/CREAT-17

Estimación preliminar: 3 SP. Dependencias: CREAT-16.

Implementa exclusivamente CREAT-17 aplicando todas las instrucciones comunes.

**Alcance:** Asociar atributos maestros opcionales, seleccionar valores permitidos y distinguir descriptivos de generadores de variantes. Reutilizar colores sin duplicarlos. Respetar tipos de atributo y valores libres descriptivos.

**Interfaz y aceptación:** Tabla de atributos y drawer con selector de atributo, valores y finalidad. Validar pertenencia, duplicados, cambios incompatibles y referencias históricas.

**Referencia:** `docs/prototypes/productos.html#creat-17`.

**Salida:** informe independiente y cambios listos para revisión; no avanzar automáticamente al siguiente ticket.

## Prompt independiente — CREAT-20 / CRX-031: Técnicas y ubicaciones

Jira: https://devboxteam.atlassian.net/browse/CREAT-20

Estimación preliminar: 5 SP. Dependencias: CREAT-16.

Implementa exclusivamente CREAT-20 aplicando todas las instrucciones comunes.

**Alcance:** Asociar pares ubicación/técnica activos de catálogos maestros, múltiples aplicaciones, opcionales y reutilizables; no exigir diseños registrados.

**Interfaz y aceptación:** Tabla y drawer de asociación; impedir duplicados, referencias cruzadas entre tenants y maestros inactivos para altas nuevas.

**Referencia:** `docs/prototypes/productos.html#creat-20`.

**Salida:** informe independiente y cambios listos para revisión; no avanzar automáticamente al siguiente ticket.

## Prompt independiente — CREAT-23 / CRX-034: Unidades y equivalencias

Jira: https://devboxteam.atlassian.net/browse/CREAT-23

Estimación preliminar: 5 SP. Dependencias: CREAT-16.

Implementa exclusivamente CREAT-23 aplicando todas las instrucciones comunes.

**Alcance:** Unidad base y alternativas de compra, venta y consumo; factor positivo decimal exacto por producto. Distinguir conversión dimensional estándar de equivalencia comercial específica (rollo a metros); no imponer mediciones a control periódico/ninguno.

**Interfaz y aceptación:** Tabla y drawer de equivalencia; validar unidad, factor, duplicados, compatibilidad y cantidades fraccionarias; no convertir stock ni implementar movimientos.

**Referencia:** `docs/prototypes/productos.html#creat-23`.

**Salida:** informe independiente y cambios listos para revisión; no avanzar automáticamente al siguiente ticket.
