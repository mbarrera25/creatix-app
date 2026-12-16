# Base de datos

## Modelo actual

PostgreSQL 17 con una migración inicial `1730000000000-InitialCreatixSchema.ts`.

| Entidad | Tabla | Clave primaria | Propósito |
|---|---|---|---|
| Tenant | `tenants` | `id` UUID | Empresa/tenant |
| User | `users` | `id` UUID | Usuario |
| RefreshToken | `refresh_tokens` | `id` UUID | Sesión renovable |
| TenantMembership | `tenant_memberships` | `id` UUID | Membresía usuario-tenant |
| Branch | `branches` | `id` UUID | Sucursal empresarial |
| AuditLog | `audit_logs` | `id` UUID | Evento de auditoría |
| ProductCategory | `product_categories` | `id` UUID | Categorías de productos por empresa |
| ProductAttribute | `product_attributes` | `id` UUID | Definiciones de atributos de productos por empresa |
| ProductAttributeValue | `product_attribute_values` | `id` UUID | Valores predefinidos de atributos de selección por empresa |
| ProductColor | `product_colors` | `id` UUID | Catálogo empresarial para atributos de tipo Color |
| PersonalizationTechnique | `personalization_techniques` | `id` UUID | Catálogo empresarial de técnicas de personalización |
| UnitOfMeasure | `units_of_measure` | `id` UUID | Unidades estándar compartidas y unidades comerciales por empresa |

## Tablas

### tenants

- `slug`: único.
- `name`.
- `isActive`.
- `status`: `PENDING`, `ACTIVE`, `INACTIVE` o `SUSPENDED`.
- `legalName`, `taxId`, `phone`, `email`, `address`, `website`: opcionales.
- `createdAt`, `updatedAt`.

### users

- `email`: único.
- `passwordHash`.
- `firstName`, `lastName`.
- `isActive`.
- `platformRole`: `USER`, `ADMIN` o `SUPER_ADMIN`.
- `createdAt`, `updatedAt`.

### refresh_tokens

- `userId`: no es actualmente una clave foránea.
- `tenantId`: UUID nullable, sin clave foránea declarada.
- `tokenHash`: único.
- `expiresAt`.
- `revoked`.
- `createdAt`.

### tenant_memberships

- `userId`: UUID con FK a `users`.
- `tenantId`: UUID con FK a `tenants`.
- `role`: `OWNER`, `ADMIN`, `MEMBER` o `VIEWER`.
- `isActive`.
- Índice único sobre `(userId, tenantId)`.

### product_categories

- `tenantId` con FK a `tenants`. La relación autorreferenciada usa la FK compuesta `(tenantId, parentId)` hacia `(tenantId, id)`. `parentId` nulo representa una categoría principal.
- `name`, `code`, `description`, `icon`, `sortOrder`, `isActive`, `createdAt`, `updatedAt`. El orden admite enteros de 0 a 999.
- Índice único `(tenantId, lower(code))` e índice único `(tenantId, parentId, lower(name)) NULLS NOT DISTINCT`. Se aplican a activos e inactivos. El backend normaliza espacios antes de guardar.
- La base impide la autorreferencia directa. El servicio valida niveles, movimientos y estados dentro de una transacción que serializa las mutaciones del catálogo de la misma empresa. Los eventos de `audit_logs` usan la misma transacción.

### product_attributes

- `tenantId` referencia a `tenants`. Los índices únicos sobre `(tenantId, lower(code))` y `(tenantId, lower(name))` incluyen atributos inactivos. La API normaliza los espacios antes de guardar.
- `type` admite siete valores. `MEASURE` usa la FK `unitOfMeasureId` a `units_of_measure`. Solo los atributos históricos pendientes conservan texto en `unit`. Un trigger exige unidad activa y disponible al insertar o sustituir la referencia. Los demás tipos guardan ambas columnas nulas.
- La clave `(tenantId, id)` permite relaciones empresariales. `valueDefinition` combina tipo y UUID de unidad o texto legado. Para Selección conserva `SELECT:`, con la misma FK de CRX-014.

