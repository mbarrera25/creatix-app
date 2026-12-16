# CREAT-8 | CRX-019 — Ubicaciones de personalización

## 1. Contexto

- Proyecto: Cielo Print.
- Sprint: 2.
- Módulo: Configuración → Catálogos.
- Historia: CREAT-8.
- Requerimiento: CRX-019.
- Prioridad: Alta.
- Story points: 3.

Antes de implementar, revisar la historia CREAT-8, la arquitectura actual del proyecto y las implementaciones existentes de CREAT-6 (Unidades), CREAT-7 (Materiales) y los catálogos de Técnicas y Colores.

Reutilizar los patrones arquitectónicos, visuales y funcionales existentes. No crear componentes genéricos duplicados.

## 2. Objetivo funcional

Implementar un catálogo reutilizable de ubicaciones de personalización que permita identificar las zonas físicas de un producto donde se puede aplicar un diseño, estampado, bordado u otra técnica de personalización.

Ejemplos:

- Pecho izquierdo.
- Pecho derecho.
- Frente completo.
- Espalda completa.
- Manga izquierda.
- Manga derecha.
- Frontal.
- Lateral.
- Posterior.
- Envolvente.
- Punta inferior.

Las ubicaciones serán utilizadas posteriormente en la configuración de productos personalizables y en la gestión de pedidos.

## 3. Alcance

Implementar:

- Listado paginado.
- Búsqueda por nombre y código.
- Filtro por estado.
- Registro de ubicaciones.
- Edición de ubicaciones.
- Activación y desactivación.
- Validaciones de unicidad.
- Seguridad multi-tenant.
- Permisos.
- Auditoría.
- Estados de carga, error y resultados vacíos.

Fuera del alcance:

- Asociación de ubicaciones a productos o categorías.
- Dimensiones máximas de estampado.
- Asociación de técnicas a ubicaciones.
- Diseños y archivos gráficos.
- Precios adicionales por ubicación.
- Gestión de pedidos.
- Inventario y costos.
- Editor visual de personalizaciones.

Estas funcionalidades deberán implementarse en sus historias correspondientes.

## 4. Modelo de datos

Crear la entidad de ubicaciones de personalización siguiendo las convenciones de nomenclatura y persistencia del proyecto.

Campos funcionales propuestos:

| Campo | Tipo | Requerido |
|---|---|---|
| id | Identificador según arquitectura | Sí |
| tenantId | Identificador del tenant | Sí |
| code | String, máximo 30 caracteres | Sí |
| name | String, máximo 100 caracteres | Sí |
| description | String, máximo 255 caracteres | No |
| active | Boolean | Sí |
| createdAt | Fecha de creación | Sí |
| updatedAt | Fecha de actualización | Sí |

Incorporar los campos de auditoría adicionales que utilicen las entidades existentes.

No duplicar campos heredados de entidades base.

## 5. Reglas de negocio

1. Cada ubicación debe pertenecer exclusivamente a un tenant.
2. El código debe ser único dentro del tenant, independientemente de su estado.
3. El nombre debe ser único dentro del tenant, ignorando diferencias entre mayúsculas y minúsculas y espacios externos.
4. Eliminar espacios innecesarios antes de guardar.
5. Normalizar el código según las convenciones de los catálogos existentes.
6. Las nuevas ubicaciones estarán activas por defecto.
7. Una ubicación inactiva no podrá seleccionarse en nuevas asociaciones futuras.
8. La desactivación no debe afectar la integridad de las referencias históricas.
9. No implementar eliminación física.
10. No crear registros predeterminados automáticamente salvo que exista un mecanismo de inicialización aprobado para catálogos.

## 6. Backend

Implementar las capas correspondientes utilizando la arquitectura existente:

- Entidad.
- Migración de base de datos.
- Repositorio.
- DTOs.
- Servicio.
- Controlador.
- Mapeadores, cuando corresponda.
- Validaciones.
- Pruebas.

Operaciones requeridas:

- Consultar ubicaciones con paginación.
- Consultar una ubicación por ID.
- Crear una ubicación.
- Actualizar una ubicación.
- Cambiar su estado.

Utilizar el prefijo y las convenciones REST existentes. Como referencia funcional:

- GET /customization-locations
- GET /customization-locations/:id
- POST /customization-locations
- PUT /customization-locations/:id
- PATCH /customization-locations/:id/status

Adaptar las rutas definitivas a los patrones reales del proyecto.

### Paginación

La búsqueda, el filtrado y el ordenamiento deben ejecutarse en el backend.

Reutilizar el contrato de paginación existente.

Parámetros funcionales:

- page.
- size.
- search.
- active.
- sort, cuando esté soportado por el patrón existente.

Ordenamiento predeterminado por nombre ascendente.

No descargar todos los registros para paginarlos en el frontend.

Los indicadores generales deben representar el catálogo completo del tenant y no únicamente los resultados de la página actual.

## 7. Seguridad y multi-tenant

Reutilizar:

- CATALOGS_VIEW: consulta del catálogo.
- CATALOGS_MANAGE: creación, edición y cambio de estado.

Obtener el tenant desde el contexto autenticado.

