# Sistema de diseño

## Identidad

Creatix usa una identidad moderna, tecnológica y creativa basada en una C inspirada en una paleta de pintura. Las interfaces deben ser limpias, premium y responsive.

## Tokens reales

Los valores implementados en `front/src/styles.scss` incluyen:

- `--cx-primary: #7c3aed`
- `--cx-secondary: #4f46e5`
- `--cx-accent: #2dd4a`
- `--cx-dark: #0f172a`
- `--cx-background: #f8fafc`
- `--cx-surface: #ffffff`
- `--cx-border: #e2e8f0`
- `--cx-text-secondary: #64748b`
- `--cx-success: #10b981`
- `--cx-warning: #f59e0b`
- `--cx-error: #ef4444`
- `--cx-gradient: linear-gradient(110deg, #7c3aed 0%, #4f46e5 45%, #2dd4bf 100%)`

Nota: el valor definido en el acuerdo se describió como `#2DD4BF`; la implementación contiene `#2dd4a` como color del token, distinto del final usado por el degradado. Esta diferencia debe corregirse cuando se trate el sistema de diseño.

## Navegación

Creatix App usa una navegación principal inferior flotante y redondeada:

Inicio, Pedidos, Producción, Inventario, Ventas y Reportes.

Configuración y perfil se mantienen en el header o mecanismos complementarios.

El menú inferior contiene Inicio, Pedidos, Producción, Inventario, Ventas, Reportes y Configuración.
Debe mantener degradado corporativo, indicador activo y reserva inferior en el contenido.

## Centro de Configuración

- La referencia visual es [Configuración Creatix v2](prototypes/configuracion-creatix-v2.html). En escritorio se usa un menú lateral con búsqueda y grupo activo, seguido por el panel con breadcrumb, título, ilustración y tarjetas de altura uniforme por fila.
- A 900 px o menos se usan acordeones con nombre del grupo, descripción, conteo de opciones e indicador de expansión. A 680 px o menos las tarjetas se apilan en una columna. El último acceso queda por encima de la barra flotante al final del desplazamiento.
- La búsqueda muestra resultados agrupados por los permisos de la empresa activa. Las tarjetas `cx-settings-card` abren íntegramente la pantalla de destino. `cx-drawer` se reserva para operaciones internas, como altas, edición, detalle y preferencias.
- El layout global de Creatix conserva el logo, encabezado, buscador global, empresa activa, notificaciones, perfil y navegación inferior. [Rutas y guía de prueba](verification/settings-ui/README.md).

## Ruta de navegación

Usar `cx-breadcrumb` con los elementos en orden, desde Inicio hasta la pantalla actual. Inicio usa una casa morada de 16 px. En escritorio, la ruta muestra enlaces de 13 px en `--cx-text-secondary` y chevrons de 16 px en `#94A3B8`. Los elementos tienen una separación de 8 px y el componente un margen inferior de 16 px. La página actual usa `--cx-dark` y peso 600. Los enlaces conservan el subrayado desactivado y cambian a `--cx-primary` con hover o foco. La transición de color dura 160 ms y se desactiva con la preferencia de movimiento reducido.

A 680 px o menos, el breadcrumb muestra un enlace con flecha y el texto **Volver a [nivel padre]**. El destino es el antecedente navegable más cercano, incluidos sus parámetros de ruta. El enlace permite que las etiquetas largas ocupen varias líneas y ofrece un área táctil de al menos 44 × 44 px.

El contenedor usa `nav` con `aria-label="Ruta de navegación"`. La página actual se identifica por `aria-current="page"` en ambos modos. Los enlaces admiten Tab y Enter, muestran el foco y conservan el historial de Angular Router. Los iconos son decorativos. [API del componente](COMPONENTS.md#ruta-de-navegación).

## Patrones CRUD aprobados

Las referencias oficiales son [Usuarios](prototypes/users-management.html) para el patrón CRUD general, [Categorías](prototypes/categories-management.html) para la tabla jerárquica y [Atributos](prototypes/attributes-management.html) para el catálogo de atributos dinámicos.

- Página: breadcrumb, título, descripción y acción principal.
- Resumen: tres `cx-stat-card` como máximo para indicadores compactos.
- Listado: toolbar con búsqueda y filtros, `cx-table`, badges y acciones contextuales.
- Paginación: `cx-pagination`.
- Estados vacíos: `cx-empty-state`.
- Creación y edición: `cx-drawer` lateral derecho.
- Formularios: validación visible, estado de carga, prevención de doble envío y acciones Cancelar/Guardar.
- Accesibilidad: cierre con Escape, foco inicial y labels asociados.
- Responsive: filtros apilables, tabla con desplazamiento horizontal y acciones accesibles.

### Categorías de productos

- El header incluye el logo oficial y la navegación flotante mantiene Configuración activa.
- Los indicadores muestran principales, subcategorías y registros activos. La paginación mantiene las subcategorías junto con su principal.
- `cx-action-menu` es el estándar para acciones de fila. El activador de tres puntos abre un menú junto a la fila, sobre la tabla, con acciones destructivas en rojo.
- En pantallas pequeñas los tres indicadores se compactan, la tabla se desplaza horizontalmente y el layout reserva espacio para la navegación flotante.

### Atributos de productos

- Los indicadores muestran total, atributos que permiten variantes y activos. El listado muestra un icono por tipo y distintivos de tipo, variantes y estado. La búsqueda incluye nombre, código y descripción.
- El nombre abre el detalle para los roles con acceso a consulta. El detalle incluye el código, el tipo, la unidad cuando corresponda, el uso en variantes y el estado.
- El formulario muestra una ayuda según el tipo de dato, una unidad de texto para Medida y un interruptor para permitir variantes. El cambio de estado se confirma en el modo centrado de `cx-drawer`.

### Valores de atributos

- El [prototipo de Valores](prototypes/attribute-values-management.html) define un panel de atributos con búsqueda, conteo y selección, junto a un panel de valores con ficha del atributo, indicadores, filtros y tabla.
- Ambos paneles usan `cx-pagination` de forma independiente. La selección y los filtros de valores se conservan al paginar los atributos. Cambiar de atributo restablece la búsqueda, el estado y la página de la tabla.
- En tablet y móvil el selector se ubica sobre la tabla. La tabla conserva el desplazamiento horizontal. La barra inferior mantiene la reserva del layout compartido.

### Colores de productos

- La [referencia visual de Colores](prototypes/colors-management.html) incluye tres indicadores empresariales, búsqueda, filtros, tabla con muestras y selector de tamaño de página de 10, 20 o 50 registros.
- Las muestras de la tabla y del drawer usan el mismo componente con borde para colores claros. La vista de un multicolor conserva el orden de sus bandas y la de un estampado se identifica como simbólica.
- El drawer adapta sus campos al tipo elegido. El cambio de estado abre la confirmación centrada. La tabla usa desplazamiento horizontal en móvil y los controles de paginación conservan espacio por encima de la navegación inferior.