### product_attribute_values

- `tenantId`, `attributeId`, `name`, `code`, `description`, `displayOrder`, `isActive`, `createdAt`, `updatedAt`. El estado inicial es activo y el orden admite enteros positivos de PostgreSQL.
- `valueDefinition` se genera como `SELECT:`. La FK compuesta `(tenantId, attributeId, valueDefinition)` exige un atributo de selección en la misma empresa y restringe cambios de su definición. La base rechaza el borrado directo del atributo con valores. La FK a `tenants` usa la cascada empresarial existente.
- Dos índices únicos sobre `(tenantId, attributeId, lower(name))` y `(tenantId, attributeId, lower(code))` protegen la unicidad bajo concurrencia. El índice `(tenantId, attributeId, displayOrder, id)` respalda el orden estable y las consultas de vecinos.

### product_colors

- `tenantId` referencia a `tenants`. `name`, `code`, `type`, `tones`, `patternName`, `description`, `isActive`, `createdAt` y `updatedAt` guardan la definición y su estado. Los índices únicos `(tenantId, lower(name))` y `(tenantId, lower(code))` incluyen inactivos y protegen escrituras concurrentes.
- `tones` es un arreglo JSONB ordenado de HEX. `CHK_product_colors_appearance` valida cantidad, formato, ausencia de tonos duplicados y compatibilidad con `patternName`. Sólidos guardan un tono, multicolores de dos a seis y estampados guardan una lista vacía.
- `(tenantId, id)` permite que futuras asociaciones referencien al color por empresa. El UUID es independiente de su apariencia. [ADR-0002](decisions/ADR-0002-tonos-del-catalogo-de-colores.md).

### personalization_techniques

- `tenantId` referencia a `tenants`. `name` y `code` admiten hasta 80 y 20 caracteres, respectivamente. `description` admite hasta 500 caracteres o `NULL`. `isActive` es booleano y comienza en `true` por defecto. `createdAt` y `updatedAt` registran las fechas.
- Los índices únicos `(tenantId, lower(name))` y `(tenantId, lower(code))` incluyen los registros inactivos y resuelven conflictos concurrentes. Las restricciones de PostgreSQL comprueban campos obligatorios, espacios normalizados y código en mayúsculas.
- La clave única `(tenantId, id)` permite futuras FK compuestas desde asociaciones de la misma empresa. La migración crea un catálogo independiente y vacío.

### units_of_measure

- `origin` exige `tenantId` nulo para `STANDARD` y una empresa válida para `COMPANY`. Las estándar son activas. Solo una estándar por magnitud puede ser base y su factor debe ser uno. La migración instala las seis bases y ocho unidades estándar derivadas.
- `conversionFactor` usa `numeric(30,12)`. Los índices únicos por ámbito y los triggers de colisión protegen nombre y código frente a las unidades estándar y frente a las filas activas e inactivas de la empresa.
- La FK de atributos conserva la identidad de las unidades. El trigger de conversión impide cambiar la magnitud o el factor de una unidad referenciada. Al revertir la migración, los atributos vinculados recuperan el símbolo como texto.

### customization_locations

- UUID como clave primaria y `tenantId` obligatorio con referencia a `tenants`. `code` y `name` admiten hasta 30 y 100 caracteres. `description` admite hasta 255 caracteres o `NULL`. `isActive` empieza en `true` por defecto. `createdAt` y `updatedAt` siguen la convención de Catálogos.
- Los índices únicos `(tenantId, lower(name))` y `(tenantId, lower(code))` incluyen las filas inactivas. Las restricciones verifican espacios normalizados y código en mayúsculas. La clave única `(tenantId, id)` permite referencias empresariales futuras.
- La migración crea la tabla vacía. Las mutaciones guardan los eventos de `audit_logs` en la misma transacción.

