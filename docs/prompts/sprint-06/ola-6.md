# Ola 6 — Dashboard e integración (5 SP)
CREAT-66 / CRX-077. Verificar todas las olas previas y dependencias reales de sprints 4 y 5.
Completar dashboard, listados paginados y filtros (proveedor, fecha, estado, moneda, destino y pedido), ficha integral de compra con líneas, recepción, asignaciones, pagos e historial; enlaces a proveedor/pedido; indicadores separados de compras, gastos, pagos y saldos por moneda. Integración visual, responsive, carga/vacíos/errores.

Pruebas E2E: compra bajo demanda de nueve franelas, compra para stock, distribución a múltiples pedidos, artículos libres, gasto general, costo estimado, compra a crédito, abono multimoneda, recepción parcial, rentabilidad, reversión, permisos, aislamiento multiempresa y regresión inventario/comercial. Presentar informe consolidado por ticket, resultados reales y bloqueos. No incorporar backlog.

---

# CREATIX — Sprint 6: Proveedores, compras, gastos y costos

Actúa como desarrollador senior full stack. Implementa únicamente las tareas de la ola o lote indicado. Creatix es un SaaS ERP multiempresa para emprendimientos de personalización y fabricación bajo demanda. Stack: Angular, NestJS, PostgreSQL y librerías compartidas existentes.

## Consulta obligatoria de Jira
Consulta https://devboxteam.atlassian.net (proyecto CREAT) antes de modificar código:

```jql
project = CREAT AND labels = "sprint-6" AND labels NOT IN ("backlog", "post-mvp") ORDER BY key ASC
```

Lee estados, descripciones, criterios de aceptación, etiquetas, comentarios relevantes y dependencias. Jira es la fuente funcional de verdad. Omite tareas con etiquetas backlog/post-mvp, finalizadas o en revisión (salvo autorización explícita). Si están en curso, comprueba que no pertenezcan a otro agente y revisa el trabajo previo. Ejecuta las tareas por hacer únicamente si están asignadas a tu lote y tienen dependencias satisfechas. Si no hay acceso a Jira, informa el bloqueo; no simules consultas. No implementes tareas pospuestas por enlaces históricos de bloqueo. Reporta cualquier conflicto real.

## Prototipos de Google Stitch
Las interfaces se diseñaron en Google Stitch. Los HTML exportados se colocarán en la carpeta habitual de prototipos del repositorio, en el directorio del Sprint 6. Localiza esa carpeta siguiendo las convenciones de los sprints anteriores; revisa los HTML relevantes y las referencias visuales antes de implementar. Los HTML son referencia, no código de producción: adapta a Angular, no copies Tailwind, CDN, scripts, datos estáticos o dependencias ajenas. Si faltan prototipos, reporta el bloqueo de la interfaz afectada sin inventar un diseño definitivo. No rediseñes componentes globales.

## Estándares técnicos y visuales
- Lee AGENTS.md; revisa arquitectura, componentes y auditoría CRX-010. Reutiliza patrones existentes.
- Conserva header, selector de empresa, navegación inferior degradada violeta-turquesa, cx-breadcrumb, tabs horizontales con indicador violeta, estilos compartidos de catálogos, cx-action-menu, confirmaciones y notificaciones.
- Listados con búsqueda, filtros, paginación backend 5/10/20/50, estados vacíos/carga, acciones según permisos y responsive.
- CRUD secundario en cx-drawer de 460 px, header/footer fijos, cuerpo scroll, pantalla completa en móvil. Registro y ficha de compra en páginas completas.
- Sección Compras y gastos: Resumen, Compras, Proveedores, Gastos y Cuentas por pagar. Costos y Rentabilidad dentro de la ficha existente del pedido, sin duplicarla.

## Reglas funcionales
- Admitir inventario, compras bajo demanda, mercancía aportada por cliente, artículos libres sin catálogo, servicios, gastos generales, costos directos/indirectos y compras a crédito.
- No exigir stock previo al pedido. Destinos de compra: inventario, pedido, consumo interno o sin asignar. Permitir distribución entre pedidos, sin exceder cantidades/importes ni duplicar costos.
- Separar compra, recepción y pago. No generar stock ni pagos automáticamente al confirmar compra.
- Conservar moneda de negociación/compra/pago/base, tasa histórica y fecha. Importes exactos en backend, dos decimales en UI. No mezclar monedas sin conversión explícita ni recalcular históricos con tasa actual.
- Aislamiento por empresa y permisos en backend/frontend; obtener empresa/actor de mecanismos autenticados existentes, no confiar en auditoría enviada por cliente. Trazabilidad de actores y fechas.
- Excluir órdenes industriales, aprobaciones multinivel, licitaciones, MRP, reservas, transferencias, costeo industrial, contabilidad fiscal, conciliación bancaria y facturación fiscal automática.

## Ejecución y cierre
Antes de editar: consultar Jira, leer AGENTS.md, revisar git status/diff, implementaciones previas, prototipos, dependencias y archivos compartidos; presentar plan breve. Trabajar exclusivamente en rama/directorio asignado, con BD de prueba aislada si hay agentes paralelos. Conservar cambios válidos, no duplicar entidades, migraciones, servicios o endpoints; no editar migraciones existentes; evitar refactors ajenos. No hacer commits, merges, pushes ni cambios de estado en Jira sin autorización.

Al finalizar: ejecutar pruebas unitarias/integración pertinentes, compilación frontend/backend, permisos, aislamiento multiempresa y responsive; informar por ticket criterios cumplidos, archivos modificados, pruebas y resultados reales, riesgos y pendientes. No avanzar a otra ola automáticamente.
