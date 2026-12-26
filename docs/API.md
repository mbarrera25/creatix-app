# API

## Prefijo y documentación

- Prefijo global: `/api`.
- Swagger: `/docs`.
- Autenticación: Bearer JWT.

## Endpoints implementados

| Método | Ruta | Acceso | Descripción |
|---|---|---|---|
| POST | `/api/auth/login` | Público | Inicia sesión |
| POST | `/api/auth/refresh` | Público | Renueva sesión |
| POST | `/api/auth/logout` | Público | Revoca refresh token |
| GET | `/api/auth/me` | JWT | Devuelve payload JWT |
| GET | `/api/tenants` | JWT | Lista tenants |
| GET | `/api/tenants/:id` | JWT | Obtiene tenant por ID |
| POST | `/api/tenants` | JWT + rol de plataforma | Crea tenant PENDING y asigna owner |
| GET | `/api/tenants/active` | JWT | Devuelve el tenant activo y su membresía |
| PATCH | `/api/tenants/active` | JWT + OWNER/ADMIN | Actualiza configuración general del tenant activo |
| GET | `/api/tenants/active/users` | JWT + OWNER/ADMIN | Lista usuarios de la empresa activa |
| POST | `/api/tenants/active/users` | JWT + OWNER/ADMIN | Crea o agrega un usuario a la empresa |
| PATCH | `/api/tenants/active/users/:memberUserId` | JWT + OWNER/ADMIN | Cambia el rol empresarial |
| PATCH | `/api/tenants/active/users/:memberUserId/deactivate` | JWT + OWNER/ADMIN | Desactiva una membresía |
| GET | `/api/tenants/active/permissions` | JWT | Devuelve rol y permisos actuales del usuario |
| Página frontend | `/roles-permisos` | JWT | Muestra la matriz visual de roles y permisos |
| POST | `/api/auth/switch-tenant` | JWT | Cambia la empresa activa emitida en el JWT |
| PATCH | `/api/auth/profile` | JWT | Actualiza perfil personal |
| GET | `/api/tenants/active/branches` | JWT | Lista sucursales activas |
| POST | `/api/tenants/active/branches` | JWT + OWNER/ADMIN | Crea sucursal |
| PATCH | `/api/tenants/active/branches/:branchId` | JWT + OWNER/ADMIN | Actualiza sucursal |
| PATCH | `/api/tenants/active/branches/:branchId/deactivate` | JWT + OWNER/ADMIN | Desactiva sucursal |
| GET | `/api/tenants/active/audit` | JWT + OWNER/ADMIN | Lista eventos recientes |
| GET | `/api/tenants/active/catalogs/product-categories` | `CATALOGS_VIEW` | Lista categorías activas e inactivas de la empresa activa |
| POST | `/api/tenants/active/catalogs/product-categories` | `CATALOGS_MANAGE` | Crea una categoría principal o subcategoría |
| PATCH | `/api/tenants/active/catalogs/product-categories/:id` | `CATALOGS_MANAGE` | Edita campos, cambia de principal o cambia el estado |
| PATCH | `/api/tenants/active/catalogs/product-categories/:id/status` | `CATALOGS_MANAGE` | Activa o desactiva mediante `{ "isActive": true }` o `false` |
| GET | `/api/tenants/active/catalogs/product-attributes` | `CATALOGS_VIEW` | Lista atributos activos e inactivos de la empresa activa |
| POST | `/api/tenants/active/catalogs/product-attributes` | `CATALOGS_MANAGE` | Crea una definición de atributo |
| PATCH | `/api/tenants/active/catalogs/product-attributes/:id` | `CATALOGS_MANAGE` | Edita la definición o cambia su estado |
| PATCH | `/api/tenants/active/catalogs/product-attributes/:id/status` | `CATALOGS_MANAGE` | Activa o desactiva mediante un booleano `isActive` |
| GET | `/api/tenants/active/catalogs/product-attributes/value-attributes` | `CATALOGS_VIEW` | Pagina atributos de selección con cantidad de valores |
| GET | `/api/tenants/active/catalogs/product-attributes/:attributeId/values` | `CATALOGS_VIEW` | Pagina valores y devuelve indicadores del atributo |
| GET | `/api/tenants/active/catalogs/product-attributes/:attributeId/values/:valueId` | `CATALOGS_VIEW` | Consulta un valor |
| POST | `/api/tenants/active/catalogs/product-attributes/:attributeId/values` | `CATALOGS_MANAGE` | Crea un valor |
| PATCH | `/api/tenants/active/catalogs/product-attributes/:attributeId/values/:valueId` | `CATALOGS_MANAGE` | Edita un valor |
| PATCH | `/api/tenants/active/catalogs/product-attributes/:attributeId/values/:valueId/status` | `CATALOGS_MANAGE` | Activa o desactiva un valor |
| PATCH | `/api/tenants/active/catalogs/product-attributes/:attributeId/values/reorder` | `CATALOGS_MANAGE` | Mueve un valor una posición |
| GET | `/api/tenants/active/catalogs/product-colors` | `CATALOGS_VIEW` | Lista paginada de colores con indicadores |
| GET | `/api/tenants/active/catalogs/product-colors/active` | `CATALOGS_VIEW` | Lista paginada de colores activos para nuevas asociaciones |
| GET | `/api/tenants/active/catalogs/product-colors/:id` | `CATALOGS_VIEW` | Consulta un color activo o inactivo |
| POST | `/api/tenants/active/catalogs/product-colors` | `CATALOGS_MANAGE` | Crea un color sólido, multicolor o estampado |
| PATCH | `/api/tenants/active/catalogs/product-colors/:id` | `CATALOGS_MANAGE` | Edita definición, apariencia o estado de un color |
| PATCH | `/api/tenants/active/catalogs/product-colors/:id/status` | `CATALOGS_MANAGE` | Activa o desactiva un color |
| GET | `/api/tenants/active/catalogs/personalization-techniques` | `CATALOGS_VIEW` | Lista paginada con indicadores de técnicas |
| GET | `/api/tenants/active/catalogs/personalization-techniques/active` | `CATALOGS_VIEW` | Lista paginada de técnicas activas para nuevas asociaciones |
| GET | `/api/tenants/active/catalogs/personalization-techniques/:id` | `CATALOGS_VIEW` | Consulta una técnica activa o inactiva por UUID |
| POST | `/api/tenants/active/catalogs/personalization-techniques` | `CATALOGS_MANAGE` | Crea una técnica |
| PATCH | `/api/tenants/active/catalogs/personalization-techniques/:id` | `CATALOGS_MANAGE` | Edita datos o estado |
| PATCH | `/api/tenants/active/catalogs/personalization-techniques/:id/status` | `CATALOGS_MANAGE` | Activa o desactiva una técnica |
| GET | `/api/tenants/active/catalogs/units-of-measure` | `CATALOGS_VIEW` | Pagina unidades disponibles y devuelve indicadores y bases |
| GET | `/api/tenants/active/catalogs/units-of-measure/active` | `CATALOGS_VIEW` | Pagina unidades activas y permite filtrar por magnitud |
| GET | `/api/tenants/active/catalogs/units-of-measure/:id` | `CATALOGS_VIEW` | Consulta una unidad accesible por UUID |
| POST | `/api/tenants/active/catalogs/units-of-measure` | `CATALOGS_MANAGE` | Crea una unidad empresarial |
| PATCH | `/api/tenants/active/catalogs/units-of-measure/:id` | `CATALOGS_MANAGE` | Edita una unidad empresarial |
| PATCH | `/api/tenants/active/catalogs/units-of-measure/:id/status` | `CATALOGS_MANAGE` | Activa o desactiva una unidad empresarial |
| GET | `/api/tenants/active/catalogs/customization-locations` | `CATALOGS_VIEW` | Lista paginada con indicadores de ubicaciones |
| GET | `/api/tenants/active/catalogs/customization-locations/:id` | `CATALOGS_VIEW` | Consulta una ubicación por UUID en cualquier estado |
| POST | `/api/tenants/active/catalogs/customization-locations` | `CATALOGS_MANAGE` | Crea una ubicación |
| PATCH | `/api/tenants/active/catalogs/customization-locations/:id` | `CATALOGS_MANAGE` | Edita los campos enviados |
| PATCH | `/api/tenants/active/catalogs/customization-locations/:id/status` | `CATALOGS_MANAGE` | Activa o desactiva una ubicación |
| GET | `/api/tenants/active/catalogs/delivery-methods` | `CATALOGS_VIEW` | Pagina modalidades con indicadores empresariales |
| GET | `/api/tenants/active/catalogs/delivery-methods/:id` | `CATALOGS_VIEW` | Consulta una modalidad por UUID en cualquier estado |
| POST | `/api/tenants/active/catalogs/delivery-methods` | `CATALOGS_MANAGE` | Crea una modalidad |
| PATCH | `/api/tenants/active/catalogs/delivery-methods/:id` | `CATALOGS_MANAGE` | Edita los campos enviados |
| PATCH | `/api/tenants/active/catalogs/delivery-methods/:id/status` | `CATALOGS_MANAGE` | Activa o desactiva mediante `isActive` |
| GET | `/api/tenants/active/catalogs/sales-channels` | `CATALOGS_VIEW` | Pagina canales con indicadores empresariales |
| GET | `/api/tenants/active/catalogs/sales-channels/:id` | `CATALOGS_VIEW` | Consulta un canal por UUID en cualquier estado |
| POST | `/api/tenants/active/catalogs/sales-channels` | `CATALOGS_MANAGE` | Crea un canal |
| PATCH | `/api/tenants/active/catalogs/sales-channels/:id` | `CATALOGS_MANAGE` | Edita los campos enviados |
| PATCH | `/api/tenants/active/catalogs/sales-channels/:id/status` | `CATALOGS_MANAGE` | Activa o desactiva mediante `isActive` |
| GET | `/api/tenants/active/catalogs/cancellation-return-reasons` | `CATALOGS_VIEW` | Pagina motivos con indicadores empresariales |
| GET | `/api/tenants/active/catalogs/cancellation-return-reasons/:id` | `CATALOGS_VIEW` | Consulta un motivo por UUID en cualquier estado |
| POST | `/api/tenants/active/catalogs/cancellation-return-reasons` | `CATALOGS_MANAGE` | Crea un motivo |
| PATCH | `/api/tenants/active/catalogs/cancellation-return-reasons/:id` | `CATALOGS_MANAGE` | Edita los campos enviados |
| PATCH | `/api/tenants/active/catalogs/cancellation-return-reasons/:id/status` | `CATALOGS_MANAGE` | Activa o desactiva mediante `isActive` |