### delivery_methods

- `1744000000000-AddDeliveryMethods` crea el catálogo vacío con UUID, tenant, código de 30 caracteres, nombre de 100, descripción opcional de 255 y marcas de creación y edición. `isActive` tiene valor predeterminado `true`. Los cuatro requisitos son columnas booleanas `NOT NULL` con valor predeterminado `false` en PostgreSQL.
- Los índices de código y nombre normalizados son únicos por empresa e incluyen las filas inactivas. La clave única `(tenantId, id)` permite que Pedidos establezca una FK compuesta para preservar la relación en el mismo tenant.

### sales_channels

- `1745000000000-AddSalesChannels` crea un catálogo empresarial vacío con UUID, tenant, código de 30 caracteres, nombre de 100, descripción opcional de 255, estado activo de forma predeterminada y marcas de creación y edición.
- Los índices de nombre y código normalizados incluyen las filas inactivas. La clave única `(tenantId, id)` permite una FK compuesta de Pedidos y Cotizaciones que preserve la pertenencia y la referencia histórica.

### cancellation_return_reasons y cancellation_return_reason_uses

- `1746000000000-AddCancellationReturnReasons` crea el catálogo empresarial vacío. Usa UUID, código de 30 caracteres, nombre de 100, descripción opcional de 255 y marcas de creación y edición. `type` admite `CANCELLATION` y `RETURN`. Los booleanos de observaciones y estado se almacenan como `NOT NULL`.
- Los índices únicos de nombre y código normalizados se acotan por empresa y tipo, incluidos los registros inactivos. Se permite reutilizar nombre y código en el otro tipo.
- `cancellation_return_reason_uses` referencia la clave `(tenantId, id, type)` del motivo. La FK impide modificar el tipo o borrar la fila referenciada. La API obtiene `isTypeLocked` mediante la existencia del uso registrado. [ADR-0005](decisions/ADR-0005-proteccion-del-tipo-de-motivo.md).

## Estrategia multi-tenant

La relación usuario-empresa existe mediante `tenant_memberships`. El catálogo resuelve la empresa a partir del JWT, valida el estado y la membresía actuales y limita las consultas y escrituras a ese `tenantId`.

## Monedas

`currencies` usa UUID y código único junto a tipo, nombre, símbolo, precisión, estado global y fechas. El seed de CRX-020 inserta cinco monedas fiduciarias por código con `ON CONFLICT DO NOTHING`. La migración de CRX-021 incorpora USDT como criptoactivo.

`tenant_currencies` usa UUID y una clave única `(tenantId, currencyId)`. La deshabilitación cambia `enabled` y conserva la fila. La FK a `currencies` restringe el borrado de registros referenciados.

`tenants.baseCurrencyId` y `tenants.defaultCurrencyId` empiezan en `NULL`. Un CHECK exige que ambas estén ausentes o presentes. Dos claves foráneas compuestas usan `(id, currencyId, currencySettingsEnabled)` con un valor generado `true` y referencian la clave única `(tenantId, currencyId, enabled)` de `tenant_currencies`. PostgreSQL valida la pertenencia, la habilitación y la conservación de las asociaciones asignadas. [ADR-0003](decisions/ADR-0003-configuracion-monetaria-empresarial.md).

## Tasas de cambio

`1743000000000-AddExchangeRates` añade `kind` a `currencies`. Conserva el formato de tres letras para registros fiduciarios y permite identificadores de tres a doce caracteres para criptoactivos. Agrega USDT como `CRYPTO`.

