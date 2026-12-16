# Creatix · Sprint 4 — Inventario · Ola 1

**Tickets:** CREAT-26 · **3 SP** preliminares.

**Orden de ejecución:** Primero CREAT-26. Publicar contrato de almacén, sucursal y tipos; decidir la estrategia de ubicación por defecto con el integrador antes de ola 2.

## Instrucciones comunes (aplican a cada prompt independiente)

- Trabaja desde la raíz real de Creatix. Lee AGENTS.md y las instrucciones por subdirectorio. Inspecciona NestJS/Angular/PostgreSQL, entidades, repositorios, migraciones, guards, permisos, rutas y componentes existentes antes de modificar; no supongas nombres de tablas ni endpoints.
- **Referencia visual obligatoria:** `docs/prototipos/sprint-4/inventario.html` (ruta relativa a raíz propuesta). Copia el HTML del paquete a esa ruta si falta. Abre el ancla de tu ticket; es un prototipo autónomo, no código de producción. No copies datos ficticios ni JavaScript del demo. Mantén logo, encabezado, navegación inferior, tokens, fuentes y estilos actuales. Usa tabs subrayadas, breadcrumb compartido sin subrayados y enlace contextual al padre en móvil; reserva espacio inferior. Almacenes y ubicaciones se acceden desde Configuración; las otras vistas desde Inventario.
- Listados: búsqueda con debounce, filtros combinables, orden estable, paginación real de backend 5/10/20/50 y total filtrado, reset de página al filtrar; estados carga/error/vacío. Menú de tres puntos, confirmación de acciones sensibles, toast y refresco preservando contexto. Reutiliza `_catalog-page.scss`, `cx-action-menu`, `cx-drawer`, `cx-breadcrumb` si existen. Drawer derecho ~460 px, overlay, cabecera/pie fijos, scroll independiente, foco, Escape y aviso de cambios sin guardar; pantalla completa en móvil; ficha completa para documentos extensos. Tablas adaptadas a tarjetas/columnas prioritarias en móvil, sin desbordar la página. No uses drawer como navegación principal.
- Aislamiento multi-tenant a partir del contexto autenticado, validar todas las referencias, permiso por acción, auditoría CRX-010, DTOs y restricciones/índices de BD. Cantidades/factores exactos en backend y BD, nunca float; respetar unidades y precisión de Sprint 3. Migraciones compatibles sin reset. Saldos y libro no se editan por CRUD; mutaciones exclusivamente a través del motor transaccional. Movimientos confirmados inmutables, corrección compensatoria. Proteger reservas y concurrencia, usar claves idempotentes para confirmaciones.
- Catálogo opcional para futuras ventas; aceptar pedidos bajo demanda sin stock no equivale a permitir salidas ficticias. Abastecimiento por inventario/bajo pedido/híbrido. Inventario negativo no permitido en este sprint; no forzar consumos exactos para cinta/tinta/auxiliares. Propiedad de terceros separada, tránsito no disponible; no implementar custodia de cliente ni compras, pedidos, producción, costos, valoración, contabilidad ni Creatix Admin. No crear dependencias obligatorias a módulos futuros.
- Paralelo: confirma predecesores integrados, revisa git status, usa worktree/rama independiente por ticket desde la misma base; no sobrescribas cambios ajenos. Coordina previamente contratos, archivos comunes (módulos, rutas, permisos, migraciones, navegación y estilos) y nombres/orden de migraciones con un integrador único. No editar el motor desde agentes consumidores sin acuerdo: solicita extensión de contrato si falta. No hacer commits/push ni cambiar estados Jira sin autorización; reporta conflictos.
- Ejecuta pruebas unitarias, integración y frontend, compilación/lint según scripts reales; pruebas positivas/negativas, aislamiento, permisos, concurrencia e idempotencia aplicables. Documenta cambios y contratos en AGENTS.md/documentación (propuesta al integrador si es compartido). Entrega archivos, migraciones, endpoints, comandos/resultados, criterios satisfechos, diferencias con prototipo, limitaciones y bloqueos. No declares finalizado si quedan fallos sin explicar.

## Prompt independiente — CREAT-26 / CRX-037: Almacenes por sucursal

Jira: https://devboxteam.atlassian.net/browse/CREAT-26

Estimación preliminar: 3 SP. Dependencias: Sprint 3 finalizado.

Implementa exclusivamente CREAT-26, aplicando todas las instrucciones comunes anteriores.

**Alcance y reglas:** CRUD de almacenes físicos y virtuales explícitos, código único por tenant, sucursal, nombre, descripción, estado y predeterminado opcional. Proveer ubicación lógica por defecto sin exigir configuración adicional; documentar si la crea un servicio común de CREAT-27. Validar pertenencia a empresa/sucursal y bloquear desactivación con existencias, reservas o transferencias pendientes. Los almacenes virtuales de tránsito nunca se suman a disponible.

**Interfaz y aceptación:** Configuración > Inventario > Almacenes. Indicadores de almacenes activos, físicos y virtuales; tabla código, nombre, sucursal, tipo, predeterminado y estado; drawer alta/edición con selección de sucursal, tipo y confirmación de desactivación. Probar un único almacén, duplicados, permisos, referencia cruzada y desactivación protegida.

**Referencia:** `docs/prototipos/sprint-4/inventario.html#creat-26`.

**Entrega:** informe independiente y cambios listos para integración; no iniciar automáticamente otro ticket.
