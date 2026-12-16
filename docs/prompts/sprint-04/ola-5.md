# Creatix · Sprint 4 — Inventario · Ola 5

**Tickets:** CREAT-38, CREAT-39 · **8 SP** preliminares.

**Orden de ejecución:** CREAT-38 después de 31 y 33; CREAT-39 después de 38 y demás dependencias. Pueden diseñarse en paralelo, pero integrar el dashboard al final. Ejecutar regresión integral y revisar consistencia de indicadores y responsive.

## Instrucciones comunes (aplican a cada prompt independiente)

- Trabaja desde la raíz real de Creatix. Lee AGENTS.md y las instrucciones por subdirectorio. Inspecciona NestJS/Angular/PostgreSQL, entidades, repositorios, migraciones, guards, permisos, rutas y componentes existentes antes de modificar; no supongas nombres de tablas ni endpoints.
- **Referencia visual obligatoria:** `docs/prototipos/sprint-4/inventario.html` (ruta relativa a raíz propuesta). Copia el HTML del paquete a esa ruta si falta. Abre el ancla de tu ticket; es un prototipo autónomo, no código de producción. No copies datos ficticios ni JavaScript del demo. Mantén logo, encabezado, navegación inferior, tokens, fuentes y estilos actuales. Usa tabs subrayadas, breadcrumb compartido sin subrayados y enlace contextual al padre en móvil; reserva espacio inferior. Almacenes y ubicaciones se acceden desde Configuración; las otras vistas desde Inventario.
- Listados: búsqueda con debounce, filtros combinables, orden estable, paginación real de backend 5/10/20/50 y total filtrado, reset de página al filtrar; estados carga/error/vacío. Menú de tres puntos, confirmación de acciones sensibles, toast y refresco preservando contexto. Reutiliza `_catalog-page.scss`, `cx-action-menu`, `cx-drawer`, `cx-breadcrumb` si existen. Drawer derecho ~460 px, overlay, cabecera/pie fijos, scroll independiente, foco, Escape y aviso de cambios sin guardar; pantalla completa en móvil; ficha completa para documentos extensos. Tablas adaptadas a tarjetas/columnas prioritarias en móvil, sin desbordar la página. No uses drawer como navegación principal.
- Aislamiento multi-tenant a partir del contexto autenticado, validar todas las referencias, permiso por acción, auditoría CRX-010, DTOs y restricciones/índices de BD. Cantidades/factores exactos en backend y BD, nunca float; respetar unidades y precisión de Sprint 3. Migraciones compatibles sin reset. Saldos y libro no se editan por CRUD; mutaciones exclusivamente a través del motor transaccional. Movimientos confirmados inmutables, corrección compensatoria. Proteger reservas y concurrencia, usar claves idempotentes para confirmaciones.
- Catálogo opcional para futuras ventas; aceptar pedidos bajo demanda sin stock no equivale a permitir salidas ficticias. Abastecimiento por inventario/bajo pedido/híbrido. Inventario negativo no permitido en este sprint; no forzar consumos exactos para cinta/tinta/auxiliares. Propiedad de terceros separada, tránsito no disponible; no implementar custodia de cliente ni compras, pedidos, producción, costos, valoración, contabilidad ni Creatix Admin. No crear dependencias obligatorias a módulos futuros.
- Paralelo: confirma predecesores integrados, revisa git status, usa worktree/rama independiente por ticket desde la misma base; no sobrescribas cambios ajenos. Coordina previamente contratos, archivos comunes (módulos, rutas, permisos, migraciones, navegación y estilos) y nombres/orden de migraciones con un integrador único. No editar el motor desde agentes consumidores sin acuerdo: solicita extensión de contrato si falta. No hacer commits/push ni cambiar estados Jira sin autorización; reporta conflictos.
- Ejecuta pruebas unitarias, integración y frontend, compilación/lint según scripts reales; pruebas positivas/negativas, aislamiento, permisos, concurrencia e idempotencia aplicables. Documenta cambios y contratos en AGENTS.md/documentación (propuesta al integrador si es compartido). Entrega archivos, migraciones, endpoints, comandos/resultados, criterios satisfechos, diferencias con prototipo, limitaciones y bloqueos. No declares finalizado si quedan fallos sin explicar.

## Prompt independiente — CREAT-38 / CRX-049: Conteo físico de inventario

Jira: https://devboxteam.atlassian.net/browse/CREAT-38

Estimación preliminar: 5 SP. Dependencias: CREAT-31, CREAT-33.

Implementa exclusivamente CREAT-38, aplicando todas las instrucciones comunes anteriores.

**Alcance y reglas:** Sesión de conteo por almacén/ubicación, borrador y conteo real/estimado según modalidad; snapshot de saldo de referencia por línea, capturar conteo y diferencia, detectar movimientos posteriores y exigir reconciliar antes de confirmar. Generar ajustes idempotentes mediante motor, no sobrescribir saldo; proteger reservas y guardar auditoría. No contar artículos sin control.

**Interfaz y aceptación:** Inventario > Conteos físicos. Tabla sesiones, estado y diferencias; ficha completa para sesiones con muchas líneas y drawer de registro de una línea; mostrar saldo esperado, contado, diferencia y conflictos, confirmar con resumen. Probar diferencias, movimientos posteriores, recuento y confirmación repetida.

**Referencia:** `docs/prototipos/sprint-4/inventario.html#creat-38`.

**Entrega:** informe independiente y cambios listos para integración; no iniciar automáticamente otro ticket.

## Prompt independiente — CREAT-39 / CRX-050: Dashboard de inventario

Jira: https://devboxteam.atlassian.net/browse/CREAT-39

Estimación preliminar: 3 SP. Dependencias: CREAT-30, CREAT-32, CREAT-33, CREAT-34, CREAT-35, CREAT-36, CREAT-37, CREAT-38.

Implementa exclusivamente CREAT-39, aplicando todas las instrucciones comunes anteriores.

**Alcance y reglas:** Resumen por empresa/sucursal/almacén: conteos de variantes con stock, agotadas, bajo mínimo, reservas abiertas, transferencias pendientes y movimientos recientes. Usar contratos de consulta reales; definir deduplicación de variantes y universo de productos controlados, no sumar metros/unidades/ml ni mostrar valores monetarios ficticios. Drill-down a listados con filtros, estados de carga/error/vacío, integración de tabs y responsive.

**Interfaz y aceptación:** Inventario > Resumen. Tarjetas compactas y enlaces a existencias, alertas, reservas y transferencias, tabla de actividad reciente. Probar filtros, empresa sin movimientos, permisos y coherencia con consultas; prueba integral de flujo apertura→reserva parcial→salida→transferencia→conteo.

**Referencia:** `docs/prototipos/sprint-4/inventario.html#creat-39`.

**Entrega:** informe independiente y cambios listos para integración; no iniciar automáticamente otro ticket.