## Contratos parciales

`LoginDto` acepta `email`, `password` y `tenantId` opcional.

`CreateTenantDto` acepta `name`, `slug` y `ownerUserId`.

### Modalidades de entrega

El alta requiere `code` (30 caracteres), `name` (100) y los booleanos `requiresAddress`, `requiresDate`, `allowsAdditionalCost` y `requiresTracking`. Admite `description` (255 o `null`) e `isActive` (activo por defecto). La edición parcial conserva los campos omitidos. El cuerpo de `PATCH :id/status` es `{ "isActive": false }` o `{ "isActive": true }`.

El listado acepta `search` por nombre o código, `status=active|inactive`, `page` y `pageSize=10|20|50`. Ordena por nombre ascendente y UUID y devuelve `items`, `total`, `page`, `pageSize`, `totalPages` y `stats`. Los tres indicadores de `stats` cubren todo el catálogo de la empresa.

La API devuelve `400` por campos inválidos, `403` por falta de permiso, `404` por UUID ajeno o inexistente y `409` por nombre o código duplicado. La auditoría registra `DELIVERY_METHOD_CREATED`, `DELIVERY_METHOD_UPDATED`, `DELIVERY_METHOD_ACTIVATED` y `DELIVERY_METHOD_DEACTIVATED`. Los cambios de datos y de estado de una misma edición generan sus respectivos eventos en la transacción de escritura.

### Canales de venta

El alta requiere `code` (hasta 30 caracteres) y `name` (100). Admite `description` (255 o `null`) e `isActive` (activo por defecto). La edición parcial conserva los campos omitidos. El cambio de estado dedicado recibe un booleano `isActive`.

El listado acepta `search` por nombre o código, `status=active|inactive`, `page`, `pageSize=10|20|50` y `sort=name|-name`. El orden predeterminado es nombre ascendente, con UUID como desempate. Devuelve `items`, `total`, `page`, `pageSize`, `totalPages` y `stats` del catálogo completo del tenant.

La API devuelve `400` por datos inválidos, `403` por falta de permiso, `404` por UUID ajeno o inexistente y `409` por duplicados. La auditoría registra `SALES_CHANNEL_CREATED`, `SALES_CHANNEL_UPDATED`, `SALES_CHANNEL_ACTIVATED` y `SALES_CHANNEL_DEACTIVATED`.

### Motivos de cancelación y devolución

El alta requiere `code` (hasta 30 caracteres), `name` (100), `type` (`CANCELLATION` o `RETURN`) y el booleano `requiresObservations`. Admite `description` (255 o `null`) e `isActive` (activo por defecto). La edición parcial conserva los campos omitidos.

El listado acepta `search`, `type=CANCELLATION|RETURN`, `status=active|inactive`, `page`, `pageSize=10|20|50` y `sort=name|-name`. Los filtros se combinan antes de paginar y los indicadores se calculan sobre todo el catálogo empresarial. Los registros devuelven `isTypeLocked`, calculado a partir del uso histórico. Cambiar un tipo protegido devuelve `409` con `code: REASON_TYPE_LOCKED` y `currentType`. Un conflicto por nombre o código del mismo tipo devuelve `409` con su mensaje de campo.

Auditoría registra `CANCELLATION_RETURN_REASON_CREATED`, `CANCELLATION_RETURN_REASON_UPDATED`, `CANCELLATION_RETURN_REASON_ACTIVATED` y `CANCELLATION_RETURN_REASON_DEACTIVATED`. El evento de edición incluye el antes y después del tipo y de `requiresObservations` cuando cambian.

### Categorías

El alta requiere `name` y `code`. Admite `parentId` de tipo UUID o nulo, `description`, `icon` (`folder`, `layers`, `box` o `tag`), `sortOrder` entero de 0 a 999 e `isActive` booleano. El orden predeterminado es 0 y el estado inicial es activo. En la edición, enviar `parentId: null` promueve una subcategoría a principal. Omitir el campo conserva el valor.

El listado devuelve los registros ordenados por `sortOrder`, `name` e `id`. El frontend aplica búsqueda por nombre y código, filtros y paginación por grupo principal. La API devuelve `400` ante entradas inválidas, `403` si faltan permisos, `404` si una categoría o su posible padre no pertenece a la empresa y `409` por duplicados o incompatibilidad de jerarquía o estado.

Los eventos de auditoría de categoría son `PRODUCT_CATEGORY_CREATED`, `PRODUCT_CATEGORY_UPDATED`, `PRODUCT_CATEGORY_PARENT_CHANGED`, `PRODUCT_CATEGORY_ACTIVATED` y `PRODUCT_CATEGORY_DEACTIVATED`. No hay endpoint de borrado físico.

### Atributos

El alta requiere `name`, `code` y `type` (`TEXT`, `NUMBER`, `SELECT`, `COLOR`, `REFERENCE`, `BOOLEAN` o `MEASURE`). Para `MEASURE` se envía el UUID `unitOfMeasureId` de una unidad activa disponible. Al pasar de Medida a otro tipo, enviar `unitOfMeasureId: null` junto con el nuevo tipo. El alias legado `unit` admite coincidencias inequívocas con el nombre, código o símbolo de una unidad estándar. Las respuestas de la API de atributos devuelven el símbolo en `unit` junto con su UUID. Para los atributos históricos pendientes se devuelve el texto guardado y `unitOfMeasureId: null`. El alta admite `description`, `generatesVariants` (por defecto `false`) e `isActive` (por defecto `true`). La edición conserva los campos omitidos.

El listado devuelve atributos de la empresa activa y la interfaz aplica búsqueda, filtros y paginación. La API responde `400` por datos inválidos, `403` por falta de permiso, `404` por un atributo ajeno o inexistente y `409` por duplicados o cambios de tipo o unidad incompatibles con valores referenciados. Estados históricos se conservan mediante activación y desactivación.

