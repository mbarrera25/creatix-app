# CREAT-9 | CRX-020 — Gestión de monedas

## 1. Contexto

- Proyecto: Creatix App.
- Sprint 2 — Catálogos maestros.
- Bloque 3.
- Historia: CREAT-9.
- Requerimiento: CRX-020.
- Estimación: 3 SP.
- Jira: https://devboxteam.atlassian.net/browse/CREAT-9

Antes de implementar, revisar AGENTS.md, la documentación funcional, las convenciones arquitectónicas del proyecto y las implementaciones de los catálogos anteriores, especialmente CREAT-7 y CREAT-8.

Utilizar los componentes, servicios, estilos, permisos, mecanismos de auditoría y contratos de paginación existentes.

## 2. Objetivo

Implementar un catálogo global de monedas y permitir que cada empresa configure de forma independiente:

- Monedas habilitadas.
- Moneda base.
- Moneda predeterminada.

La implementación debe garantizar el aislamiento entre empresas y proteger la integridad de las operaciones financieras existentes.

## 3. Alcance

Incluye:

- Catálogo global de monedas.
- Inicialización de monedas mediante migraciones o mecanismo de seed existente.
- Configuración de monedas por empresa.
- Habilitación y deshabilitación.
- Selección de moneda base.
- Selección de moneda predeterminada.
- Listado paginado.
- Búsqueda y filtros.
- Drawer lateral de configuración.
- Validaciones financieras y de integridad.
- Permisos y auditoría.
- Pruebas y documentación.

Fuera del alcance:

- Creatix Admin.
- Administración del catálogo global desde Creatix App.
- Tasas de cambio.
- Conversión de monedas.
- Integraciones con proveedores de tasas.
- Revaluación de saldos.
- Contabilidad multimoneda.
- Migración de operaciones financieras entre monedas.
- Creación de operaciones financieras nuevas.

## 4. Modelo de datos

Revisar primero si existen entidades de monedas, configuración empresarial o parámetros financieros que puedan reutilizarse.

Los siguientes nombres son conceptuales y deben adaptarse a las convenciones del proyecto.

### 4.1. Catálogo global de monedas

Entidad Currency:

- id: identificador.
- code: código alfabético ISO 4217 de tres caracteres.
- name: nombre de la moneda.
- symbol: símbolo de representación.
- precision: cantidad de decimales monetarios.
- active: disponibilidad global.
- Campos de auditoría según la arquitectura existente.

No debe incluir tenantId, dado que es un catálogo global.

El código ISO debe ser único globalmente.

### 4.2. Monedas por empresa

Entidad TenantCurrency o equivalente:

- id.
- tenantId.
- currencyId.
- enabled.
- Campos de auditoría existentes.

Debe existir una restricción única para la combinación tenantId + currencyId.

No duplicar el código ISO, el símbolo o la precisión dentro de la configuración empresarial.

### 4.3. Configuración monetaria de la empresa

Reutilizar la entidad de configuración empresarial cuando sea posible:

- baseCurrencyId.
- defaultCurrencyId.

Ambas referencias deben apuntar a monedas habilitadas para la empresa correspondiente.

Garantizar la unicidad de la moneda base y predeterminada por empresa mediante restricciones y operaciones transaccionales.

Evitar mantener la misma configuración en múltiples entidades.

## 5. Datos iniciales

Incorporar mediante migración o seed idempotente las siguientes monedas, utilizando las convenciones existentes:

| Código ISO | Nombre | Símbolo | Precisión |
|---|---|---|---:|
| USD | Dólar estadounidense | $ | 2 |
| EUR | Euro | € | 2 |
| VES | Bolívar venezolano | Bs. | 2 |
| COP | Peso colombiano | $ | 2 |
| MXN | Peso mexicano | $ | 2 |

El símbolo no debe utilizarse como identificador único.

La inicialización del catálogo global no debe habilitar automáticamente todas las monedas para cada empresa ni establecer EUR como moneda base.

Si la empresa aún no tiene configuración monetaria, mostrar un estado de configuración pendiente y permitir establecerla explícitamente.

## 6. Reglas de negocio

### 6.1. Catálogo global

- Una empresa no puede crear, editar ni eliminar monedas globales desde Creatix App.
- Solo las monedas globalmente disponibles pueden habilitarse para nuevas configuraciones.
- Proteger las referencias históricas a monedas previamente utilizadas.

### 6.2. Configuración empresarial

