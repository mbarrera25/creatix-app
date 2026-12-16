# Componentes reutilizables

Los componentes viven en `libs/components/src/lib` y se exportan desde `public-api.ts`.

| Componente | Selector | Propósito | Estado |
|---|---|---|---|
| CxButton | `cx-button` | Acción visual primaria o secundaria | Implementado |
| CxInput | `cx-input` | Contenedor de campo y hint | Implementado |
| CxCard | `cx-card` | Contenedor visual | Implementado |
| CxBadge | `cx-badge` | Estado con tono visual | Implementado |
| CxBottomNavigation | `cx-bottom-navigation` | Navegación principal inferior | Implementado |
| CxBreadcrumb | `cx-breadcrumb` | Enlaces de Angular Router a los niveles anteriores y marca accesible de la página actual | Implementado |
| CxPageHeader | `cx-page-header` | Título, descripción y acción principal | Implementado |
| CxStatCard | `cx-stat-card` | Indicador compacto | Implementado |
| CxAvatar | `cx-avatar` | Iniciales visuales accesibles | Implementado |
| CxSelect | `cx-select` | Selector con API de formularios reactivos | Implementado |
| CxDrawer | `cx-drawer` | Panel lateral accesible | Implementado |
| CxDropdown | `cx-dropdown` | Panel de perfil y superficie flotante con anclaje mediante Popover | Implementado |
| CxActionMenu | `cx-action-menu` | Estándar de acciones de fila para pantallas CRUD | Implementado |
| CxTableToolbar | `cx-table-toolbar` | Contenedor de búsqueda y filtros | Implementado |
| CxTable | `cx-table` | Contenedor responsive de tablas | Implementado |
| CxEmptyState | `cx-empty-state` | Estado vacío o de carga | Implementado |
| CxPagination | `cx-pagination` | Navegación de páginas | Implementado |
| CxSettingsCard | `cx-settings-card` | Tarjeta responsive de Configuración con icono proyectado y enlace Angular mediante `route`. También admite botón con `clicked` y `disabled`. | Implementado |
| CxColorPicker | `cx-color-picker` | Selector nativo y campo HEX sincronizados mediante Reactive Forms | Implementado |
| CxColorSwatch | `cx-color-swatch` | Muestra de un HEX, una paleta ordenada o un estampado simbólico | Implementado |

## Convenciones

- Prefijo `cx`.
- API tipada.
- Accesible y responsive.
- Uso de tokens `--cx-*`.
- Sin lógica de negocio.

## Ruta de navegación

