# Creatix · Sprint 4 — Inventario · Ola 3

**Tickets:** CREAT-29 · **8 SP** preliminares.

**Orden de ejecución:** CREAT-29 después de integrar 27 y 28. Congelar contrato del motor: confirmación/reversión, actualización de saldos, bloqueo, idempotencia, referencias y hooks transaccionales para reservas/tránsito. Validar concurrencia antes de liberar ola 4.

## Instrucciones comunes (aplican a cada prompt independiente)

- Trabaja desde la raíz real de Creatix. Lee AGENTS.md y las instrucciones por subdirectorio. Inspecciona NestJS/Angular/PostgreSQL, entidades, repositorios, migraciones, guards, permisos, rutas y componentes existentes antes de modificar; no supongas nombres de tablas ni endpoints.
- **Referencia visual obligatoria:** `docs/prototipos/sprint-4/inventario.html` (ruta relativa a raíz propuesta). Copia el HTML del paquete a esa ruta si falta. Abre el ancla de tu ticket; es un prototipo autónomo, no código de producción. No copies datos ficticios ni JavaScript del demo. Mantén logo, encabezado, navegación inferior, tokens, fuentes y estilos actuales. Usa tabs subrayadas, breadcrumb compartido sin subrayados y enlace contextual al padre en móvil; reserva espacio inferior. Almacenes y ubicaciones se acceden desde Configuración; las otras vistas desde Inventario.
- Listados: búsqueda con debounce, filtros combinables, orden estable, paginación real de backend 5/10/20/50 y total filtrado, reset de página al filtrar; estados carga/error/vacío. Menú de tres puntos, confirmación de acciones sensibles, toast y refresco preservando contexto. Reutiliza `_catalog-page.scss`, `cx-action-menu`, `cx-drawer`, `cx-breadcrumb` si existen. Drawer derecho ~460 px, overlay, cabecera/pie fijos, scroll independiente, foco, Escape y aviso de cambios sin guardar; pantalla completa en móvil; ficha completa para documentos extensos. Tablas adaptadas a tarjetas/columnas prioritarias en móvil, sin desbordar la página. No uses drawer como navegación principal.
- Aislamiento multi-tenant a partir del contexto autenticado, validar todas las referencias, permiso por acción, auditoría CRX-010, DTOs y restricciones/índices de BD. Cantidades/factores exactos en backend y BD, nunca float; respetar unidades y precisión de Sprint 3. Migraciones compatibles sin reset. Saldos y libro no se editan por CRUD; mutaciones exclusivamente a través del motor transaccional. Movimientos confirmados inmutables, corrección compensatoria. Proteger reservas y concurrencia, usar claves idempotentes para confirmaciones.
- Catálogo opcional para futuras ventas; aceptar pedidos bajo demanda sin stock no equivale a permitir salidas ficticias. Abastecimiento por inventario/bajo pedido/híbrido. Inventario negativo no permitido en este sprint; no forzar consumos exactos para cinta/tinta/auxiliares. Propiedad de terceros separada, tránsito no disponible; no implementar custodia de cliente ni compras, pedidos, producción, costos, valoración, contabilidad ni Creatix Admin. No crear dependencias obligatorias a módulos futuros.
- Paralelo: confirma predecesores integrados, revisa git status, usa worktree/rama independiente por ticket desde la misma base; no sobrescribas cambios ajenos. Coordina previamente contratos, archivos comunes (módulos, rutas, permisos, migraciones, navegación y estilos) y nombres/orden de migraciones con un integrador único. No editar el motor desde agentes consumidores sin acuerdo: solicita extensión de contrato si falta. No hacer commits/push ni cambiar estados Jira sin autorización; reporta conflictos.
- Ejecuta pruebas unitarias, integración y frontend, compilación/lint según scripts reales; pruebas positivas/negativas, aislamiento, permisos, concurrencia e idempotencia aplicables. Documenta cambios y contratos en AGENTS.md/documentación (propuesta al integrador si es compartido). Entrega archivos, migraciones, endpoints, comandos/resultados, criterios satisfechos, diferencias con prototipo, limitaciones y bloqueos. No declares finalizado si quedan fallos sin explicar.

## Prompt independiente — CREAT-29 / CRX-040: Motor de movimientos de inventario

Jira: https://devboxteam.atlassian.net/browse/CREAT-29

Estimación preliminar: 8 SP. Dependencias: CREAT-27, CREAT-28.

Implementa exclusivamente CREAT-29, aplicando todas las instrucciones comunes anteriores.

**Alcance y reglas:** Libro de movimientos con cabecera y líneas, entrada/salida/reversión, estado borrador/confirmado, variante, origen, almacén/ubicación, cantidad original, unidad, factor histórico y cantidad base, motivo, referencia, usuario y fecha. Confirmación atómica e idempotente; bloquear saldos en orden estable, crear filas faltantes de forma concurrentemente segura, no usar floats, impedir físico negativo y salida de unidades reservadas ajenas. Reversión compensatoria vinculada, sin borrar historial ni permitir doble reversión; validar restricciones también en reversión. Publicar contrato para apertura, ajustes, transferencias, reservas y conteos. No costear ni contabilizar. Definir mecanismo de actualización conjunta con reservas y tránsito.

**Interfaz y aceptación:** Inventario > Movimientos. Tabla paginada de documentos y estado; drawer borrador con almacén, ubicación, tipo, referencia, motivo y líneas; detalle con factor y cantidad base; confirmar/revertir con modal y resultado. Probar doble envío, dos salidas concurrentes, rollback de todas las líneas, falta de saldo, borrador sin impacto y reversión.

**Referencia:** `docs/prototipos/sprint-4/inventario.html#creat-29`.

**Entrega:** informe independiente y cambios listos para integración; no iniciar automáticamente otro ticket.
