# Creatix — Sprint 5: Gestión comercial

## Rol y objetivo
Actúa como desarrollador full stack senior en el repositorio existente de Creatix. Implementa el Sprint 5 para permitir registrar clientes, campañas, pedidos personalizados, pagos y entregas reales. Conserva la arquitectura Angular + NestJS + PostgreSQL, las convenciones del repositorio y el sistema visual existente. No reconstruyas la aplicación.

## Jira: fuente de verdad
Proyecto: [CREAT](https://devboxteam.atlassian.net/browse/CREAT).
Antes de modificar código, consulta Jira mediante la integración disponible. Lee descripción, criterios, etiquetas, estado y dependencias de cada tarea. Consulta `project = CREAT AND labels = "sprint-5" ORDER BY key ASC`. Excluye cualquier tarea con etiqueta `backlog` o `post-mvp`, o estado de backlog, aunque figure en este documento. No ejecutes tareas finalizadas ni aquellas que otro agente esté implementando. Si Jira no está accesible, no supongas los estados ni comiences una ola nueva: reporta el bloqueo. No alteres el alcance ni crees tickets sin autorización.

## Ejecución por olas
Ejecuta únicamente la ola autorizada por Mariana. No inicies la siguiente hasta verificar la anterior y recibir autorización. Comprueba primero que las dependencias pertinentes del Sprint 4 estén terminadas (catálogos/productos, existencias y movimientos si se utilizan). No desarrolles funcionalidades avanzadas de inventario ni el dashboard CREAT-39 como parte de este sprint.

| Ola | Jira | Alcance |
|---|---|---|
| 1 | CREAT-40 | Clientes |
| 1 | CREAT-41 | Direcciones y contactos |
| 1 | CREAT-42 | Campañas comerciales |
| 2 | CREAT-43 | Modelo y creación de pedidos, creador y responsable |
| 2 | CREAT-44 | Líneas, productos, variantes y cantidades |
| 3 | CREAT-45 | Personalizaciones y archivos adjuntos |
| 3 | CREAT-46 | Importes, descuentos y monedas |
| 4 | CREAT-47 | Pagos y abonos |
| 4 | CREAT-48 | Estados e historial |
| 4 | CREAT-49 | Entregas |
| 5 | CREAT-50 | Listado compartido y filtros por responsable |
| 5 | CREAT-51 | Ficha integral del pedido |
| 5 | CREAT-52 | Comprobante no fiscal y resumen WhatsApp |
| 6 | CREAT-53 | Dashboard comercial |
| 6 | CREAT-54 | Validación integral y regresión |

Dentro de una ola, coordina primero los contratos compartidos. CREAT-40 precede a CREAT-41 en lo relativo al modelo de cliente; CREAT-43 y 44 deben compartir contrato de pedido; CREAT-47, 48 y 49 deben acordar estados y reglas; CREAT-54 se ejecuta después de CREAT-53. No paralelices cambios incompatibles en entidades, migraciones, rutas o servicios compartidos.

## Flujo de trabajo por tarea
1. Lee Jira y revisa el código, migraciones, componentes, permisos y pruebas existentes. Revisa `git status` y rama actual; no sobrescribas trabajo ajeno.
2. Presenta un plan breve con archivos, contratos, dependencias y riesgos. Si falta el prototipo aprobado, puedes preparar análisis y backend cuando el contrato sea claro, pero no inventes una interfaz definitiva.
3. Al iniciar una tarea autorizada, actualiza su estado a En curso si tienes acceso y no está asignada a otro agente. Usa una rama dedicada conforme al flujo acordado; no cambies de rama con cambios ajenos sin resolver. No hagas merge a main ni push forzado.
4. Implementa frontend, backend, migraciones y pruebas según alcance. No uses mocks como sustituto del backend real.
5. Ejecuta los comandos de lint, build, pruebas unitarias/integración/E2E pertinentes que existan en el repositorio. Reporta comandos y resultados reales; no declares pruebas que no ejecutaste.
6. Entrega resumen, archivos modificados, migraciones, pruebas, riesgos y pasos de revisión. Actualiza Jira con evidencia. No marques Finalizada una tarea con criterios incumplidos o pruebas fallidas; respeta la revisión de Mariana y el flujo de estados vigente.

## Colaboración multiusuario y responsabilidad del pedido (obligatorio)
Requerimiento actualizado en Jira en CREAT-43, 47, 48, 49, 50, 51, 53 y 54. El pedido pertenece a la empresa, no al usuario que lo crea. Los integrantes de una misma empresa con permiso de consulta general ven todos sus pedidos por defecto y pueden colaborar según sus permisos.

- Persistir `companyId`, `createdBy` (creador inmutable), `ownerId` (responsable actual, reasignable) y `updatedBy` (último actor que modifica), adaptando nombres y relaciones a las convenciones existentes. Resolver empresa y actores desde el contexto autenticado, no confiar en campos de auditoría enviados por el cliente.
- El responsable inicial es el creador. Permitir reasignación autorizada a miembros activos de la misma empresa, conservar referencias históricas de usuarios desactivados y auditar responsable anterior/nuevo, actor y fecha. No cambiar el creador ni transferir responsabilidad automáticamente al editar, abonar o entregar.
- Aplicar autorización y alcance de empresa en servidor a listados, detalle por ID, mutaciones, adjuntos, pagos, entregas, selectores de usuarios y agregaciones. La propiedad del pedido no concede permisos ni constituye una frontera de seguridad. Reutilizar roles existentes y separar permisos de consulta general, edición, pagos, reasignación, cancelación y producción.
- Vista predeterminada: Todos los pedidos autorizados de la empresa activa. Mis pedidos filtra por `ownerId` del usuario autenticado, no por `createdBy`. Agregar filtro por responsable y, solo si el modelo admite pedidos sin asignar, filtro Sin responsable. Combinar con otros filtros y paginación de servidor.
- Auditar creación, edición, cambios de estado, reasignaciones, pagos/reversiones y entregas con actor autenticado, fecha/hora y valores anteriores/nuevos cuando corresponda. Identificar separadamente al responsable del pedido, al actor del pago o entrega y al responsable logístico opcional.
- Adaptar los HTML de Stitch: columna Responsable con nombre e iniciales/avatar en listado y tarjetas móviles; selector de responsable en filtros; responsable actual, creador original y acción de reasignación autorizada en ficha. No mostrar botones de acción sin permisos; validar igualmente en backend.

## Reglas funcionales

### Ola 1 — Clientes y campañas
- CREAT-40: CRUD paginado, búsqueda por nombre/documento/teléfono, documento opcional, contacto WhatsApp, correo, Instagram, observaciones y estado. Alta rápida reutilizable desde pedido. Detectar posibles duplicados sin impedir homónimos.
- CREAT-41: múltiples contactos y direcciones, principal opcional, selección en pedido y conservación de snapshot para entrega.
- CREAT-42: campañas opcionales con nombre, fechas, estado, filtros y asociación a pedidos. No exigir campaña para registrar una venta. Ejemplos: Shakira, Morat, pedidos generales.

### Ola 2 — Pedidos
- CREAT-43: numeración única por empresa, cliente, sucursal, campaña opcional, canal, moneda, fechas, modalidad de entrega, observaciones, borrador y confirmación. Guardado transaccional y validaciones. Incorporar modelo de responsabilidad y auditoría anterior, selector de miembros de empresa y contrato de reasignación coordinado con CREAT-48.
- CREAT-44: selector de catálogo existente, variante, cantidad, precio editable, observaciones y snapshot de datos comerciales. Consultar existencias cuando corresponda; no construir reservas avanzadas. Diferenciar producto personalizado de producto listo para venta según modelo existente.

### Ola 3 — Personalizaciones y cálculo
- CREAT-45: múltiples personalizaciones por línea, técnica, ubicación, ancho/alto en cm, cantidad de impresiones y asignación a unidades cuando difieran. Original y versión imprimible separados, aprobación, observaciones y adjuntos privados. Validar restricciones configuradas en producto. Diseñar referencias reutilizables para la futura Mesa DTF sin implementarla. No confundir la imagen comercial del producto con el arte imprimible.
- CREAT-46: subtotal, descuentos, total, moneda y snapshot de tasa y fecha. Cálculo autoritativo en backend con aritmética decimal exacta, política de redondeo consistente y validación de descuentos. Reutilizar monedas/tasas ya existentes. Mostrar dos decimales en UI sin perder precisión interna necesaria.

### Ola 4 — Pagos, estados, entregas
- CREAT-47: múltiples abonos, moneda, método, referencia, fecha, tasa histórica, equivalencia en moneda del pedido y saldo. Validar sobrepago, duplicados y concurrencia; reversión auditada. No modificar tasas históricas ni recalcular pagos con la tasa actual. No implementar facturación fiscal. Permitir abonos de pedidos de otros responsables según permisos; registrar actor autenticado y fecha de registro/reversión sin cambiar ownerId.
- CREAT-48: estados comerciales, de pago (derivado de pagos válidos) y producción manual independientes. Transiciones explícitas, historial de usuario/fecha, cancelación con motivo y tratamiento de pagos existentes. No crear motor de producción. Auditar reasignaciones y demás acciones; aplicar permisos diferenciados y validar membresía activa de la empresa.
- CREAT-49: modalidad, dirección snapshot, fecha prevista/real, contacto, evidencia opcional, entregas parciales por cantidades y totales. Impedir entregar más unidades que las pedidas. Conservar historial y coordinar estados con CREAT-48. Identificar actor de registro/ejecución de entrega y mantenerlo separado del responsable comercial y del responsable logístico opcional.

### Ola 5 — Operación diaria
- CREAT-50: listado paginado en servidor, búsqueda y filtros por cliente/número, campaña, fechas, sucursal, moneda y estados. Selección múltiple visual sin implementar todavía envío masivo a producción. Tarjetas en móvil. Mostrar responsable con avatar/iniciales y nombre en ambas vistas; Todos por defecto, Mis pedidos por ownerId y filtro por responsable de la empresa.
- CREAT-51: ficha con tabs Resumen, Productos y personalizaciones, Pagos, Producción, Entregas e Historial. Acciones habilitadas según permisos y estado. Mostrar responsable y creador original, reasignación autorizada con confirmación e historial, y actores de pagos, entregas y cambios de estado.
- CREAT-52: comprobante comercial no fiscal PDF y texto copiable para WhatsApp; incluir productos, total, abonos, saldo y entrega. No realizar envío automático ni exponer archivos privados.

### Ola 6 — Dashboard y QA
- CREAT-53: dashboard comercial reutilizando la pantalla principal; pedidos, próximas entregas, ventas, cobros y saldos por moneda; filtros por período, campaña y sucursal. No sumar monedas distintas sin conversión explícita. No construir dashboard de inventario separado. Filtro opcional por responsable actual del pedido, vista general por defecto según permisos; distinguir responsable del pedido de actor del cobro.
- CREAT-54: validar flujo integral cliente → pedido → personalizaciones → confirmación → abonos multimoneda → entregas; cancelación, concurrencia relevante, permisos, aislamiento entre empresas, responsive y regresión de catálogos/inventario. Probar usuario A crea pedido y usuario B de la misma empresa lo ve en Todos pero no en Mis pedidos; B puede editar, abonar y entregar según permisos sin modificar responsable. Probar reasignación A→B, actualización de filtros, creador inmutable y auditoría; rechazar reasignaciones sin permiso o a otra empresa. Verificar aislamiento entre empresas en listado, detalle, mutaciones, usuarios, pagos, entregas y dashboard, filtros combinados, paginación y responsable en móvil.

## UI y prototipos
Los prototipos de Google Stitch se entregaron como referencias HTML; adapta los que Mariana incorpore al repositorio a los requerimientos multiusuario actualizados. Jira prevalece sobre los prototipos. No copies dependencias CDN ni introduzcas Tailwind si no existe en el proyecto. Para Cielo Print, VES es moneda base y EUR moneda comercial preferida; no hardcodear estos valores para otras empresas. Usa únicamente los HTML/capturas aprobados que Mariana entregue o identifique en el repositorio. Si no están disponibles, informa cuáles faltan. No asumas una ruta de archivos ni una interfaz aprobada inexistente.
Mantén el diseño de Creatix: navegación inferior flotante, cabecera existente, breadcrumb compacto, tabs para secciones, drawer lateral, PrimeNG y componentes compartidos, menús de tres puntos, tablas paginadas y layout responsive. No introduzcas otra biblioteca de UI sin autorización. En Nuevo pedido prioriza una sola pantalla con resumen económico lateral, alta rápida de cliente y personalizaciones mediante drawer amplio; evita expandir todos los diseños simultáneamente. UI en español.

## Reglas transversales
- Aislamiento por empresa y autorización en servidor para toda consulta, mutación y descarga; no confiar únicamente en filtros de frontend.
- Reutilizar catálogos, productos, variantes, técnicas, ubicaciones, monedas, tasas, métodos de pago, canales y modalidades de entrega existentes.
- Migraciones compatibles y no destructivas; no resetear bases de datos ni tocar datos reales. Evitar duplicar entidades. Validar índices, unicidad, transacciones y concurrencia según necesidades.
- No introducir secretos, archivos privados o credenciales al repositorio. Validar tipo/tamaño de adjuntos y usar almacenamiento privado con autorización.
- No implementar Mesa DTF, eliminación de fondos, mejora IA, biblioteca de diseños completa, motor de producción, CRM avanzado, facturación fiscal, inventario avanzado o contabilidad en Sprint 5.
- Coordinar con Codex si ambos trabajan en paralelo: delimitar tareas/archivos, contratos y migraciones; no editar cambios del otro agente ni mezclar ramas sin revisión.

## Primera instrucción
Consulta Jira y el repositorio. Devuelve el estado real del Sprint 5, dependencias del Sprint 4, tareas elegibles de la Ola 1, posibles conflictos y el plan de implementación. No ejecutes otras olas. Comienza cambios únicamente si Mariana ha autorizado expresamente la Ola 1 y sus dependencias están disponibles; de lo contrario, limita esta ejecución al análisis.
