# Creatix · Sprint 4 — Inventario · Ola 4

**Tickets:** CREAT-30, CREAT-31, CREAT-32, CREAT-33, CREAT-34, CREAT-35, CREAT-36, CREAT-37 · **36 SP** preliminares.

**Orden de ejecución:** Subola 4A: CREAT-30,31,32,34,36 tras 29 integrado. Subola 4B: 33 tras 31; 35 tras 34; 37 tras 32 y 34. No esperar a toda 4A si el predecesor concreto ya está integrado. Coordinar 32 y 34 con el motor para evitar dobles mutaciones; 37 consulta, no escribe saldos.

## Instrucciones comunes (aplican a cada prompt independiente)

- Trabaja desde la raíz real de Creatix. Lee AGENTS.md y las instrucciones por subdirectorio. Inspecciona NestJS/Angular/PostgreSQL, entidades, repositorios, migraciones, guards, permisos, rutas y componentes existentes antes de modificar; no supongas nombres de tablas ni endpoints.
- **Referencia visual obligatoria:** `docs/prototipos/sprint-4/inventario.html` (ruta relativa a raíz propuesta). Copia el HTML del paquete a esa ruta si falta. Abre el ancla de tu ticket; es un prototipo autónomo, no código de producción. No copies datos ficticios ni JavaScript del demo. Mantén logo, encabezado, navegación inferior, tokens, fuentes y estilos actuales. Usa tabs subrayadas, breadcrumb compartido sin subrayados y enlace contextual al padre en móvil; reserva espacio inferior. Almacenes y ubicaciones se acceden desde Configuración; las otras vistas desde Inventario.
- Listados: búsqueda con debounce, filtros combinables, orden estable, paginación real de backend 5/10/20/50 y total filtrado, reset de página al filtrar; estados carga/error/vacío. Menú de tres puntos, confirmación de acciones sensibles, toast y refresco preservando contexto. Reutiliza `_catalog-page.scss`, `cx-action-menu`, `cx-drawer`, `cx-breadcrumb` si existen. Drawer derecho ~460 px, overlay, cabecera/pie fijos, scroll independiente, foco, Escape y aviso de cambios sin guardar; pantalla completa en móvil; ficha completa para documentos extensos. Tablas adaptadas a tarjetas/columnas prioritarias en móvil, sin desbordar la página. No uses drawer como navegación principal.
- Aislamiento multi-tenant a partir del contexto autenticado, validar todas las referencias, permiso por acción, auditoría CRX-010, DTOs y restricciones/índices de BD. Cantidades/factores exactos en backend y BD, nunca float; respetar unidades y precisión de Sprint 3. Migraciones compatibles sin reset. Saldos y libro no se editan por CRUD; mutaciones exclusivamente a través del motor transaccional. Movimientos confirmados inmutables, corrección compensatoria. Proteger reservas y concurrencia, usar claves idempotentes para confirmaciones.
- Catálogo opcional para futuras ventas; aceptar pedidos bajo demanda sin stock no equivale a permitir salidas ficticias. Abastecimiento por inventario/bajo pedido/híbrido. Inventario negativo no permitido en este sprint; no forzar consumos exactos para cinta/tinta/auxiliares. Propiedad de terceros separada, tránsito no disponible; no implementar custodia de cliente ni compras, pedidos, producción, costos, valoración, contabilidad ni Creatix Admin. No crear dependencias obligatorias a módulos futuros.
- Paralelo: confirma predecesores integrados, revisa git status, usa worktree/rama independiente por ticket desde la misma base; no sobrescribas cambios ajenos. Coordina previamente contratos, archivos comunes (módulos, rutas, permisos, migraciones, navegación y estilos) y nombres/orden de migraciones con un integrador único. No editar el motor desde agentes consumidores sin acuerdo: solicita extensión de contrato si falta. No hacer commits/push ni cambiar estados Jira sin autorización; reporta conflictos.
- Ejecuta pruebas unitarias, integración y frontend, compilación/lint según scripts reales; pruebas positivas/negativas, aislamiento, permisos, concurrencia e idempotencia aplicables. Documenta cambios y contratos en AGENTS.md/documentación (propuesta al integrador si es compartido). Entrega archivos, migraciones, endpoints, comandos/resultados, criterios satisfechos, diferencias con prototipo, limitaciones y bloqueos. No declares finalizado si quedan fallos sin explicar.

## Prompt independiente — CREAT-30 / CRX-041: Inventario inicial

Jira: https://devboxteam.atlassian.net/browse/CREAT-30

Estimación preliminar: 3 SP. Dependencias: CREAT-29.

Implementa exclusivamente CREAT-30, aplicando todas las instrucciones comunes anteriores.