Auditoría emite `PRODUCT_ATTRIBUTE_CREATED`, `PRODUCT_ATTRIBUTE_UPDATED`, `PRODUCT_ATTRIBUTE_ACTIVATED` y `PRODUCT_ATTRIBUTE_DEACTIVATED`.

### Valores de atributos

Ambos listados aceptan `page` (predeterminado 1), `pageSize` (predeterminado 10, máximo 100) y `search` por nombre o código. Devuelven `items`, `total`, `page` y `pageSize`. La página solicitada se ajusta al último resultado disponible. El panel de atributos devuelve `valueCount` por fila y admite `selectedId` para abrir la página que contiene el atributo indicado.

La tabla de valores admite `status=active` o `status=inactive`. La respuesta incluye `attribute`, `stats` (`total`, `active`, `inactive`, `maxOrder`) calculado antes de filtrar y `canMoveUp`/`canMoveDown` en cada fila según el orden completo.

El alta exige `name`, `code` y `displayOrder`. Los límites respectivos son 80 caracteres, 20 caracteres y un entero entre 1 y 2.147.483.647. `description` admite hasta 500 caracteres o `null`. `isActive` es booleano y vale `true` inicialmente. El PATCH de edición admite estos mismos campos. El PATCH de estado recibe `{ "isActive": false }` o `true`.

El reordenamiento recibe `{ "valueId": "<uuid>", "direction": "up" }` o `down`. Devuelve `{ "moved": false }` si se solicita un movimiento fuera de los límites. Al mover, intercambia vecinos del atributo completo y renumera sus posiciones en una transacción.

Los errores `400` corresponden a entradas inválidas o un tipo incompatible, `403` a falta de permiso, `404` a identificadores ajenos o inexistentes y `409` a duplicados o mutaciones con atributo inactivo. La auditoría usa `PRODUCT_ATTRIBUTE_VALUE_CREATED`, `PRODUCT_ATTRIBUTE_VALUE_UPDATED`, `PRODUCT_ATTRIBUTE_VALUE_ACTIVATED`, `PRODUCT_ATTRIBUTE_VALUE_DEACTIVATED` y `PRODUCT_ATTRIBUTE_VALUE_REORDERED`.

### Colores

El listado acepta `page` (1 por defecto), `pageSize` (10 por defecto, máximo 100), `search` por nombre, código o HEX, `type` (`SOLID`, `MULTICOLOR`, `PATTERN`) y `status` (`active`, `inactive`). `GET /product-colors/active` aplica `active` y acepta el resto de los parámetros. Las búsquedas y filtros se aplican antes de ordenar por nombre y UUID y paginar. Una página fuera de rango se ajusta a la última página disponible.

La respuesta contiene `items`, `page`, `pageSize`, `total` de registros filtrados y `totalPages`. `stats` contiene `total`, `active` y `multicolorAndPattern` del catálogo completo de la empresa.

El alta requiere `name` (hasta 80 caracteres), `code` (hasta 20) y `type`. `description` admite hasta 500 caracteres e `isActive` es `true` por defecto. `tones` contiene un HEX para `SOLID`, de dos a seis HEX distintos para `MULTICOLOR` y se omite o se envía vacío para `PATTERN`. `patternName` es obligatorio para `PATTERN` y admite hasta 100 caracteres. La edición conserva los campos omitidos. Si cambia `type`, se limpian los datos de apariencia anteriores y se exige la apariencia del tipo nuevo. El PATCH de estado recibe `{ "isActive": false }` o `true`.

La API devuelve `400` por datos inconsistentes, `403` por falta de permiso, `404` por un identificador ajeno o inexistente y `409` por nombre o código duplicado. Los eventos son `PRODUCT_COLOR_CREATED`, `PRODUCT_COLOR_UPDATED`, `PRODUCT_COLOR_TYPE_CHANGED`, `PRODUCT_COLOR_TONES_CHANGED`, `PRODUCT_COLOR_ACTIVATED` y `PRODUCT_COLOR_DEACTIVATED`.

### Técnicas de personalización

El listado acepta `page` (1 por defecto), `pageSize` (10, 20 o 50, con 10 por defecto), `search` (hasta 100 caracteres para búsqueda parcial por nombre o código) y `status` (`active`, `inactive`). `/active` aplica el filtro activo y acepta los otros parámetros. PostgreSQL filtra antes de paginar y ordena por nombre sin distinguir mayúsculas, con UUID como desempate. Una página fuera de rango se ajusta a la última disponible.

La respuesta incluye `items`, `page`, `pageSize`, `total` filtrado, `totalPages` y `stats` con `total`, `active` e `inactive` de toda la empresa. Cada técnica incluye `id`, `tenantId`, `name`, `code`, `description`, `isActive`, `createdAt` y `updatedAt`.