| Tabla | Alcance y claves |
|---|---|
| `exchange_rate_settings` | Una fila por empresa con modo y pares compatibles seleccionados. |
| `exchange_rate_runs` | Ejecución global con horario único si fue programada, estado de persistencia, tiempos, resultados y motivo de interrupción o error. |
| `tenant_exchange_rate_runs` | Resultado de cada ejecución visible en una empresa, con clave compuesta por empresa y ejecución. |
| `exchange_rate_readings` | Lecturas HTTPS compartidas por par, vigencia y proveedor. La revisión incremental ordena correcciones. |
| `tenant_exchange_rates` | Historial empresarial. Las monedas apuntan a `tenant_currencies (tenantId, currencyId)`. La referencia a lectura es única dentro de cada empresa. |

Las tasas se almacenan en `numeric(30,8)` y se intercambian como cadenas. Los instantes de tasas son `timestamptz`. Las referencias de Monedas conservan asociaciones históricas aunque se deshabiliten. La reversión de la migración elimina el historial de CRX-021 y requiere retirar las asociaciones activas o históricas a USDT antes de eliminar ese registro global. [ADR-0004](decisions/ADR-0004-sincronizacion-de-tasas-de-cambio.md).

## Migraciones

- Implementada: migración inicial.
- Implementada: `1731000000000-AddTenantMemberships`.
- Implementada: `1732000000000-AddTenantConfiguration`.
- Implementada: `1734000000000-AddBranchesAndAudit`.
- Implementada: `1735000000000-AddProductCategories`.
- Implementada: `1736000000000-AddProductAttributes`.
- Implementada: `1737000000000-AddProductAttributeValues`.
- Implementada: `1738000000000-AddProductColors`.
- Implementada `1739000000000-AddPersonalizationTechniques`.
- Implementada `1740000000000-AddUnitsOfMeasure`.
- Implementada `1741000000000-AddCustomizationLocations`.
- Implementada `1742000000000-AddCurrencies`.
- Implementada `1744000000000-AddDeliveryMethods`.
- Implementada `1745000000000-AddSalesChannels`.
- Implementada `1746000000000-AddCancellationReturnReasons`.
- Pendientes: permisos personalizables y entidades operativas de productos.

## Plantillas empresariales

La migración `1747000000000-AddCatalogTemplates` introduce cuatro tablas.

| Tabla | Identidad e integridad |
|---|---|
| `catalog_templates` | UUID y versión como clave primaria. Código y versión únicos. |
| `catalog_template_items` | Plantilla, versión y clave estable. La FK de dependencias pertenece a la misma revisión. El payload JSON contiene los campos del DTO de destino. |
| `tenant_template_applications` | UUID, empresa, revisión, selecciones, usuario, resultado y detalle. La FK conserva la revisión publicada. Se guarda el nombre del usuario para el historial. La lista se indexa por empresa, fecha e ID. |
| `tenant_template_item_mappings` | Una asociación por empresa, catálogo y clave canónica y una por UUID de destino dentro del mismo ámbito. FK compuesta a la aplicación empresarial de origen. El servicio resuelve el destino polimórfico en su repositorio. |

El rollback de esta migración retira definiciones, historial y asociaciones. Las altas de catálogos empresariales viven en sus tablas normales y conservan sus UUID. La primera migración inicializa cinco plantillas sin aprovisionar empresas. [ADR-0006](decisions/ADR-0006-aprovisionamiento-de-plantillas.md).

## Productos

La migración `1748000000000-AddProducts` agrega `products` y `product_variants`. Producto conserva UUID, tenant, código normalizado único por empresa, metadatos, capacidades, modalidades y estado. La base comprueba las enumeraciones y la operación sin stock de los servicios.

La categoría usa una FK empresarial compuesta. La unidad base usa una FK a `units_of_measure.id` con un trigger que exige estado activo y pertenencia empresarial u origen estándar al crear o cambiar la referencia. Las referencias ya guardadas admiten que el maestro se inactive. La unidad referenciada queda protegida contra cambios de factor de conversión, magnitud, origen y pertenencia.