**Alcance y reglas:** Registrar apertura por variante y ubicación mediante motor CREAT-29. Permitir empresa nueva con stock cero; no exigir apertura para aceptar pedidos. Previsualizar cantidades, detectar duplicados dentro del documento, impedir aperturas repetidas para identidad ya abierta/operada conforme política documentada; permitir apertura incremental de identidades nuevas, correcciones por ajustes. Confirmación idempotente.

**Interfaz y aceptación:** Inventario > Movimientos > Inventario inicial. Tabla de aperturas, estado, almacén, líneas y fecha; drawer con líneas, unidad y cantidades; resumen antes de confirmar. Probar doble apertura, cero, variante no controlada y stock inicial sin compras.

**Referencia:** `docs/prototipos/sprint-4/inventario.html#creat-30`.

**Entrega:** informe independiente y cambios listos para integración; no iniciar automáticamente otro ticket.

## Prompt independiente — CREAT-31 / CRX-042: Ajustes de inventario

Jira: https://devboxteam.atlassian.net/browse/CREAT-31

Estimación preliminar: 5 SP. Dependencias: CREAT-29.

Implementa exclusivamente CREAT-31, aplicando todas las instrucciones comunes anteriores.

**Alcance y reglas:** Regularizar diferencias positivas o negativas usando el motor, con saldo antes/después, motivo obligatorio, observación y autorización. Validar versión de saldo o relectura bajo bloqueo antes de confirmar; evitar afectar reservas sin resolución explícita. Revertir con movimiento compensatorio. No editar saldo directamente.

**Interfaz y aceptación:** Inventario > Ajustes. Listado y drawer con variante, almacén, ubicación, saldo actual, cantidad contada o diferencia, motivo y observación; vista previa del impacto y confirmación. Probar corrección positiva/negativa, reserva existente y saldo concurrentemente modificado.

**Referencia:** `docs/prototipos/sprint-4/inventario.html#creat-31`.

**Entrega:** informe independiente y cambios listos para integración; no iniciar automáticamente otro ticket.

## Prompt independiente — CREAT-32 / CRX-043: Transferencias entre almacenes

Jira: https://devboxteam.atlassian.net/browse/CREAT-32

Estimación preliminar: 5 SP. Dependencias: CREAT-29.

Implementa exclusivamente CREAT-32, aplicando todas las instrucciones comunes anteriores.

**Alcance y reglas:** Transferencia con origen/destino distintos, líneas y estados borrador, despachada, recepción parcial, recibida, cancelada antes del despacho. Despacho: salida de origen y tránsito separado; recepción: entrada real en destino y disminución de tránsito, parcial o total. Resolver faltantes/daños con flujo autorizado y trazable, sin editar confirmados; no cancelar despacho como si no hubiera existido. Idempotencia por operación, límites por línea y concurrencia. Mantener unidades/factores y propiedad.

**Interfaz y aceptación:** Inventario > Transferencias. Tabla origen, destino, solicitado, recibido, pendiente y estado; drawer de borrador, detalle y acciones despachar/recibir parcialmente/total, cancelar borrador. Probar recepción superior a pendiente, doble recepción, destino igual, reserva de origen y diferencias.

**Referencia:** `docs/prototipos/sprint-4/inventario.html#creat-32`.

**Entrega:** informe independiente y cambios listos para integración; no iniciar automáticamente otro ticket.

## Prompt independiente — CREAT-33 / CRX-044: Consumos estimados y periódicos

Jira: https://devboxteam.atlassian.net/browse/CREAT-33

Estimación preliminar: 5 SP. Dependencias: CREAT-29, CREAT-31.

Implementa exclusivamente CREAT-33, aplicando todas las instrucciones comunes anteriores.

**Alcance y reglas:** Respetar modalidad configurada del producto. Exacto: cantidad real; estimado: aproximación explícita con origen y marca de precisión; periódico: revisión física y ajuste mediante CREAT-31, sin consumo obligatorio por estampado; ninguno: no impacta libro. Evitar descontar dos veces un consumo estimado al regularizar; distinguir estimación de conteo real. Para cinta térmica, tinta y auxiliares no exigir registro de cada centímetro/ml. No implementar costeo.

**Interfaz y aceptación:** Inventario > Ajustes > Consumos. Listado por modalidad y registro contextual: exacto/estimado con cantidad; periódico con saldo observado y ajuste; sin control con explicación, sin botón de movimiento. Probar selección por modalidad, cantidades decimales y ausencia de descuento doble.

**Referencia:** `docs/prototipos/sprint-4/inventario.html#creat-33`.

**Entrega:** informe independiente y cambios listos para integración; no iniciar automáticamente otro ticket.

## Prompt independiente — CREAT-34 / CRX-045: Reservas y disponibilidad

Jira: https://devboxteam.atlassian.net/browse/CREAT-34

Estimación preliminar: 5 SP. Dependencias: CREAT-29.