- Cada empresa administra exclusivamente sus monedas habilitadas.
- No permitir configurar una moneda base o predeterminada que no esté habilitada.
- Una misma moneda puede ser base y predeterminada.
- No permitir deshabilitar la moneda base.
- No permitir deshabilitar la moneda predeterminada mientras conserve dicha condición.
- Para deshabilitar la moneda predeterminada, primero debe asignarse otra moneda habilitada.
- No eliminar físicamente configuraciones monetarias referenciadas.
- Evaluar referencias y obligaciones financieras antes de deshabilitar monedas; conservar siempre la integridad histórica.
- La inicialización de moneda base y predeterminada debe realizarse de manera consistente y transaccional.

### 6.3. Protección de moneda base

Antes de modificar la moneda base:

1. Consultar desde el backend si existen operaciones financieras que dependan de la moneda base.
2. Si existen, rechazar la modificación.
3. Informar claramente el motivo al usuario.
4. No implementar mecanismos de bypass.
5. No convertir ni recalcular operaciones existentes.

Si todavía no existen módulos financieros implementados, documentar el punto de integración y preparar una validación extensible. No inventar tablas financieras ni implementar una validación que reporte falsamente que siempre es seguro cambiar la moneda base.

### 6.4. Moneda predeterminada

Podrá cambiarse por otra moneda habilitada.

El cambio afectará las selecciones iniciales futuras y no modificará transacciones históricas.

## 7. Backend

Implementar las capas correspondientes siguiendo la arquitectura existente:

- Entidades.
- Migraciones.
- Repositorios.
- DTOs.
- Servicios.
- Controladores.
- Validaciones.
- Mapeadores.
- Pruebas.

Operaciones funcionales:

- Consultar catálogo global.
- Consultar monedas y su configuración para la empresa autenticada.
- Consultar indicadores monetarios de la empresa.
- Habilitar moneda.
- Deshabilitar moneda.
- Establecer moneda base.
- Establecer moneda predeterminada.
- Consultar restricciones para modificar la moneda base.

Endpoints referenciales:

- GET /currencies
- GET /tenant/currencies
- PATCH /tenant/currencies/:currencyId/status
- PUT /tenant/currency-settings

Adaptar las rutas y contratos a las convenciones existentes.

La actualización de configuración deberá ser atómica cuando afecte varias condiciones monetarias.

No permitir inconsistencias por solicitudes concurrentes.

## 8. Paginación, búsqueda y filtros

Implementar paginación real desde el backend.

Parámetros funcionales:

- page.
- size.
- search.
- enabled.
- sort.

Permitir búsqueda por código ISO, nombre y símbolo.

Filtros:

- Todas las monedas.
- Habilitadas.
- No habilitadas.

Mostrar las monedas disponibles globalmente y las referencias históricas pertinentes, con su configuración particular para el tenant.

Los indicadores deben calcularse sobre el conjunto completo de monedas de la empresa y no únicamente sobre la página actual.

No cargar el catálogo completo para simular paginación en el frontend.

## 9. Seguridad y multi-tenant

Reutilizar los permisos existentes para catálogos:

- CATALOGS_VIEW.
- CATALOGS_MANAGE.

Si la arquitectura define permisos específicos para configuración financiera, revisar su aplicación antes de introducir nuevos permisos.

Obtener el tenant desde el contexto autenticado.

No confiar en tenantId enviado por el cliente.

El catálogo global es compartido, pero las monedas habilitadas, la moneda base y la moneda predeterminada deben ser independientes por empresa.

Todas las operaciones empresariales deben validar el tenant y los permisos.

No exponer operaciones de escritura del catálogo global a usuarios empresariales.

## 10. Auditoría

Integrar la auditoría CRX-010.

Registrar:

- Habilitación de moneda.
- Deshabilitación de moneda.
- Cambio de moneda base.
- Cambio de moneda predeterminada.

Incluir valores anteriores y nuevos, usuario, empresa y fecha según el mecanismo existente.

No implementar infraestructura de auditoría duplicada.

## 11. Frontend

Agregar la opción Monedas en:

Configuración → Catálogos → Monedas.

Reutilizar el diseño aprobado de los catálogos anteriores.

Componentes:

- Shell y navegación existentes.
- _catalog-page.scss.
- cx-drawer.
- cx-action-menu.
- Tabla.
- Paginador.
- Badges.
- Formularios.
- Confirmaciones.
- Toasts.

### 11.1. Vista principal

Título: Monedas.

Subtítulo: Gestiona las monedas disponibles para las operaciones de tu empresa.