No confiar en un tenantId enviado por el cliente.

Todas las operaciones de lectura, escritura, validación de unicidad y cambio de estado deben estar limitadas al tenant autenticado.

Impedir accesos cruzados entre tenants.

Ocultar o deshabilitar las acciones de modificación cuando el usuario no tenga permisos, sin sustituir las validaciones del backend.

## 8. Auditoría

Integrar la funcionalidad de auditoría existente correspondiente a CRX-010.

Registrar:

- Creación.
- Modificación.
- Activación.
- Desactivación.

Utilizar los mecanismos existentes para identificar al usuario responsable, tenant, fecha y cambios realizados.

No implementar un sistema de auditoría independiente.

## 9. Frontend

Agregar la opción Ubicaciones de personalización al directorio de Configuración → Catálogos.

Mantener el shell y sistema visual existentes.

Reutilizar:

- Layout utilizado en Usuarios y Catálogos.
- _catalog-page.scss.
- cx-action-menu.
- cx-drawer.
- Componentes de tabla.
- Badges de estado.
- Paginador.
- Diálogos de confirmación.
- Notificaciones y toasts.

### Vista principal

Breadcrumb:

Configuración / Catálogos / Ubicaciones de personalización.

Encabezado:

- Título: Ubicaciones de personalización.
- Subtítulo: Gestiona las zonas de los productos donde se pueden aplicar diseños y personalizaciones.
- Botón: Nueva ubicación.

Indicadores:

- Total de ubicaciones.
- Ubicaciones activas.
- Ubicaciones inactivas.

Filtros:

- Búsqueda por nombre o código.
- Estado: Todos, Activos, Inactivos.
- Limpiar filtros.

Columnas:

- Código.
- Nombre.
- Descripción.
- Estado.
- Acciones.

Acciones contextuales:

- Editar.
- Activar o desactivar, según el estado actual.

Implementar paginación y selector de cantidad de registros conforme a los catálogos existentes.

### Drawer de creación y edición

Campos:

- Código.
- Nombre.
- Descripción.
- Estado.

Botones:

- Cancelar.
- Guardar ubicación / Guardar cambios.

Mostrar mensajes de validación debajo de cada campo.

Impedir envíos duplicados durante el guardado.

Actualizar el listado y los indicadores después de una operación exitosa, conservando los filtros aplicados cuando corresponda.

### Confirmaciones

Solicitar confirmación antes de activar o desactivar una ubicación.

Al desactivar, informar que la ubicación dejará de estar disponible para nuevas configuraciones, sin eliminar sus referencias históricas.

### Estados de interfaz

Contemplar:

- Carga inicial.
- Carga durante consultas.
- Catálogo sin registros.
- Búsqueda sin resultados.
- Error de comunicación.
- Guardado en progreso.
- Guardado exitoso.
- Conflictos de unicidad.
- Diseño responsive.
- Navegación por teclado y accesibilidad.

## 10. Pruebas

Agregar pruebas siguiendo la infraestructura existente.

Validar:

- Creación correcta.
- Campos obligatorios.
- Longitudes máximas.
- Código duplicado.
- Nombre duplicado.
- Edición.
- Activación y desactivación.
- Búsqueda.
- Filtrado.
- Paginación.
- Permisos de consulta y modificación.
- Aislamiento entre tenants.
- Registro de auditoría.
- Manejo de errores.
- Actualización de indicadores.

## 11. Criterios de aceptación

- El usuario autorizado puede gestionar ubicaciones desde Catálogos.
- Los registros se presentan mediante paginación real del backend.
- Es posible buscar por nombre o código.
- Es posible filtrar por estado.
- No se permiten nombres o códigos duplicados dentro del mismo tenant.
- Una ubicación puede activarse o desactivarse sin eliminación física.
- Los usuarios sin permisos de gestión no pueden modificar registros.
- Ningún tenant puede acceder a registros de otro tenant.
- Las operaciones quedan auditadas.
- La interfaz mantiene consistencia con los catálogos anteriores.
- Las pruebas, compilaciones y validaciones existentes deben finalizar correctamente.

## 12. Referencia visual y documentación

Utilizar como referencia:

docs/prototypes/customization-locations-management.html

Guardar este prompt en:

docs/prompts/sprint-02/CREAT-8.md

El prototipo es una referencia de comportamiento y diseño. No trasladar directamente sus estilos o JavaScript a producción cuando existan componentes reutilizables.

## 13. Restricciones de implementación

- No modificar funcionalidades ajenas a CREAT-8.
- No anticipar funcionalidades correspondientes a productos, variantes o pedidos.
- No duplicar componentes, permisos ni infraestructura.
- No utilizar datos simulados en producción.
- No sustituir la paginación real por paginación local.
- No modificar contratos existentes sin justificación.
- No cambiar estados de Jira ni realizar commits o pushes sin autorización.

Al finalizar, entregar un resumen con:

- Archivos creados y modificados.
- Migraciones.
- Endpoints implementados.
- Componentes reutilizados.
- Pruebas ejecutadas y resultados.
- Decisiones técnicas.
- Desviaciones respecto al alcance.
- Bloqueos o tareas pendientes.