Implementa exclusivamente CREAT-34, aplicando todas las instrucciones comunes anteriores.

**Alcance y reglas:** Crear reserva sobre cantidad realmente disponible, total o parcial (mostrar solicitado, reservado y faltante). No crear disponibilidad negativa ni condicionar futuros pedidos a la existencia; liberar, consumir atómicamente con motor y expirar solo si política explícita. Referencia genérica sin FK obligatoria a pedidos inexistentes. Idempotencia, concurrencia con salidas/transferencias, auditoría y estado. No crear reserva de stock para servicios/no control.

**Interfaz y aceptación:** Inventario > Existencias > Reservas. Tabla referencia, variante, ubicación, cantidades y estado; drawer solicitud, vista previa parcial, acciones liberar/consumir con confirmación. Probar dos reservas simultáneas, salida de unidades reservadas, parcial, liberación y consumo sin doble descuento.

**Referencia:** `docs/prototipos/sprint-4/inventario.html#creat-34`.

**Entrega:** informe independiente y cambios listos para integración; no iniciar automáticamente otro ticket.

## Prompt independiente — CREAT-35 / CRX-046: Existencias mínimas y alertas

Jira: https://devboxteam.atlassian.net/browse/CREAT-35

Estimación preliminar: 3 SP. Dependencias: CREAT-28, CREAT-34.

Implementa exclusivamente CREAT-35, aplicando todas las instrucciones comunes anteriores.

**Alcance y reglas:** Umbral opcional por variante y almacén, en unidad base, con estado y permisos; umbral cero distinto de ausencia de configuración. Alertar cuando disponible < mínimo (documentar igualdad), distinguir agotado de bajo mínimo, no exigir umbral para productos bajo pedido. No compras automáticas ni notificaciones externas en esta fase.

**Interfaz y aceptación:** Inventario > Existencias > Alertas. Indicadores y tabla variante/almacén, disponible, mínimo, déficit y estado; drawer configurar/retirar umbral y filtro por alertas. Probar ausencia de umbral, cero, igualdad, reserva que dispara alerta.

**Referencia:** `docs/prototipos/sprint-4/inventario.html#creat-35`.

**Entrega:** informe independiente y cambios listos para integración; no iniciar automáticamente otro ticket.

## Prompt independiente — CREAT-36 / CRX-047: Kardex e historial de movimientos

Jira: https://devboxteam.atlassian.net/browse/CREAT-36

Estimación preliminar: 5 SP. Dependencias: CREAT-29.

Implementa exclusivamente CREAT-36, aplicando todas las instrucciones comunes anteriores.

**Alcance y reglas:** Consulta de movimientos confirmados por variante, almacén, ubicación, fechas, tipo y origen. Saldo de apertura anterior al período, entrada, salida, saldo acumulado ordenado por secuencia determinista; paginación no reinicia saldo. Reversiones visibles con vínculo; cantidad original y unidad/factor histórico, cantidad base. Sin costo/valor monetario ni edición de movimientos.

**Interfaz y aceptación:** Inventario > Kardex. Selección obligatoria de variante/ámbito para saldo acumulado comparable, rango de fechas, tabla de movimientos y detalle de solo lectura. Probar varias páginas, empates de fecha, rango sin movimientos, reversión y aislamiento.

**Referencia:** `docs/prototipos/sprint-4/inventario.html#creat-36`.

**Entrega:** informe independiente y cambios listos para integración; no iniciar automáticamente otro ticket.

## Prompt independiente — CREAT-37 / CRX-048: Consulta general de existencias

Jira: https://devboxteam.atlassian.net/browse/CREAT-37

Estimación preliminar: 5 SP. Dependencias: CREAT-28, CREAT-32, CREAT-34.

Implementa exclusivamente CREAT-37, aplicando todas las instrucciones comunes anteriores.

**Alcance y reglas:** Consulta paginada por variante, almacén y ubicación, búsqueda SKU/código/nombre, filtros sucursal, almacén, modalidad, estado de stock. Mostrar físico, reservado, disponible y tránsito como conceptos distintos; tránsito asociado a destino sin contarlo como físico. Para no controlado mostrar No aplica en lugar de cero; estimado identificado como tal. No sumar magnitudes incompatibles. Integrar alertas si disponibles mediante contrato de CREAT-35 sin dependencia circular.

**Interfaz y aceptación:** Inventario > Existencias. Tabla con cantidades y unidad, filtros, indicadores por conteo de variantes, detalle de solo lectura y accesos a movimientos/Kardex. Probar coherencia tras salida, reserva, transferencia parcial y artículos no controlados.

**Referencia:** `docs/prototipos/sprint-4/inventario.html#creat-37`.

**Entrega:** informe independiente y cambios listos para integración; no iniciar automáticamente otro ticket.
