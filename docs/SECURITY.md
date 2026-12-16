# Seguridad

## Estado actual

Se implementaron JWT, refresh tokens con hash SHA-256 y bcrypt para contraseñas. Las rutas `/tenants` requieren JWT.

## Riesgos e implementaciones pendientes

- El login acepta `tenantId` y valida membresía activa.
- El refresh valida tenant activo y membresía activa.
- Existen roles básicos de plataforma y roles de tenant.
- `/tenants` filtra por membresía activa.
- Para catálogos se valida el permiso granular y se limita cada operación al tenant activo.
- El refresh token no tiene FK reales ni rotación con detección de reutilización.
- La API requiere `JWT_ACCESS_SECRET` y `DB_PASSWORD` en el entorno. El seed requiere `SEED_ADMIN_PASSWORD`. Docker Compose lee `.env`, que Git ignora.

## Acuerdos obligatorios

- Empresa representa tenant.
- El usuario puede pertenecer a múltiples empresas.
- Los roles pueden diferir por empresa.
- Los permisos de plataforma son independientes de los empresariales.
- El backend debe validar contexto empresarial.
- Las operaciones deben incluir pruebas negativas entre tenants.
- Estados previstos: `PENDING`, `ACTIVE`, `INACTIVE`, `SUSPENDED`.
- Suspender no elimina datos históricos.

## Catálogos maestros

| Rol | `CATALOGS_VIEW` | `CATALOGS_MANAGE` |
|---|---|---|
| OWNER | Sí | Sí |
| ADMIN | Sí | Sí |
| MEMBER | Sí | No |
| VIEWER | No | No |

Cada operación toma el tenant del JWT, comprueba que la empresa esté activa y consulta la membresía actual. El cliente no envía el tenant. Los identificadores de otro tenant no se exponen en lecturas o mutaciones. La FK compuesta protege la relación padre-hijo y los cambios quedan vinculados al actor dentro de la transacción.

Cada definición y valor de atributo pertenece a una empresa. CRX-014 acota el listado, el detalle y las escrituras al tenant activo y al atributo correspondiente. PostgreSQL comprueba la pertenencia al mismo tenant mediante la clave compuesta. Las mutaciones del catálogo se serializan por empresa y guardan su auditoría en la misma transacción.

En Colores, los listados generales y de activos, el detalle y los indicadores se acotan a la empresa activa del JWT. Los administradores usan `CATALOGS_MANAGE` para las mutaciones. Los eventos guardan actor y tenant junto con los cambios de datos, tipo, tonos o estado dentro de la transacción.

En Técnicas, `CATALOGS_VIEW` habilita los listados paginados y el detalle, y `CATALOGS_MANAGE` habilita las mutaciones. El backend valida el tenant activo y la membresía vigente en cada operación. Los UUID de otra empresa devuelven `404` a un usuario autorizado en su propia empresa. El alta registra los datos iniciales y la edición o el cambio de estado guardan sus valores anteriores y posteriores con el actor y tenant en la misma transacción.

En Unidades de medida, OWNER y ADMIN administran las unidades de la empresa activa. MEMBER consulta las estándar y las de su empresa. Todo rol empresarial recibe `403` al intentar modificar una estándar. Las referencias de Atributos Medida se validan en el backend y PostgreSQL para impedir asociaciones con unidades ajenas o inactivas. Las mutaciones de unidades y sus eventos de auditoría se guardan en la misma transacción.

## Plantillas empresariales

La empresa activa se obtiene del JWT. Consultar contenido, previsualizar e inspeccionar el historial requiere `CATALOGS_VIEW`. Confirmar exige `CATALOGS_MANAGE`. El backend filtra las asociaciones y aplicaciones por empresa y valida cada destino en el repositorio de su catálogo. Las unidades estándar son la referencia global autorizada. [CRX-026](sprints/sprint-02/CRX-026.md).