El alta exige `name` (80 caracteres) y `code` (20). `description` admite hasta 500 caracteres o `null`. La edición conserva campos omitidos. El estado es booleano y vale `true` por defecto en el alta. El PATCH de estado recibe `{ "isActive": false }` o `true`. Los duplicados devuelven `409`, las entradas inválidas `400`, los permisos insuficientes `403` y los UUID ajenos o inexistentes `404`. [Swagger local](http://localhost:3000/docs).

Se registran `PERSONALIZATION_TECHNIQUE_CREATED`, `PERSONALIZATION_TECHNIQUE_UPDATED`, `PERSONALIZATION_TECHNIQUE_ACTIVATED` y `PERSONALIZATION_TECHNIQUE_DEACTIVATED`.

### Unidades de medida

El listado acepta `page` (1 por defecto), `pageSize` (10, 20 o 50), `search` (hasta 100 caracteres por nombre, código o símbolo), `dimension`, `origin` (`STANDARD` o `COMPANY`) y `status` (`active` o `inactive`). La variante `/active` fija el estado activo y admite los demás filtros. Los filtros se aplican antes de paginar, con orden por nombre normalizado y UUID.

La respuesta devuelve `items`, `page`, `pageSize`, `total`, `totalPages`, las seis unidades base en `bases` y `stats` con `total`, `active` e `inactive` sobre todo el catálogo accesible. Cada unidad incluye `id`, `tenantId` (nulo para estándar), `origin`, `name`, `code`, `symbol`, `dimension`, `conversionFactor`, `isBaseUnit`, `description`, `isActive`, `createdAt` y `updatedAt`.

El alta requiere nombre (80 caracteres), código (20), símbolo (15), magnitud y factor positivo como cadena decimal con punto, hasta 18 dígitos enteros y 12 decimales. Acepta descripción de hasta 500 caracteres y estado booleano (activo por defecto). El PATCH de estado recibe `{ "isActive": false }` o `true`. Las escrituras devuelven `400` por datos inválidos, `403` por falta de permiso o unidad estándar, `404` por un UUID ajeno o inexistente y `409` por duplicado o cambio de conversión incompatible con una referencia.

La auditoría registra `UNIT_OF_MEASURE_CREATED`, `UNIT_OF_MEASURE_UPDATED`, `UNIT_OF_MEASURE_ACTIVATED` y `UNIT_OF_MEASURE_DEACTIVATED`. El servicio interno de conversión valida el acceso a ambas unidades y su compatibilidad. [Magnitudes y factores](sprints/sprint-02/CRX-017.md#unidades-estándar-y-precisión) · [Swagger local](http://localhost:3000/docs).

### Ubicaciones de personalización

El listado acepta `page` (1 por defecto), `pageSize` (10, 20 o 50), `search` (hasta 100 caracteres por nombre o código) y `status` (`active` o `inactive`). PostgreSQL filtra y ordena por nombre ascendente sin distinguir mayúsculas, con UUID como desempate. Las páginas fuera de rango se ajustan a la última disponible.

La respuesta devuelve `items`, `page`, `pageSize`, `total` filtrado, `totalPages` y `stats` con `total`, `active` e `inactive` de la empresa completa. Cada registro incluye `id`, `tenantId`, `code`, `name`, `description`, `isActive`, `createdAt` y `updatedAt`. La empresa activa proviene de la sesión autenticada.

El alta exige `code` (hasta 30 caracteres) y `name` (hasta 100). `description` admite hasta 255 caracteres o `null`. `isActive` es booleano y vale `true` por defecto. El PATCH de edición conserva campos omitidos. El PATCH de estado recibe `{ "isActive": false }` o `true`. La API devuelve `400` por entradas inválidas, `403` por falta de permiso, `404` por UUID ajeno o inexistente y `409` por nombre o código duplicado.

Auditoría registra `CUSTOMIZATION_LOCATION_CREATED`, `CUSTOMIZATION_LOCATION_UPDATED`, `CUSTOMIZATION_LOCATION_ACTIVATED` y `CUSTOMIZATION_LOCATION_DEACTIVATED`. [Swagger local](http://localhost:3000/docs).

### Monedas

Las cuatro operaciones usan el prefijo `/api/tenants/active/catalogs/currencies` y obtienen la empresa de la sesión JWT.

| Método | Sufijo | Permiso | Operación |
|---|---|---|---|
| GET | `/global` | `CATALOGS_VIEW` | Página de monedas globalmente disponibles |
| GET | Ruta base | `CATALOGS_VIEW` | Página empresarial, preferencias, indicadores y restricciones |
| PATCH | `/:currencyId/status` | `CATALOGS_MANAGE` | Cambia disponibilidad mediante `{ "enabled": true }` o `false` |
| PATCH | `/settings` | `CATALOGS_MANAGE` | Actualiza `baseCurrencyId` y/o `defaultCurrencyId` mediante UUID global |

Ambos listados aceptan `page`, `pageSize` (1–100, por defecto 10), `search` (código, nombre o símbolo, hasta 100 caracteres) y `sort` (`code`, `-code`, `name` o `-name`). La vista empresarial agrega `enabled=true|false`. El resultado contiene `items`, `page`, `pageSize`, `total` filtrado y `totalPages`. Las páginas fuera del rango se ajustan a la última disponible.

Cada moneda contiene `id`, `code`, `kind`, `name`, `symbol`, `precision` e `isActive`. La vista empresarial agrega `enabled` y `disableReason`. Incluye las monedas disponibles y las retiradas con asociación empresarial. Sus `stats` contienen `enabled` (total general), `baseCurrency`, `defaultCurrency`, `baseChangeReason` y `financialCheck` (`checked` o `not_applicable` cuando el despliegue carece de módulos financieros).

La inicialización requiere ambos UUID. Después se pueden enviar juntos o por separado. Ambas mutaciones devuelven 204. Devuelven 400 ante una entrada inválida, 403 sin permiso, 404 cuando la moneda de la ruta es inaccesible, 409 cuando hay asignaciones o restricciones incompatibles y 503 cuando falla una consulta financiera requerida.

CRX-010 guarda `CURRENCY_ENABLED`, `CURRENCY_DISABLED`, `BASE_CURRENCY_CHANGED` y `DEFAULT_CURRENCY_CHANGED` en la transacción de escritura. [Swagger local](http://localhost:3000/docs).

### Tasas de cambio

Las rutas usan `/api/tenants/active/catalogs/exchange-rates`. El JWT determina la empresa. Las lecturas requieren `CATALOGS_VIEW` y las mutaciones, `CATALOGS_MANAGE`.

| Método y sufijo | Operación |
|---|---|
| GET `/` y GET `/history` | Historial con `page`, `pageSize`, `search`, `sourceCurrencyId`, `targetCurrencyId`, `provider`, `captureMethod`, `status`, `from`, `to` y `sort`. La respuesta incluye `items`, `total`, `page`, `pageSize` y `totalPages`. |
| POST `/` | Crea una tasa manual y devuelve HTTP 201 con `id`. Recibe par, `rate` decimal en cadena, `effectiveAt` ISO con zona, `provider` y opcionalmente `sourceReference` y `notes`. |
| GET `/:id` | Detalle empresarial con método, actor, registro, captura, vigencia, referencia, observaciones y metadatos de la lectura cuando existan. |
| GET `/resolve` | Recibe el par, `provider`, `captureMethod`, `at` opcional y `strategy` directa, inversa o cruzada. Devuelve `available` con tasa, razón exacta y referencias, o `unavailable`. El cruce usa `pivotCurrencyId`. |
| GET `/settings` | Modo, pares compatibles, proveedor, estado de la última consulta y horario del backend. |
| PATCH `/settings` | Guarda `mode` y `pairs` y devuelve HTTP 204. |
| POST `/sync` | Ejecuta Actualizar ahora. Devuelve resultados por par, `SUCCESS`, `PARTIAL` o `FAILED`. HTTP 409 indica concurrencia o un cambio de configuración que impide continuar. |
| GET `/sync` y GET `/indicators` | Consulta el último resultado empresarial, los pares con tasa vigente y las referencias automáticas disponibles. |

`status` acepta `current`, `historical` o `scheduled`. El rango de vigencia incluye `from` y excluye `to`. `sort` admite `effectiveAt`, `createdAt`, `rate` o `pair`, con prefijo `-` para invertir el orden. Para el mismo UUID de moneda asociada, `/resolve` devuelve `1` y referencias vacías. Monedas amplía sus respuestas con `kind`, cuyos valores son `FIAT` y `CRYPTO`.

## Seguridad pendiente

- Validar que el usuario pertenece al tenant solicitado: implementado para login, refresh y endpoints de tenants.
- Impedir acceso JWT entre tenants.
- Validar estado de tenant: implementado para login y consulta de tenants.
- Añadir autorización por roles/permisos en operaciones granulares.
- Restringir operaciones administrativas.

## Plantillas empresariales

Base `/api/tenants/active/catalogs`. El JWT determina la empresa activa. Todas las consultas y la previsualización requieren `CATALOGS_VIEW`. Aplicar requiere `CATALOGS_MANAGE`.

| Método y ruta relativa | Contrato |
|---|---|
| `GET /catalog-templates` | Tarjetas de la revisión vigente, cobertura efectiva e indicadores empresariales. |
| `GET /catalog-templates/:id` | Versión, estado, tipos de catálogo, elementos y material referencial. |
| `POST /catalog-templates/:id/preview` | Recibe `version` y `catalogs` y devuelve conteos, dependencias y clasificación por elemento. HTTP 200. |
| `POST /catalog-templates/:id/apply` | Recibe la misma selección. Revalida bajo bloqueo empresarial y devuelve la ejecución con HTTP 201. El cuerpo contiene `APPLIED`, `NO_CHANGES`, `APPLIED_WITH_CONFLICTS` o `FAILED`. Una versión desactualizada devuelve HTTP 409. |
| `GET /catalog-template-applications` | Historial empresarial. Admite `page`, `pageSize` (5, 10, 20 o 50), `search`, `status`, `from` y `to`. Una fecha sin hora delimita un día de Caracas. |
| `GET /catalog-template-applications/:id` | Historial de solo lectura con detalle por elemento y el error de la ejecución cuando corresponda. HTTP 404 para UUID de otra empresa. |

Ejemplo de selección `{"version":1,"catalogs":["ATTRIBUTES","ATTRIBUTE_VALUES"]}`. Las solicitudes inválidas reciben HTTP 400. Los fallos de aprovisionamiento de una selección válida quedan registrados. [Historia y contenido](sprints/sprint-02/CRX-026.md).

## Productos

Prefijo `/api/tenants/active/catalogs/products`. JWT y membresía activa. Lecturas con `CATALOGS_VIEW` y escrituras con `CATALOGS_MANAGE`. El tenant se obtiene de la sesión.

| Método y ruta relativa | Contrato |
|---|---|
| `GET /` | Acepta `page`, `pageSize` (5, 10, 20, 50), `search` por nombre o código, `status` (`active`, `inactive`), `type` y `sort` (`name`, `-name`). Devuelve `items`, `total`, `page`, `pageSize`, `totalPages` y `stats` sin filtros. |
| `GET /options` | Devuelve `categories` y `units` activas para el formulario. |
| `GET /:id` | Devuelve el producto de la empresa activa, aunque esté inactivo. Añade `category`, `baseUnit` y `defaultVariantId`. |
| `POST /` | Alta de producto y variante interna. Devuelve la representación de detalle. |
| `PATCH /:id` | Edición parcial mediante los mismos campos del alta. Devuelve el detalle actualizado. |
| `PATCH /:id/status` | Recibe `{ isActive: boolean }`. Devuelve el detalle con el estado actualizado. |

Campos obligatorios del alta: `code` (20), `name` (80), `baseUnitId` (UUID), `type`, `inventoryControl` y `supplyPreference`. Opcionales: `description` (500), `material` (100), `categoryId` (UUID) y los booleanos `sellable`, `purchasable`, `customizable`, `manufacturable`, `isActive`. Descripción, material y categoría aceptan `null`. Estado y vendible tienen valor inicial verdadero.

`type` admite `RAW_MATERIAL`, `SUPPLY`, `BASE`, `FINISHED`, `KIT` y `SERVICE`. El control admite `EXACT`, `ESTIMATED`, `PERIODIC` y `NONE`. El abastecimiento admite `STOCK`, `ON_DEMAND` y `HYBRID`.

La API devuelve 400 para entradas o nuevas referencias inválidas, 403 por falta de permiso, 404 para UUID de producto ausente en la empresa y 409 para código duplicado. [Reglas de negocio](BUSINESS_RULES.md#productos).

## Configuración de producto

Prefijo `/api/tenants/active/catalogs/products/:productId/configuration`. Las lecturas requieren `CATALOGS_VIEW` y las mutaciones requieren `CATALOGS_MANAGE`. La API valida empresa, producto y fila. `:section` admite `attributes`, `customizations` y `units`.

| Método y ruta relativa | Contrato |
|---|---|
| `GET /:section` | Filtra por `search`, `status` y `sort`; pagina por `page` y `pageSize` (5, 10, 20, 50). Devuelve filas con sus maestros, total filtrado y metadatos de página. |
| `GET /:section/options` | Devuelve atributos, ubicaciones/técnicas o unidades activas visibles según la sección. En Unidades incluye la unidad base actual. |
| `GET /attributes/options/:attributeId/values` | Devuelve los valores activos de Selección o los colores activos. |
| `POST /attributes` · `PATCH /attributes/:id` | El alta recibe `attributeId`. Ambas reciben `purpose` (`DESCRIPTIVE` / `VARIANT`), `valueIds` opcional y `freeValue` opcional o nulo. |
| `POST /customizations` · `PATCH /customizations/:id` | Reciben `locationId` y `techniqueId`. Si el par cambia, PATCH crea un nuevo UUID y conserva inactivo el anterior. |
| `POST /units` · `PATCH /units/:id` | El alta recibe `unitId` y `use` (`PURCHASE`, `SALE`, `CONSUMPTION`). Ambas reciben `kind` (`DIMENSIONAL` / `COMMERCIAL`), `allowsFractional` y `factor` como cadena para equivalencias comerciales. |
| `POST /units/:id/preview` | Recibe `quantity` decimal como cadena y devuelve `baseQuantity` exacta como cadena. Es una operación de consulta con `CATALOGS_VIEW`. |
| `PATCH /:section/:id/status` | Recibe `{ isActive: boolean }`. Conserva UUID y referencias. |

Las lecturas de filas históricas presentan el estado de sus maestros. Los UUID de opciones enumerables son de valores de atributos para Selección o de colores para Color. Los decimales del contrato usan punto. [ADR-0008](decisions/ADR-0008-configuracion-de-productos.md).

## Variantes de producto

Prefijo `/api/tenants/active/catalogs/products/:productId/variants`. Las lecturas requieren `CATALOGS_VIEW`; las mutaciones, `CATALOGS_MANAGE`. El producto y las variantes pertenecen a la empresa activa de la sesión.

| Método y ruta relativa | Contrato |
|---|---|
| `GET /` | Listado con `search`, `status`, `sort`, `page` y `pageSize` (5, 10, 20, 50). Devuelve `mode` (`SIMPLE` / `EXPLICIT`) y filas con elecciones, disponibilidad, estado e indicador `isDefault`. |
| `GET /options` | Enumera los atributos configurados para variantes y sus valores permitidos disponibles. Cada opción identifica la fila de selección del producto. |
| `GET /preview` | Devuelve `combinations`, `total`, `existing` y `limit`. Omite combinaciones registradas activas e inactivas. La vista previa se limita a 200 combinaciones. |
| `POST /` | Crea una variante. Recibe `{ selectionIds: [uuid] }` con un valor activo por atributo. |
| `POST /batch` | Crea las combinaciones seleccionadas en una transacción. Recibe `{ combinations: [{ selectionIds: [uuid] }] }`, hasta 200. |
| `PATCH /:id/status` | Recibe `{ isActive: boolean }`. El estado de la predeterminada se deriva automáticamente. |

Las escrituras devuelven 409 si la combinación ya existe y 400 para selecciones inválidas. Los estados históricos y la combinación original se conservan. [ADR-0009](decisions/ADR-0009-variantes-y-dimensiones.md).

## Dimensiones de personalización

Bajo `/api/tenants/active/catalogs/products/:productId/configuration`, `GET /dimensions` consulta las asociaciones de Personalización con filtros y paginación. `GET /dimensions/options` ofrece las unidades de longitud activas. `PATCH /dimensions/:id` actualiza la asociación del mismo producto y recibe `minWidth`, `maxWidth`, `minHeight`, `maxHeight` como cadenas decimales o `null`, `dimensionUnitId` y `dimensionNotes`. Omitir un campo conserva su valor. Los límites requieren una unidad de longitud. El estado se gestiona con el endpoint de la asociación de Personalización.

## SKU y códigos de barras

Prefijo `/api/tenants/active/catalogs/products/:productId/identifiers`. El listado requiere `CATALOGS_VIEW`. La edición, la vista previa y la generación requieren `CATALOGS_MANAGE`.

| Método y ruta relativa | Contrato |
|---|---|
| `GET /` | Busca por variante, SKU o código de barras. Acepta `search`, `status`, `sort`, `page` y `pageSize` (5, 10, 20, 50). Devuelve las variantes del producto con sus identificadores vigentes y las estadísticas de SKU de variantes activas. |
| `PATCH /:variantId` | Edita `sku` y `barcode`. Omitir un campo conserva su valor. Enviar `null` o una cadena vacía retira el identificador y conserva su reserva. |
| `POST /generation/preview` | Recibe `format` (`VALUES` o `ID`) y `prefix` opcional. Propone hasta 200 SKU de variantes activas sin SKU e indica disponibilidad. |
| `POST /generation` | Recibe los campos de la vista previa y `selections: [{ variantId, sku }]`. Vuelve a validar y aplica la selección en una transacción. Devuelve `applied`. |

Una variante ajena al producto devuelve 404. Las reservas ocupadas y las selecciones obsoletas devuelven 409. [Historia](sprints/sprint-03/CRX-030.md).

## Imágenes de catálogo

Prefijo `/api/tenants/active/catalogs/products/:productId/images`. Las lecturas requieren `CATALOGS_VIEW` y las escrituras `CATALOGS_MANAGE`.

| Método y ruta relativa | Contrato |
|---|---|
| `GET /` | Lista metadatos con `search`, `scope` (`product`, `variant`), `kind` (`primary`, `secondary`), `sort` (`order`, `-order`), `page` y `pageSize` (5, 10, 20, 50). |
| `GET /cover` | Recibe `variantId` opcional. Resuelve la imagen principal o la primera disponible del ámbito y recurre a las del producto cuando falta una imagen de variante. Devuelve `{ image, source }` con `source` igual a `variant`, `product` o `none`. |
| `GET /:id/content` · `GET /:id/preview` | Sirven WebP bajo autorización. La vista previa tiene hasta 240 px de lado y la imagen hasta 2048 px. |
| `POST /` | Carga `multipart/form-data` con `file`, `name`, `isPrimary`, `displayOrder` y `variantId` opcional. Admite JPEG, PNG y WebP estáticos de hasta 5 MiB. |
| `PATCH /:id` | Edita `name`, `isPrimary`, `displayOrder` y `variantId` opcional o nulo. El ámbito informado por `variantId: null` es el producto. |
| `DELETE /:id` | Retira la imagen y elimina su contenido. Devuelve 204. |

[Historia](sprints/sprint-03/CRX-033.md).

## Componentes de kits comerciales

Prefijo `/api/tenants/active/catalogs/products/:productId/components`. Las lecturas requieren `CATALOGS_VIEW` y las escrituras `CATALOGS_MANAGE`.

| Método y ruta relativa | Contrato |
|---|---|
| `GET /` | Lista componentes con `search`, `status`, `sort`, `page` y `pageSize` (5, 10, 20, 50). |
| `GET /options/:componentProductId/units` | Devuelve la unidad base activa del componente y sus equivalencias activas de Consumo. |
| `POST /` | Recibe `componentProductId`, `componentVariantId` opcional, `unitId` y `quantity` como cadena decimal positiva. |
| `PATCH /:id` | Recibe `unitId` y `quantity` para el componente existente. |
| `PATCH /:id/status` | Recibe `{ isActive }`. Al reactivar, valida las referencias y el ciclo antes de restaurar el mismo UUID. |

Los ciclos, duplicados y cambios de tipo con una composición activa devuelven 409. Las nuevas asociaciones requieren referencias activas del mismo tenant y las cantidades respetan la política de fracciones de la unidad. [Historia](sprints/sprint-03/CRX-035.md).

## Historial de producto

`GET /api/tenants/active/catalogs/products/:id/history` requiere `CATALOGS_VIEW` y el rol OWNER o ADMIN en la empresa activa. Devuelve 403 cuando faltan permisos y 404 cuando el producto está fuera de la empresa activa o es inexistente.

| Parámetro | Contrato |
|---|---|
| `page`, `pageSize` | Página desde 1 y tamaño de 5, 10, 20 o 50. Por defecto usa 1 y 10. |
| `search` | Hasta 100 caracteres. Busca texto del evento o nombre del responsable. |
| `section` | `general`, `attributes`, `variants`, `identifiers`, `customizations`, `dimensions`, `images`, `units` o `components`. |

La respuesta incluye `items`, `total`, `page`, `pageSize` y `totalPages`. Cada fila devuelve `id`, `action`, `label`, `actorName` y `createdAt`. El orden descendente usa fecha e ID. `GET /api/tenants/active/catalogs/products/:id` incorpora `hasComponents` para kit o composición histórica y `canViewHistory` según el acceso de auditoría. [Historia](sprints/sprint-03/CRX-036.md).


## Gestión comercial — Ola 1 (Sprint 5)

| Método | Ruta | Acceso | Descripción |
|---|---|---|---|
| GET | `/api/tenants/active/clients` | `OPERATIONS_VIEW` | Lista paginada de clientes con búsqueda por nombre/documento/teléfono/WhatsApp, estado e indicadores |
| POST | `/api/tenants/active/clients/check-duplicates` | `OPERATIONS_VIEW` | Detecta posibles duplicados (documento, teléfono/WhatsApp, homónimo) sin bloquear el alta |
| POST | `/api/tenants/active/clients` | `OPERATIONS_MANAGE` | Crea un cliente (incluye alta rápida desde pedidos) con auditoría `CRX-010` |
| GET | `/api/tenants/active/clients/:id` | `OPERATIONS_VIEW` | Consulta ficha integral del cliente con direcciones y contactos |
| PATCH | `/api/tenants/active/clients/:id` | `OPERATIONS_MANAGE` | Edita datos del cliente preservando `createdByUserId` inmutable |
| PATCH | `/api/tenants/active/clients/:id/status` | `OPERATIONS_MANAGE` | Activa o desactiva un cliente conservando referencias históricas |
| GET | `/api/tenants/active/clients/:clientId/addresses` | `OPERATIONS_VIEW` | Lista direcciones del cliente |
| POST | `/api/tenants/active/clients/:clientId/addresses` | `OPERATIONS_MANAGE` | Agrega dirección con principal opcional atómico |
| PATCH | `/api/tenants/active/clients/:clientId/addresses/:addressId` | `OPERATIONS_MANAGE` | Edita dirección o cambia principal |
| PATCH | `/api/tenants/active/clients/:clientId/addresses/:addressId/status` | `OPERATIONS_MANAGE` | Activa o desactiva dirección (al desactivar limpia `isPrimary`) |
| GET | `/api/tenants/active/clients/:clientId/contacts` | `OPERATIONS_VIEW` | Lista contactos adicionales del cliente |
| POST | `/api/tenants/active/clients/:clientId/contacts` | `OPERATIONS_MANAGE` | Agrega contacto con principal opcional atómico |
| PATCH | `/api/tenants/active/clients/:clientId/contacts/:contactId` | `OPERATIONS_MANAGE` | Edita contacto o cambia principal |
| PATCH | `/api/tenants/active/clients/:clientId/contacts/:contactId/status` | `OPERATIONS_MANAGE` | Activa o desactiva contacto |
| GET | `/api/tenants/active/clients/:clientId/delivery-options` | `OPERATIONS_VIEW` | Direcciones/contactos activos y snapshot predeterminado de entrega |
| GET | `/api/tenants/active/campaigns` | `OPERATIONS_VIEW` | Lista paginada de campañas con filtros de estado, búsqueda y `selectableForOrder` |
| POST | `/api/tenants/active/campaigns` | `OPERATIONS_MANAGE` | Crea campaña con fechas opcionales o permanente y unicidad por empresa |
| GET | `/api/tenants/active/campaigns/:id` | `OPERATIONS_VIEW` | Consulta detalle de una campaña |
| PATCH | `/api/tenants/active/campaigns/:id` | `OPERATIONS_MANAGE` | Edita campaña validando fechas y unicidad |
| PATCH | `/api/tenants/active/campaigns/:id/status` | `OPERATIONS_MANAGE` | Cambia estado (`PLANNED`, `ACTIVE`, `FINISHED`, `INACTIVE`) |


## Gestión comercial — Ola 2 (Sprint 5 · Pedidos)

| Método | Ruta | Acceso | Descripción |
|---|---|---|---|
| GET | `/api/tenants/active/orders/form-options` | `ORDERS_VIEW` | Devuelve catálogos activos (sucursales, canales, modalidades, monedas, campañas), miembros activos y permisos comerciales |
| GET | `/api/tenants/active/orders/owners` | `ORDERS_VIEW` | Lista miembros activos de la empresa elegibles como responsables |
| GET | `/api/tenants/active/orders/catalog-variants` | `ORDERS_VIEW` | Busca productos vendibles y variantes activas con SKU y existencias disponibles |
| GET | `/api/tenants/active/orders` | `ORDERS_VIEW` | Lista paginada de pedidos de la empresa (`scope=all` por defecto, `scope=mine` por responsable, filtro `ownerUserId`, estado, campaña, búsqueda) |
| POST | `/api/tenants/active/orders` | `ORDERS_MANAGE` | Crea pedido (borrador o confirmado) con numeración única, líneas, snapshots y responsable inicial (asignar a tercero requiere `ORDERS_REASSIGN`) |
| GET | `/api/tenants/active/orders/:id` | `ORDERS_VIEW` | Consulta detalle del pedido con líneas, stock vivo, snapshots y eventos |
| PATCH | `/api/tenants/active/orders/:id` | `ORDERS_MANAGE` | Edita cabecera y/o líneas sin alterar creador ni responsable |
| POST | `/api/tenants/active/orders/:id/confirm` | `ORDERS_MANAGE` | Confirma un borrador validando líneas y requisitos de entrega |
| PATCH | `/api/tenants/active/orders/:id/owner` | `ORDERS_REASSIGN` | Reasigna el responsable actual a un miembro activo de la empresa conservando creador inmutable y auditoría |


## Personalizaciones, archivos privados y tasa de cambio en Pedidos (Ola 3)

Prefijo `/api/tenants/active/orders`. JWT, empresa activa y permisos comerciales (`ORDERS_VIEW` para lectura/descarga, `ORDERS_MANAGE` para escritura). [ADR-0018](decisions/ADR-0018-personalizaciones-adjuntos-descuentos-y-monedas.md).

| Método y ruta relativa | Contrato |
|---|---|
| `GET /resolve-rate` | Recibe `currencyId` y opcional `orderDate`. Resuelve y devuelve la tasa vigente contra moneda base usando `ExchangeRatesService`. |
| `GET /products/:productId/customization-rules` | Reglas y límites dimensionales (cm) activos de `product_customizations`. |
| `GET /:orderId/lines/:lineId/customizations` | Lista personalizaciones y metadatos de archivos privados de una línea. |
| `PUT /:orderId/lines/:lineId/customizations` | Guarda múltiples personalizaciones por línea/unidad validando restricciones cm del producto y preservando archivos de IDs existentes. |
| `PATCH /:orderId/lines/:lineId/customizations/:customizationId/approval` | Cambia `approvalStatus` (`PENDING`, `APPROVED`, `CHANGES_REQUESTED`) con auditoría. |
| `POST /:orderId/lines/:lineId/customizations/:customizationId/attachments` | Sube archivo privado `ORIGINAL` o `PRINTABLE` (`multipart/form-data`, máx. 15 MB, PNG/JPG/WEBP/SVG/PDF/AI/EPS). |
| `GET /:orderId/lines/:lineId/customizations/:customizationId/attachments/:attachmentId/download` | Descarga autorizada (`Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`). |
| `DELETE /:orderId/lines/:lineId/customizations/:customizationId/attachments/:attachmentId` | Eliminación lógica del adjunto con limpieza de bytes y auditoría. |


## Pagos, estados, cancelación y entregas de Pedidos (Ola 4)

Prefijo `/api/tenants/active/orders`. JWT, empresa activa y permisos comerciales separados. [ADR-0019](decisions/ADR-0019-pagos-estados-cancelacion-y-entregas.md).

| Método y ruta relativa | Contrato |
|---|---|
| `POST /:id/payments` | `ORDERS_PAYMENTS_MANAGE`. Registra pago/abono multimoneda con tasa histórica inmutable, equivalencia `VES`, validación de sobrepago y referencia única activa por método (409). |
| `POST /:id/payments/:paymentId/reverse` | `ORDERS_PAYMENTS_REVERSE`. Revierte pago con motivo obligatorio y recalcula saldo y `paymentStatus`. |
| `PATCH /:id/production-status` | `ORDERS_PRODUCTION_MANAGE`. Actualiza manualmente `productionStatus` con evento auditado. |
| `POST /:id/cancel` | `ORDERS_CANCEL`. Cancela pedido validando motivo activo `CANCELLATION`, observaciones requeridas (`ADR-0005`), ausencia de abonos vigentes y registrando su uso en la misma transacción. |
| `POST /:id/deliveries` | `ORDERS_DELIVERIES_MANAGE`. Registra entrega parcial o total con idempotencia, snapshot de dirección/agencia, tracking y responsable logístico opcional. Promueve el pedido a `DELIVERED` al completar todas las líneas. |
| `PATCH /:id/deliveries/:deliveryId/status` | `ORDERS_DELIVERIES_MANAGE`. Actualiza estado de entrega programada/en tránsito. |
| `POST /:id/deliveries/:deliveryId/evidence` | `ORDERS_DELIVERIES_MANAGE`. Adjunta evidencia privada (`multipart/form-data`, PNG/JPG/WEBP/PDF <= 10 MB). |
| `GET /:id/deliveries/:deliveryId/evidence/download` | `ORDERS_VIEW`. Descarga autorizada privada (`Cache-Control: private, no-store`). |


## Filtros avanzados y comprobante comercial no fiscal de Pedidos (Ola 5)

Prefijo `/api/tenants/active/orders`. JWT, empresa activa y permiso `ORDERS_VIEW`. [ADR-0020](decisions/ADR-0020-listado-ficha-integral-y-comprobante-no-fiscal.md).

| Método y ruta relativa | Contrato |
|---|---|
| `GET /` | Amplía query con `paymentStatus`, `productionStatus`, `salesChannelId`, `dateFrom`, `dateTo` y `sort` (`recent \| oldest \| total_desc \| total_asc \| number`). Devuelve `stats.pendingBalance`. |
| `GET /:id/receipt` | Devuelve `OrderReceiptDto` (`tenantName`, `orderNumber`, `emittedAt`, `whatsappText` y `order` sanitizado sin archivos privados ni evidencias). |
| `GET /:id/receipt/pdf` | Descarga comprobante comercial **NO FISCAL** en PDF 1.4 (`application/pdf`, `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`). |


## Dashboard comercial (Ola 6)

Prefijo `/api/tenants/active/orders`. JWT, empresa activa y permiso `ORDERS_VIEW`. [ADR-0021](decisions/ADR-0021-dashboard-comercial-y-cierre-sprint-5.md).

| Método y ruta relativa | Contrato |
|---|---|
| `GET /dashboard` | Acepta `scope` (`all` \| `mine`), `ownerUserId`, `campaignId`, `branchId`, `dateFrom`, `dateTo`. Devuelve `kpis`, `salesByCurrency` (pedidos no cancelados por moneda), `collectionsByCurrency` (pagos `POSTED` por moneda, separado de ventas), `productionBreakdown`, `byOwner`, `recentOrders` y `recentPayments`. |


## Proveedores y contactos (Sprint 6 · Ola 1)

Prefijo `/api/tenants/active/suppliers`. JWT, empresa activa y permisos `OPERATIONS_VIEW` (lectura y duplicados) / `OPERATIONS_MANAGE` (escritura). [ADR-0022](decisions/ADR-0022-proveedores-y-contactos.md).

| Método y ruta relativa | Contrato |
|---|---|
| `GET /` | Lista paginada (`pageSize` 5/10/20/50) con `search`, `status` (`all \| active \| inactive`), `personType` (`all \| NATURAL \| LEGAL`), `sort` (`name \| -name \| recent \| -recent`) y `stats`. |
| `POST /check-duplicates` | Detecta posibles duplicados por documento, teléfono/WhatsApp o nombre (advertencia no bloqueante). |
| `GET /:id` | Ficha de proveedor con su listado completo de contactos. |
| `POST /` | Crea proveedor (natural o jurídica, documento opcional) con auditoría `CRX-010`. |
| `PATCH /:id` | Actualiza datos del proveedor. |
| `PATCH /:id/status` | Activa o desactiva un proveedor preservando historial. |
| `GET /:supplierId/contacts` | Lista contactos asociados al proveedor. |
| `POST /:supplierId/contacts` | Agrega contacto (múltiples opcionales, `isPrimary` opcional bajo bloqueo `FOR UPDATE`). |
| `PATCH /:supplierId/contacts/:contactId` | Edita contacto y gestiona cambio atómico de contacto principal. |
| `PATCH /:supplierId/contacts/:contactId/status` | Activa o desactiva contacto (al desactivar limpia `isPrimary`). |


## Compras y detalle (Sprint 6 · Ola 2)

Prefijo `/api/tenants/active/purchases`. JWT, empresa activa y permisos `OPERATIONS_VIEW` (lectura, opciones y catálogo) / `OPERATIONS_MANAGE` (alta, edición, confirmación y anulación). [ADR-0023](decisions/ADR-0023-registro-y-detalle-de-compras.md).

| Método y ruta relativa | Contrato |
|---|---|
| `GET /form-options` | Devuelve sucursales activas, proveedores activos, unidades de medida, monedas habilitadas con última tasa histórica, pedidos activos (`orders`) y `canManage`. |
| `GET /dashboard` | *(Ola 6 · [CRX-077](sprints/sprint-06/CRX-077.md))* Dashboard de Compras y gastos con filtros `branchId`, `currencyId`, `analysisCurrencyId`, `dateFrom`, `dateTo`. Devuelve `kpis`, totales separados por moneda (`purchasesByCurrency`, `expensesByCurrency`, `paymentsByCurrency`, `pendingPayablesByCurrency`), serie semanal en `analysisCurrency` con snapshots históricos (`weeklySeries`), `upcomingPayables` y `recentPurchases`. |
| `GET /catalog-variants` | Busca productos/variantes activos de la empresa (incluyendo materias primas e insumos `sellable = false`) con unidad base y SKU. |
| `GET /resolve-rate` | Resuelve la tasa histórica a moneda base para `currencyId` y `purchaseDate` reutilizando `ExchangeRatesService`. |
| `GET /` | Listado paginado (`pageSize` 5/10/20/50) con `search`, `supplierId`, `branchId`, `currencyId`, `orderId`, `status`, `receptionStatus`, `paymentStatus`, `destination`, `dateFrom`, `dateTo`, `sort` y `stats`. |
| `GET /:id` | Ficha integral de compra con líneas (snapshots comerciales y equivalencias), totales e historial `purchase_events`. |
| `POST /` | Registra compra (`DRAFT` o `CONFIRMED`) con líneas `CATALOG` o `FREE` (`GOOD \| SERVICE`), numeración `CMP-XXXX`, cálculo exacto `BigInt` y auditoría `CRX-010`. Confirmar no genera recepción ni pago. |
| `PATCH /:id` | Edita cabecera y/o líneas de una compra en estado `DRAFT` (opcionalmente confirmándola). |
| `POST /:id/confirm` | Confirma un borrador con al menos una línea válida, derivando `receptionStatus` (`PENDING \| NOT_APPLICABLE`) y `paymentStatus = UNPAID`. |
| `POST /:id/cancel` | Anula una compra con `reason` obligatorio (bloqueado si ya existen recepciones o pagos), preservando trazabilidad en `purchase_events` y `CRX-010`. |


## Asignación a pedidos y recepción a inventario (Sprint 6 · Ola 3A)

Prefijo `/api/tenants/active/purchases`. JWT, empresa activa y permisos `OPERATIONS_VIEW` / `OPERATIONS_MANAGE`. [ADR-0024](decisions/ADR-0024-asignacion-de-compras-a-pedidos-y-recepcion-a-inventario.md).

| Método y ruta relativa | Contrato |
|---|---|
| `GET /order-options` | Lista pedidos activos (borradores y confirmados) con cliente y líneas para asignar líneas de compra. |
| `GET /reception-options` | Lista almacenes físicos activos y sus ubicaciones internas para recepción a inventario. |
| `PUT /:id/lines/:lineId/allocations` | Reemplaza la distribución de una línea de compra entre uno o varios pedidos/líneas en `BigInt` (sin exceder cantidad comprada ni modificar el estado del pedido). |
| `POST /:id/receptions` | Registra recepción física total o parcial idempotente (`Idempotency-Key`), genera `ENTRY` en el motor `CREAT-29` (`sourceType = PURCHASE_RECEPTION`) y actualiza `receivedQuantity` y `receptionStatus`. Rechaza artículos libres, servicios o sin control de inventario. |
| `POST /:id/receptions/:receptionId/reverse` | Revierte de forma auditada una recepción con `reason` obligatorio mediante movimiento compensatorio `REVERSAL` en Inventario, rechazando la operación si generaría stock negativo. |


## Gastos empresariales y cuentas por pagar (Sprint 6 · Ola 3B)

Prefijos `/api/tenants/active/expenses`, `/api/tenants/active/payables` y `/api/tenants/active/purchases`. JWT, empresa activa y permisos `OPERATIONS_VIEW` / `OPERATIONS_MANAGE`. [ADR-0025](decisions/ADR-0025-gastos-empresariales-y-cuentas-por-pagar.md).

| Método y ruta | Contrato |
|---|---|
| `GET /expenses/form-options` | Sucursales, proveedores, pedidos activos recientes, monedas habilitadas con última tasa y `canManage`. |
| `GET /expenses/resolve-rate` | Resuelve tasa histórica a moneda base para `currencyId` y `expenseDate`. |
| `GET /expenses` | Listado paginado (`5/10/20/50`) con búsqueda, categoría, alcance (`GENERAL \| ORDER`), proveedor, pedido, moneda, estado, fechas, orden y `stats.totalsByCurrency` separados por moneda. |
| `POST /expenses` / `PATCH /expenses/:id` | Alta y edición de gastos vigentes con numeración `GST-XXXX`, validación `CHK_expenses_scope_order` y bloqueo contra duplicar compras activas (`#CMP`). |
| `POST /expenses/:id/cancel` | Anulación auditada de gasto con `reason` obligatorio (`CRX-010`). |
| `POST /purchases/:id/payments` | Registra pago total o parcial a proveedor (idempotente por `Idempotency-Key`), conversión multimoneda exacta `BigInt` (`MULTIPLY \| DIVIDE`), control de sobrepago (`400`) y referencia duplicada (`409`). |
| `POST /purchases/:id/payments/:paymentId/reverse` | Revierte un pago con `reason` obligatorio, recalcula `paidAmount`/`balanceAmount`/`paymentStatus` y registra `purchase_events` + `CRX-010`. |
| `GET /payables` | Cuentas por pagar paginadas (`5/10/20/50`) de compras confirmadas con `summary.balancesByCurrency` separados por moneda. |
| `GET /payables/resolve-rate` | Resuelve tasa sugerida y dirección (`DIVIDE \| MULTIPLY`) entre moneda de pago y moneda de la compra. |
| `GET /payables/suppliers/:supplierId/payments` | Historial paginado de pagos aplicados a compras de un proveedor. |

## Agencias de envío (MRW / ZOOM) y etiqueta PDF (Pedidos)

Prefijo `/api/tenants/active/orders`. JWT, empresa activa y permiso `ORDERS_VIEW`.

| Método y ruta | Contrato |
|---|---|
| `GET /courier-agencies` | Lista el catálogo de agencias de envío (`MRW`, `ZOOM`, globales y propias) filtrable por `courier`, `state`, `city` y `search`, devolviendo `states`, `cities` y `agencies`. |
| `GET /:id/shipping-label/pdf` | Genera y descarga la etiqueta de envío compacta (10 × 7 cm) en PDF 1.4 (`etiqueta-envio-PED-XXXX.pdf`) con remitente, destinatario (nombre y apellido, cédula/RIF, teléfono), agencia destino y guía. |

## Costos directos, indirectos y estimados por pedido (Sprint 6 · Ola 4)

Prefijo `/api/tenants/active/orders/:orderId/costs`. JWT, empresa activa y permisos `OPERATIONS_VIEW` / `OPERATIONS_MANAGE`. [ADR-0026](decisions/ADR-0026-costos-directos-indirectos-y-estimados-por-pedido.md).

| Método y ruta relativa | Contrato |
|---|---|
| `GET /` | Consolida en vivo compras asignadas (`PURCHASE_ALLOCATION` con enlace `/compras/:id`), gastos directos (`EXPENSE` con enlace `/compras/gastos`), costos manuales (`MANUAL`) y consumo manual de stock (`STOCK_MANUAL`) con filtros (`search`, `origin`, `costClass`, `precision`, `includeInactive`), paginación `5/10/20/50` y resumen autoritativo `BigInt` (`totalsByCurrency`, `orderCurrencyTotals`, `baseCurrencyTotals`, `replaceableEstimates` y `realSourceOptions`). |
| `GET /resolve-rate` | Resuelve la tasa histórica a moneda base y tasa cruzada a la moneda del pedido para `currencyId` y `costDate`. |
| `POST /` | Registra costo manual directo o indirecto (`REAL` o `ESTIMATED`, incluyendo `STOCK_USAGE` → `STOCK_MANUAL`), bloqueando duplicación de `#CMP-XXXX`/`#GST-XXXX` ya vinculados y permitiendo sustituir un estimado activo vía `replaceEstimatedCostId` en la misma transacción. |
| `PATCH /:costId` | Edita un costo manual activo con recálculo exacto y auditoría `CRX-010`. |
| `POST /:costId/replace` | Sustituye un costo estimado activo por una compra asignada (`PURCHASE_ALLOCATION`), un gasto directo (`EXPENSE`) o un nuevo costo real manual (`MANUAL_COST`) sin doble cómputo. |
| `POST /:costId/void` | Anula trazablemente un costo manual activo con `reason` obligatorio, excluyéndolo de totales vigentes. |
| `GET /profitability` | *(Ola 5 · [ADR-0027](decisions/ADR-0027-rentabilidad-individual-por-pedido.md))* Calcula rentabilidad individual en `BigInt` (`analysisCurrency=ORDER\|BASE`), separando venta neta, cobros y saldo cliente; reporta `NO_COSTS` (sin asumir costo cero), `INCOMPLETE_CONVERSION`, `PROVISIONAL` o `CONFIRMED`, margen (o `No aplicable` en venta cero), desglose por tipo/origen y trazabilidad de tasas históricas. |
