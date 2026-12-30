# Arquitectura

## Aplicaciones

- `back/`: API NestJS 11 y monolito modular.
- `front/`: Creatix App con Angular 21.
- `libs/components/`: componentes reutilizables Angular con prefijo `cx`.

## Stack real

- Angular 21.2.
- NestJS 11.
- PostgreSQL 17.
- TypeORM 0.3.
- TypeScript.
- SCSS.
- Docker Compose.
- Swagger.
- JWT con access y refresh tokens.

## Backend

El backend usa un monolito modular. Los módulos actuales son `auth`, `tenants` y `catalogs`. Este último aloja categorías, atributos, valores de selección, colores, técnicas y ubicaciones de personalización, unidades de medida y monedas. Reutiliza la autorización y auditoría de `tenants` y exporta el servicio de unidades para conversiones y validación de referencias. La organización futura prevista separa `auth`, `identity`, `platform`, `business` y `common`.

Ubicaciones, Técnicas, Modalidades de entrega, Canales de venta y Motivos de cancelación y devolución comparten la consulta paginada y las mutaciones transaccionales de catálogos empresariales. Conservan entidades, validaciones y contratos propios. Modalidades y Motivos declaran sus campos adicionales para detectar y auditar cambios. Motivos agrega el filtro por tipo y una clave compuesta que protege la clasificación histórica. [ADR-0005](decisions/ADR-0005-proteccion-del-tipo-de-motivo.md).

Configuración relevante:

- Prefijo global `/api`.
- Swagger en `/docs`.
- `synchronize: false`.
- Migraciones controladas por TypeORM.
- CORS configurable mediante `CORS_ORIGIN` (lista separada por comas, por defecto `http://localhost:4200`, con `credentials: true` y métodos `GET, POST, PUT, PATCH, DELETE, OPTIONS`).
- Validación global con `ValidationPipe`.

## Frontend

El frontend usa componentes standalone y lazy loading. Las rutas operativas están protegidas por `authGuard`. La navegación inferior flotante es el patrón acordado para Creatix App.

## Datos y multi-tenancy

La migración inicial crea `tenants`, `users` y `refresh_tokens`. Las migraciones posteriores añaden membresías empresariales, permisos por rol en la aplicación y entidades acotadas al tenant activo. Catálogos valida la membresía antes de operar y restringe los padres al mismo tenant también en PostgreSQL.

## Configuración monetaria

Catálogos expone monedas globales de solo lectura y preferencias en la empresa activa. Las escrituras monetarias usan el bloqueo de la fila de `tenants`, un contrato de validación financiera y la auditoría transaccional de CRX-010. [ADR-0003](decisions/ADR-0003-configuracion-monetaria-empresarial.md).

## Tasas de cambio

CRX-021 incorpora a Catálogos el registro manual y la sincronización. El módulo raíz inicializa `ScheduleModule` una sola vez y Catálogos registra los trabajos en `SchedulerRegistry`. Un bloqueo de sesión PostgreSQL coordina las réplicas y la actualización explícita. Las lecturas comunes se obtienen fuera de transacción. Las revisiones, las incorporaciones empresariales y su auditoría se guardan en una transacción bajo las reglas de CRX-020. [ADR-0004](decisions/ADR-0004-sincronizacion-de-tasas-de-cambio.md).

## Futuro

Creatix Admin podrá agregarse como aplicación independiente sin reconstruir el backend. Las operaciones administrativas protegidas pueden exponerse inicialmente mediante Swagger.

## Productos

El módulo NestJS `products` reutiliza autorización empresarial, catálogos maestros y auditoría de CRX-010. El producto y su variante interna se crean en la misma transacción. Angular separa el listado y su drawer de la ficha con rutas hijas. [ADR-0007](decisions/ADR-0007-identidad-de-productos-y-variantes.md).

Las rutas hijas de Ola 2 comparten el componente `ProductConfigurationComponent`. La API de configuración consulta por tenant y producto y usa el mismo bloqueo empresarial en las escrituras sobre atributos, pares de personalización y equivalencias. [ADR-0008](decisions/ADR-0008-configuracion-de-productos.md).

Ola 3 incorpora un servicio de Variantes con validación de elecciones, generación parcial y cambio transaccional de modo. Dimensiones reutiliza la asociación de Personalización y su pantalla de configuración. [ADR-0009](decisions/ADR-0009-variantes-y-dimensiones.md).

Ola 4 añade los servicios de identificadores de variante, imágenes privadas de catálogo y composición comercial de kits. Los tres comparten el bloqueo empresarial, la auditoría de CRX-010 y la consulta de nombres de variantes. Angular reutiliza `ProductImagePreviewComponent` en portada, tabla y detalle. El componente obtiene el binario con la sesión y libera la URL de objeto al cambiar de imagen o cerrar la vista. [ADR-0010](decisions/ADR-0010-identificadores-imagenes-y-componentes.md).

Ola 5 integra la navegación de la ficha y agrega una lectura paginada de `audit_logs` por empresa y producto. Productos autoriza la consulta con Catálogos y el servicio de auditoría de Tenants. Las escrituras reutilizan los eventos transaccionales de CRX-010 y guardan el UUID de producto para recuperar el historial desde una sola consulta. [ADR-0011](decisions/ADR-0011-historial-de-productos.md).

## Plantillas empresariales

Catálogos aloja las definiciones globales versionadas, el plan de aprovisionamiento y los resultados empresariales. La vista previa usa una instantánea PostgreSQL. La aplicación recalcula el plan bajo el bloqueo empresarial de los CRUD, usa los servicios de destino con el gestor de transacción compartido y correlaciona CRX-010 con el UUID de la ejecución. [ADR-0006](decisions/ADR-0006-aprovisionamiento-de-plantillas.md).