Indicadores:

- Monedas habilitadas.
- Moneda base.
- Moneda predeterminada.

Acción principal:

Configurar monedas.

No incorporar un botón Nueva moneda porque los registros pertenecen al catálogo global.

### 11.2. Listado

Columnas:

- Código ISO.
- Moneda.
- Símbolo.
- Precisión.
- Uso en la empresa.
- Estado.
- Acciones.

En la columna Uso en la empresa, identificar:

- Base.
- Predeterminada.
- Ambas condiciones.
- Sin asignación especial.

En Estado:

- Habilitada.
- No habilitada.

### 11.3. Menú contextual

Mostrar las acciones aplicables:

- Habilitar.
- Deshabilitar.
- Establecer como moneda base.
- Establecer como predeterminada.

Deshabilitar acciones incompatibles con las reglas de negocio y mostrar su justificación.

No incluir eliminación ni edición de los datos globales.

### 11.4. Drawer lateral de configuración

Título: Configurar monedas.

Utilizar el mismo cx-drawer de los catálogos anteriores.

Incluir:

- Selector de moneda base.
- Selector de moneda predeterminada.
- Información de las monedas habilitadas.
- Mensajes de protección financiera.
- Botón Cancelar.
- Botón Guardar cambios.

Los selectores deben mostrar únicamente monedas habilitadas.

Si el catálogo crece, reutilizar selectores con búsqueda y carga paginada.

Cuando la moneda base esté protegida, mostrar el selector bloqueado y explicar la existencia de operaciones financieras.

La configuración predeterminada debe poder editarse independientemente del bloqueo de la moneda base.

### 11.5. Confirmaciones

Solicitar confirmación antes de:

- Cambiar la moneda base.
- Deshabilitar una moneda.

Mostrar el impacto de la modificación sin afirmar que se convertirán operaciones existentes.

### 11.6. Estados de interfaz

Contemplar:

- Carga inicial.
- Resultados vacíos.
- Configuración monetaria pendiente.
- Búsqueda sin resultados.
- Errores de comunicación.
- Restricciones financieras.
- Guardado en progreso.
- Guardado exitoso.
- Permisos de solo lectura.
- Diseño responsive y accesibilidad.

Actualizar listado e indicadores después de cada modificación exitosa.

## 12. Pruebas

Validar:

- Unicidad global del código ISO.
- Inicialización idempotente del catálogo.
- Habilitación de monedas por empresa.
- Aislamiento entre tenants.
- Selección de moneda base.
- Selección de moneda predeterminada.
- Coincidencia válida entre moneda base y predeterminada.
- Rechazo de monedas no habilitadas.
- Protección de moneda base con operaciones financieras.
- Rechazo de deshabilitación de moneda base o predeterminada.
- Protección de referencias históricas.
- Paginación, búsqueda y filtros.
- Permisos.
- Auditoría.
- Consistencia ante solicitudes concurrentes.
- Ausencia de modificación de transacciones históricas.

## 13. Criterios de aceptación

- Existe un catálogo global de monedas con código ISO, símbolo y precisión.
- Cada empresa puede habilitar sus propias monedas.
- Cada empresa puede configurar moneda base y predeterminada.
- No se impone EUR ni otra moneda específica a todos los tenants.
- La moneda base está protegida cuando existen operaciones financieras.
- Las referencias históricas se conservan.
- El listado utiliza paginación real.
- La interfaz reutiliza los patrones aprobados de Creatix App.
- Las operaciones están auditadas.
- Los casos positivos y negativos están cubiertos por pruebas.
- No se desarrolla Creatix Admin.

## 14. Referencias y documentación

Prototipo:

docs/prototypes/currencies-management.html

Prompt:

docs/prompts/sprint-02/CREAT-9.md

Actualizar AGENTS.md y la documentación pertinente conforme a las decisiones tomadas.

## 15. Restricciones

- No duplicar entidades o infraestructura existente.
- No implementar funcionalidades de historias posteriores.
- No agregar dependencias innecesarias.
- No utilizar datos simulados en producción.
- No modificar monedas globales desde el tenant.
- No modificar estados de Jira.
- No realizar commits ni pushes sin autorización.

Al finalizar, entregar:

- Archivos creados y modificados.
- Migraciones.
- Endpoints.
- Componentes reutilizados.
- Pruebas ejecutadas y resultados.
- Decisiones técnicas.
- Restricciones financieras implementadas.
- Integraciones pendientes.
- Desviaciones respecto al alcance.