Variante usa FK compuesta al producto, una clave única de combinación por producto y tenant, y las claves únicas `(tenantId, id)` y `(tenantId, productId, id)` para relaciones posteriores. La combinación vacía identifica la variante interna creada con el producto. [ADR-0007](decisions/ADR-0007-identidad-de-productos-y-variantes.md).

## Configuración de producto

| Migración | Tablas y restricciones principales |
|---|---|
| `1749000000000-AddProductAttributeAssignments` | `product_attribute_assignments` conserva el vínculo único de atributo por producto y tenant. `product_attribute_assignment_values` usa FK al valor de Selección del mismo atributo o al Color empresarial. Las selecciones retiradas conservan UUID y estado. |
| `1750000000000-AddProductCustomizations` | `product_customizations` conserva pares únicos de ubicación y técnica por producto y tenant, con FKs compuestas y comprobación de maestros activos en altas y reactivaciones. Expone unicidad `(tenantId, productId, id)`. |
| `1751000000000-AddProductUnitEquivalences` | `product_unit_equivalences` conserva UUID de unidad base y alternativa, uso, tipo, política de fracciones y factor `numeric(30,12)`. Las FKs conservan ambos maestros. Se comprueban pertenencia, vigencia al vincular y compatibilidad dimensional. |

Las cuatro tablas se vinculan a la empresa por el producto, la asignación y sus respectivos maestros. Los triggers preservan atributos, colores y unidades que ya sostienen configuraciones de producto. [ADR-0008](decisions/ADR-0008-configuracion-de-productos.md).

## Variantes y dimensiones de personalización

- `1752000000000-AddVariantChoices` crea `product_variant_choices`. Sus FKs compuestas validan empresa, producto, variante, asignación y selección. La clave primaria reserva una elección por atributo de variante. `product_variants` mantiene su restricción de combinación única y agrega un índice para las variantes explícitas activas.
- `1753000000000-AddCustomizationDimensions` extiende `product_customizations` con cuatro límites opcionales `numeric(30,12)`, notas y una FK a la unidad de longitud. Las restricciones verifican positividad, orden de límites, unidad activa de la empresa o estándar al asignarla, y protegen las conversiones de unidades referenciadas. [ADR-0009](decisions/ADR-0009-variantes-y-dimensiones.md).

## Identificadores, imágenes y componentes de producto

| Migración | Tablas y restricciones principales |
|---|---|
| `1754000000000-AddProductVariantIdentifiers` | `product_variant_identifiers` referencia `(tenantId, productId, variantId)`. La combinación de empresa, tipo y valor es única. Un índice parcial admite a lo sumo un identificador vigente de cada tipo por variante. |
| `1755000000000-AddProductImages` | `product_images` referencia producto y variante con FKs compuestas. Guarda contenido y miniatura WebP en `bytea` y aplica unicidad parcial de principal por ámbito. Al retirar una imagen, conserva sus metadatos y vacía ambas columnas binarias. |
| `1756000000000-AddProductComponents` | `product_components` conserva producto padre, producto y variante componente, UUID de unidades, UUID de equivalencia, estado, cantidad y factor `numeric(30,12)`. Una clave única incluye las filas inactivas y los destinos sin variante. Un trigger bloquea el cambio de tipo de kit con componentes activos. |

[ADR-0010](decisions/ADR-0010-identificadores-imagenes-y-componentes.md).

## Historial de producto

`1757000000000-IndexProductAuditHistory` añade `audit_logs.productId` como UUID opcional. Reconstruye el vínculo con productos de la misma empresa desde `entityId` o `metadata.productId` y conserva los valores originales de auditoría. Los eventos de otros módulos y los eventos sin relación verificable conservan el vínculo vacío. El índice parcial `IDX_audit_logs_product_history` abarca empresa, producto, fecha e ID. La referencia conserva el UUID histórico de forma independiente al ciclo de vida del producto. [ADR-0011](decisions/ADR-0011-historial-de-productos.md).
