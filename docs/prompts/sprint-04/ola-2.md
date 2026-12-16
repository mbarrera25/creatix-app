# Creatix · Sprint 4 — Inventario · Ola 2

**Tickets:** CREAT-27, CREAT-28 · **8 SP** preliminares.

**Orden de ejecución:** CREAT-27 y 28 pueden avanzar en paralelo únicamente tras acordar identidad de ubicación lógica, creación idempotente, FK y orden de migraciones. Si no se puede estabilizar ese contrato, integrar 27 antes de 28. No duplicar entidades.

## Instrucciones comunes (aplican a cada prompt independiente)

- Trabaja desde la raíz real de Creatix. Lee AGENTS.md y las instrucciones por subdirectorio. Inspecciona NestJS/Angular/PostgreSQL, entidades, repositorios, migraciones, guards, permisos, rutas y componentes existentes antes de modificar; no supongas nombres de tablas ni endpoints.
- **Referencia visual obligatoria:** `docs/prototipos/sprint-4/inventario.html` (ruta relativa a raíz propuesta). Copia el HTML del paquete a esa ruta si falta. Abre el ancla de tu ticket; es un prototipo autónomo, no código de producción. No copies datos ficticios ni JavaScript del demo. Mantén logo, encabezado, navegación inferior, tokens, fuentes y estilos actuales. Usa tabs subrayadas, breadcrumb compartido sin subrayados y enlace contextual al padre en móvil; reserva espacio inferior. Almacenes y ubicaciones se acceden desde Configuración; las otras vistas desde Inventario.
- Listados: búsqueda con debounce, filtros combinables, orden estable, paginación real de backend 5/10/20/50 y total filtrado, reset de página al filtrar; estados carga/error/vacío. Menú de tres puntos, confirmación de acciones sensibles, toast y refresco preservando contexto. Reutiliza `_catalog-page.scss`, `cx-action-menu`, `cx-drawer`, `cx-breadcrumb` si existen. Drawer derecho ~460 px, overlay, cabecera/pie fijos, scroll independiente, foco, Escape y aviso de cambios sin guardar; pantalla completa en móvil; ficha completa para documentos extensos. Tablas adaptadas a tarjetas/columnas prioritarias en móvil, sin desbordar la página. No uses drawer como navegación principal.
- Aislamiento multi-tenant a partir del contexto autenticado, validar todas las referencias, permiso por acción, auditoría CRX-010, DTOs y restricciones/índices de BD. Cantidades/factores exactos en backend y BD, nunca float; respetar unidades y precisión de Sprint 3. Migraciones compatibles sin reset. Saldos y libro no se editan por CRUD; mutaciones exclusivamente a través del motor transaccional. Movimientos confirmados inmutables, corrección compensatoria. Proteger reservas y concurrencia, usar claves idempotentes para confirmaciones.
- Catálogo opcional para futuras ventas; aceptar pedidos bajo demanda sin stock no equivale a permitir salidas ficticias. Abastecimiento por inventario/bajo pedido/híbrido. Inventario negativo no permitido en este sprint; no forzar consumos exactos para cinta/tinta/auxiliares. Propiedad de terceros separada, tránsito no disponible; no implementar custodia de cliente ni compras, pedidos, producción, costos, valoración, contabilidad ni Creatix Admin. No crear dependencias obligatorias a módulos futuros.
- Paralelo: confirma predecesores integrados, revisa git status, usa worktree/rama independiente por ticket desde la misma base; no sobrescribas cambios ajenos. Coordina previamente contratos, archivos comunes (módulos, rutas, permisos, migraciones, navegación y estilos) y nombres/orden de migraciones con un integrador único. No editar el motor desde agentes consumidores sin acuerdo: solicita extensión de contrato si falta. No hacer commits/push ni cambiar estados Jira sin autorización; reporta conflictos.
- Ejecuta pruebas unitarias, integración y frontend, compilación/lint según scripts reales; pruebas positivas/negativas, aislamiento, permisos, concurrencia e idempotencia aplicables. Documenta cambios y contratos en AGENTS.md/documentación (propuesta al integrador si es compartido). Entrega archivos, migraciones, endpoints, comandos/resultados, criterios satisfechos, diferencias con prototipo, limitaciones y bloqueos. No declares finalizado si quedan fallos sin explicar.

## Prompt independiente — CREAT-27 / CRX-038: Ubicaciones internas

Jira: https://devboxteam.atlassian.net/browse/CREAT-27

Estimación preliminar: 3 SP. Dependencias: CREAT-26.

Implementa exclusivamente CREAT-27, aplicando todas las instrucciones comunes anteriores.

**Alcance y reglas:** Ubicaciones opcionales por almacén, código único dentro del almacén, jerarquía simple y estado. Asegurar una ubicación lógica predeterminada, no nula en los saldos, creada de forma idempotente para almacenes existentes/nuevos. No permitir ciclos, padres de otro almacén, desactivación de ubicación predeterminada ni de una ubicación con saldo/reserva/tránsito. Acordar el contrato con CREAT-28 antes de trabajar en paralelo.

**Interfaz y aceptación:** Configuración > Inventario > Ubicaciones. Filtro por almacén, tabla código, ubicación, almacén, padre, predeterminada y estado; drawer alta/edición y confirmación. Probar almacén sin estantes, árboles, duplicados y aislamiento.

**Referencia:** `docs/prototipos/sprint-4/inventario.html#creat-27`.

**Entrega:** informe independiente y cambios listos para integración; no iniciar automáticamente otro ticket.

## Prompt independiente — CREAT-28 / CRX-039: Modelo de existencias por variante

Jira: https://devboxteam.atlassian.net/browse/CREAT-28

Estimación preliminar: 5 SP. Dependencias: CREAT-26.

Implementa exclusivamente CREAT-28, aplicando todas las instrucciones comunes anteriores.

**Alcance y reglas:** Definir identidad única por tenant, almacén, ubicación lógica y variante; incluir variante predeterminada de productos simples. Cantidad física en unidad base con decimal exacto (usar precisión compatible con Sprint 3; documentar escala y redondeo). No generar saldo para servicios o modalidad sin control. Exponer contrato interno de lectura y actualización transaccional; impedir mutación directa mediante CRUD. Acordar FK/clave de ubicación no nula con CREAT-27; si hay conflicto, integrar migración conjunta después de ambas tareas. Definir disponible = físico - reservado, tránsito separado, no propiedad de cliente. Índices, constraints, control de concurrencia, saldos inexistentes = cero solo para artículos controlados.

**Interfaz y aceptación:** Vista técnica de consulta de saldos (solo lectura) para validar identidad y cantidades; no duplicar la pantalla definitiva CREAT-37. Pruebas de clave única, decimales, variante simple, tenant cruzado, consulta sin saldo y servicio sin control. Documentar contratos para el motor.

**Referencia:** `docs/prototipos/sprint-4/inventario.html#creat-28`.

**Entrega:** informe independiente y cambios listos para integración; no iniciar automáticamente otro ticket.