`cx-breadcrumb` recibe `items` con `label`, `route` y `queryParams` opcionales. El elemento Inicio usa `icon: 'home'`. La aplicación reutiliza `homeBreadcrumb` para esa entrada. El último elemento representa la página actual y sus antecedentes enlazan a sus destinos. Las etiquetas pueden ser datos dinámicos, como el nombre de un producto. El componente muestra la ruta completa en escritorio y selecciona el antecedente navegable más cercano para el enlace móvil. [Estándar visual](DESIGN_SYSTEM.md#ruta-de-navegación).

## Menú contextual de acciones

`cx-action-menu` recibe `menuId`, `label` y una lista de acciones con identificador, etiqueta, icono opcional, separador y estados oculto, deshabilitado o destructivo. Cada acción puede incluir una descripción visible vinculada mediante `aria-describedby`. Emite el identificador mediante `selected`. La pantalla determina qué acciones están disponibles según sus permisos.

El panel reutiliza `cx-dropdown` con la API Popover nativa del navegador. Se posiciona junto al activador en la capa superior, conserva el tamaño de la tabla y se cierra al pulsar fuera, usar Escape o cambiar el contexto de desplazamiento. Admite flechas, Home, End y Tab, y restituye el foco al activador al cerrar con el teclado.

`cx-drawer` acepta `data-drawer-focus` en el elemento que recibe el foco inicial, contiene el recorrido con Tab y devuelve el foco al control que lo abrió.

`cx-drawer` permite proyectar un icono de encabezado con `drawer-icon`, ajustar el ancho lateral con `--cx-drawer-width` y centrar las confirmaciones con `centered`. Atributos reutiliza estas opciones para su formulario, su detalle y el cambio de estado.

Al cambiar entre formulario y confirmación, `cx-drawer` enfoca el elemento `data-drawer-focus` del contenido visible y conserva el origen para restaurar el foco al cerrar.

## Paginación

`cx-pagination` recibe la página actual, el total de páginas y el resumen. Emite `pageChange` y anuncia el resumen al cambiar. Para varias instancias en una pantalla, `label` distingue sus regiones de navegación. `busy` deshabilita los controles mientras se carga la página. Valores de atributos reutiliza dos instancias para el panel de atributos y la tabla.

`cx-pagination` admite controles proyectados junto a los botones de avance y retroceso. Colores usa ese espacio para el tamaño de página. Los botones se anuncian como «Página anterior» y «Página siguiente».

## Controles de color

`cx-color-picker` implementa `ControlValueAccessor`. `label` distingue al campo HEX y al selector nativo. La pantalla aplica las reglas de longitud y unicidad por paleta. `cx-color-swatch` recibe `tones` y `pattern`, y admite distintos tamaños mediante `--cx-swatch-width` y `--cx-swatch-height`. Su borde permite distinguir muestras claras. La tabla aporta los datos textuales de la muestra.

## Selector de unidades de medida

`UnitOfMeasurePicker` usa `cx-input`, `cx-button` y `cx-pagination` para consultar unidades activas por nombre, código, símbolo o magnitud. Mantiene visible la unidad ya vinculada mientras el usuario cambia de página o filtro. El formulario de Atributos recibe el UUID de la unidad seleccionada. El CRUD reutiliza `cx-action-menu`, `cx-drawer`, `cx-select` y los componentes de página, tabla e indicadores.

## Tarjetas de indicadores

`cx-stat-card` admite la clase opcional `uniform` para ocupar la altura de su celda y reservar espacio para etiquetas y valores de varias líneas. La propiedad CSS `--cx-stat-value-size` permite aplicar un tamaño común a toda la fila. Tasas de cambio utiliza ambas opciones junto con `compact-mobile`.

## Pie del drawer

Tasas de cambio reutiliza `cx-drawer` con el slot opcional `drawer-footer`. El contenido proyectado queda visible debajo del cuerpo con scroll y dentro de la gestión de foco del drawer.

Modalidades de entrega usa ese slot con `--cx-drawer-width: 460px` y `--cx-drawer-body-flex: 1` para fijar el pie al borde inferior. `cx-button` acepta `formId` para asociar un botón de envío con un formulario del cuerpo. El estilo `_catalog-switch.scss` comparte el interruptor nativo entre Atributos y Modalidades.

`CatalogRecordsView` compone el listado, los indicadores y el drawer usando los componentes `cx`. El formulario, la paginación y los permisos usan `CatalogRecordsPage`. Canales de venta habilita orden por nombre y Modalidades de entrega proyecta los campos y las celdas de requisitos. Motivos de cancelación y devolución proyecta su filtro por tipo, sus celdas y sus campos de tipo y observaciones.

## Pendientes

Antes de implementar nuevos componentes, consultar este catálogo. Quedan pendientes dialog, toast y skeleton como componentes genéricos.

Categorías y Atributos reutilizan los componentes de listado y formulario. Los estilos de página de ambos catálogos se comparten en `front/src/app/shared/styles/_catalog-page.scss`.

Técnicas de personalización reutiliza los estilos del catálogo y `cx-breadcrumb`, `cx-page-header`, `cx-stat-card`, `cx-card`, `cx-table-toolbar`, `cx-table`, `cx-badge`, `cx-pagination`, `cx-empty-state` y `cx-settings-card`. `cx-action-menu`, `cx-button`, `cx-input` y `cx-select` integran las operaciones. El `cx-drawer` abre el formulario lateral o la confirmación centrada y conserva el foco de origen al cambiar entre ambos. La notificación de guardado se anuncia mediante `role="status"`.

El layout de Técnicas desplaza la zona de contenido por encima de `cx-bottom-navigation`. La barra fija usa `--cx-bottom-nav-height` y `--cx-bottom-nav-offset` para coordinar su tamaño y distancia respecto del contenido en cada resolución.

Ubicaciones reutiliza los mismos controles de Técnicas y comparte su lógica de listado, permisos, edición y confirmación de estados. Los errores de campo se vinculan al control mediante `aria-describedby` y el guardado se anuncia mediante `role="status"`.

Monedas reutiliza esos patrones de página y el drawer lateral para preferencias. Las confirmaciones usan el modo centrado y los menús muestran motivos de protección. Cuando hay más de 20 monedas habilitadas, el drawer usa búsqueda y `cx-pagination` sobre resultados del backend y mantiene visibles las selecciones.

## Plantillas empresariales

La pantalla combina tarjetas, indicadores uniformes, toolbar, tabla, paginación y menú de detalle con `_catalog-page.scss`. Comparte el drawer de 460 px, su pie fijo y el modo centrado para confirmar. Usa el patrón de avisos de Catálogos mediante `role="status"`. [Historia](sprints/sprint-02/CRX-026.md).
