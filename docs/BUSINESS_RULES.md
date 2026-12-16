# Reglas de negocio

## Modelo conceptual aprobado

Distinciones previstas:

- Producto físico.
- Variante.
- Materia prima.
- Diseño.
- Técnica de personalización.
- Servicio de personalización.
- Producto terminado.

Un diseño puede reutilizarse en varios productos. Un producto puede tener múltiples estampados o personalizaciones. Las variantes admiten atributos dinámicos como talla, color, material y acabado.

## Modalidades

- Producción bajo pedido.
- Producción para stock.
- Venta directa.

## Estados independientes

El estado de pago, producción y entrega deben mantenerse independientes. Un pedido puede estar pagado sin estar producido. Un pedido puede contener productos con avances de producción distintos.

## Campañas

Las campañas deberán agrupar diseños, productos, precios, pedidos, gastos, materiales, producción, ventas y rentabilidad.

## Monedas

El catálogo global se inicializa con USD, EUR, VES, COP y MXN como monedas fiduciarias y USDT como criptoactivo. Cada empresa habilita sus propias monedas y define explícitamente su moneda base y predeterminada. Las dos preferencias se inicializan juntas y pueden apuntar a la misma moneda habilitada.

Deshabilitar conserva la asociación y sus referencias. Si la moneda es base o predeterminada, primero debe cambiarse esa preferencia. Una moneda retirada del catálogo global deja de ser elegible para habilitación o asignaciones nuevas. Las preferencias ya asignadas se conservan.

Los módulos financieros deben declarar qué operaciones dependen de la base y qué obligaciones impiden deshabilitar cada moneda. El backend rechaza los cambios protegidos y conserva la opción de editar la predeterminada. Cambiar la predeterminada afecta selecciones futuras y conserva el historial. [Integración financiera](decisions/ADR-0003-configuracion-monetaria-empresarial.md#integración-financiera).

## Tasas de cambio

- Un registro manual exige dos monedas distintas, activas y habilitadas. La fuente declarada y el método de captura son campos independientes. Las tasas de mercado P2P reflejan una muestra de anuncios.
- Una empresa empieza en modo Manual. Actualizar ahora usa sus pares configurados en ambos modos. Los disparos de horario solo incorporan tasas para empresas con modo Automático y monedas habilitadas. La lectura de BCV se aplica en la fecha publicada y la de Binance P2P en el día de captura en Caracas.
- El historial se conserva si cambia la configuración o un proveedor corrige una tasa. Una corrección actualiza la revisión vigente para el mismo par, fuente y método. La revisión con vigencia futura queda programada hasta ese instante.
- La selección comercial requiere fuente y método explícitos. La consulta de tasas inversas o cruzadas conserva las referencias originales y exige una tercera moneda para el cruce. Los futuros módulos guardarán sus tasas aplicadas, monedas de negociación y de pago, importes y referencias junto a cada operación, pago o abono.
- Las tasas admiten hasta ocho decimales y 22 dígitos enteros. Las tasas manuales fuera de ese rango se rechazan. La mediana P2P se redondea a ocho decimales una vez y se descarta si queda en cero. Los derivados se representan con una razón exacta y el importe se redondea al convertir según la precisión de destino, con los empates alejándose de cero.

## Alcance actual

Se implementaron los catálogos de categorías, definiciones de atributos, valores de selección, colores, técnicas, unidades, ubicaciones de personalización y modalidades de entrega. Los módulos de productos, variantes, diseños, campañas, pedidos e inventario siguen pendientes.

## Categorías de productos

- Dos niveles por empresa. Se puede promover una subcategoría a principal, moverla a otra principal activa o convertir una principal sin hijos en subcategoría.
- Una categoría solo puede depender de una principal de la misma empresa. Se rechazan autorreferencias, ciclos y niveles adicionales.
- Los nombres son únicos entre hermanas, incluidas las principales. Los códigos son únicos por empresa. Ambas reglas incluyen registros inactivos, ignoran mayúsculas y comparan valores con espacios recortados y colapsados. Los códigos se guardan en mayúsculas.
- La desactivación conserva relaciones y no se propaga. Para desactivar una principal hay que desactivar primero sus subcategorías activas. Solo se permite crear, mover hacia una principal o activar una subcategoría cuando su principal está activa.
- OWNER y ADMIN consultan y administran. MEMBER consulta. VIEWER carece de acceso a este catálogo. Los permisos son `CATALOGS_VIEW` y `CATALOGS_MANAGE`.
- El Sprint 3 debe conservar la visibilidad de categorías inactivas en las consultas históricas y exigir categorías activas para asociaciones nuevas de productos.

## Atributos dinámicos

- Cada empresa define su propio catálogo. Nombre y código son únicos en la empresa, incluidos los inactivos, con espacios normalizados y comparación sin distinguir mayúsculas. Los códigos se guardan en mayúsculas.
- Los tipos disponibles son Texto, Numérico, Selección, Color, Referencia, Booleano y Medida. Medida referencia por UUID una unidad disponible. Los demás tipos se guardan con unidad nula.
- El atributo es descriptivo de forma predeterminada. Se puede marcar como generador de variantes sin cambiar su tipo.
- Desactivar conserva registros y relaciones. La definición de tipo y unidad queda protegida cuando existen valores vinculados.
- Cada escritura respeta la matriz empresarial de catálogos y registra auditoría junto con el cambio.

### Valores predefinidos

- Cada valor pertenece a un atributo de tipo Selección de la misma empresa. Color usa el catálogo empresarial de CREAT-4 y Referencia usará su catálogo correspondiente.
- El nombre y el código son únicos por atributo y empresa, incluidos valores inactivos. Se normalizan espacios y se guarda el código en mayúsculas. Otro atributo puede reutilizar el mismo nombre y código.
- Un atributo inactivo conserva la consulta de sus valores y bloquea altas, ediciones, cambios de estado y reordenamientos. Los valores conservan su propio estado al activar o desactivar el atributo.
- El orden entero positivo admite empates resueltos por UUID. Subir o bajar intercambia el valor con su vecino en el orden completo, incluidos registros filtrados o en otra página, y renumera las posiciones desde uno en la misma transacción.
- Crear valores solo agrega opciones al catálogo. En Sprint 3, el backend deberá ofrecer valores y atributos activos para nuevas asociaciones. Las vistas históricas conservarán las referencias. Desactivar un valor no modifica productos o variantes que lo utilicen.

### Colores de productos

- La empresa define su catálogo de colores. El nombre y el código son únicos dentro de la empresa, incluidos los registros inactivos. Se normalizan espacios y mayúsculas y los códigos se guardan en mayúsculas. Dos colores comerciales pueden compartir HEX.
- Sólido exige exactamente un HEX. Multicolor exige de dos a seis HEX distintos y conserva el orden ingresado. Los códigos se guardan en mayúsculas con formato `#RRGGBB`.
- Estampado exige un nombre descriptivo y representa la apariencia del producto base. Se muestra una vista previa simbólica. Los diseños personalizados corresponden al Sprint 3.
- Cada color conserva un UUID y su historial al desactivarse. Las nuevas asociaciones deberán exigir colores activos. Los productos y variantes previamente asociados conservarán su referencia y su estado.
- El catálogo permite cambiar de tipo con los campos válidos del tipo de destino. Al implementar las asociaciones, el Sprint 3 deberá rechazar todo cambio incompatible con el uso existente del color.

## Técnicas de personalización

- Cada empresa define sus técnicas. El nombre y el código son obligatorios y únicos por empresa, incluidos los registros inactivos. Se recortan y colapsan espacios y se compara sin distinguir mayúsculas. El código se guarda en mayúsculas. Los límites son 80 caracteres para nombre, 20 para código y 500 para descripción opcional.
- Una técnica puede crearse activa o inactiva y cambiar de estado. La desactivación conserva el UUID y las referencias históricas. Las consultas de detalle admiten técnicas de ambos estados.
- En el Sprint 3, un producto podrá admitir varias técnicas y una técnica podrá usarse en varios productos. Para crear o cambiar una asociación, el backend deberá validar el UUID, la pertenencia a la misma empresa y que la técnica continúe activa. La misma regla se aplica a los servicios de personalización cuando se implementen. Los productos asociados conservarán su estado al desactivar una técnica.
- La técnica es un catálogo independiente. Las futuras asociaciones con productos compatibles, servicios de personalización, materiales compatibles, costos de producción, maquinaria, tiempos estimados y control de calidad deberán usar la referencia empresarial por UUID. Diseños, variantes e inventario quedan en sus propios módulos.

## Unidades de medida

- Cada magnitud tiene una base estándar. Las 14 unidades estándar están disponibles para todas las empresas y son de solo lectura en Creatix App. Las unidades empresariales tienen factores fijos, pertenecen a una sola empresa y no pueden compartir nombre o código con una estándar. El símbolo conserva las mayúsculas significativas. [Tabla de magnitudes y factores](sprints/sprint-02/CRX-017.md#unidades-estándar-y-precisión).
- La conversión multiplica la cantidad por el factor de origen y divide por el factor de destino, con aritmética decimal exacta y redondeo una sola vez. Ambas unidades deben tener la misma magnitud y estar disponibles para la empresa.
- Una unidad activa puede asociarse a un atributo Medida. Al desactivarla se conserva la referencia existente y se excluye de nuevas asociaciones. Atributos con texto histórico sin equivalencia requieren selección explícita de una unidad activa antes de volver a usarse. Una unidad referenciada conserva magnitud y factor.
- Productos, compras, inventario y producción deberán almacenar referencias por UUID, validar empresa, estado y magnitud en nuevas operaciones y preservar el factor histórico de los movimientos cuando afecte cantidades o costos. Las presentaciones con factores distintos por producto se definirán en su módulo.

## Ubicaciones de personalización

- La ubicación identifica una zona física del producto. Cada empresa gestiona su catálogo con `CATALOGS_VIEW` y `CATALOGS_MANAGE`.
- Los nombres y códigos son únicos por empresa en ambos estados. Se recortan y colapsan espacios del nombre y código, la unicidad ignora mayúsculas y el código se guarda en mayúsculas. La descripción opcional conserva el formato interno y recorta los extremos.
- El estado predeterminado es activo. Desactivar conserva el UUID y la consulta histórica. Las futuras asociaciones validarán en el backend que la ubicación pertenezca a la empresa y esté activa al guardar.
- El catálogo inicia vacío y las altas, ediciones y cambios de estado quedan auditados.

## Modalidades de entrega

- Cada empresa administra sus modalidades. Nombre y código son obligatorios y únicos por empresa en ambos estados. Se normalizan los espacios, se ignoran diferencias de mayúsculas al comparar y se guarda el código en mayúsculas.
- El catálogo inicia vacío y el estado predeterminado de cada alta es activo. Desactivar conserva el UUID y la consulta histórica. La API de catálogo permite conservar una modalidad mediante activación o desactivación.
- Los cuatro booleanos son independientes. `requiresAddress` exige una dirección de entrega. `requiresDate` exige una fecha. `allowsAdditionalCost` habilita la captura de un cargo opcional. `requiresTracking` exige una referencia manual de seguimiento o guía.
- Pedidos deberá validar tenant y estado activo en nuevas asociaciones, guardar el UUID de la modalidad y conservar los requisitos aplicados en cada pedido. Los cambios posteriores del catálogo se aplicarán a nuevas operaciones.
- Cuando un pedido registre un costo de entrega, lo manejará según la moneda base, de negociación y de pago, la tasa aplicada y los importes históricos. El catálogo almacena la autorización booleana de ese cargo.

## Canales de venta

- La empresa define los canales que identifican el origen comercial de cotizaciones y pedidos. Modalidad de entrega y método de pago se registran en sus campos respectivos.
- Nombre y código son obligatorios y únicos por empresa, incluidos los registros inactivos. Se recortan y colapsan los espacios, se compara sin distinguir mayúsculas y el código se guarda en mayúsculas. El catálogo inicia vacío y el alta queda activa de forma predeterminada.
- Desactivar conserva el UUID y permite consultar el canal en ambos estados. Cotizaciones y Pedidos deberán exigir un canal activo del mismo tenant al registrar una nueva asociación. Los reportes podrán agrupar por UUID y conservar las referencias cuando el canal se desactive.

## Motivos de cancelación y devolución

- Cada motivo empresarial es de tipo Cancelación o Devolución. Nombre y código normalizados se reservan dentro de su empresa y tipo en ambos estados. El catálogo inicia vacío y el estado predeterminado de cada alta es activo.
- Desactivar conserva el UUID, la clasificación y el uso histórico. El tipo se puede editar hasta registrar el primer uso histórico. Las observaciones, el estado, el nombre, el código y la descripción conservan su edición con la validación vigente.
- Una nueva cancelación o devolución deberá validar el UUID, el tenant, el estado activo y el tipo que corresponda. Si `requiresObservations` está activo, el frontend y el backend deberán exigir una observación no vacía tras recortar espacios. Cada operación conserva el requisito y la observación registrados en su momento. [ADR-0005](decisions/ADR-0005-proteccion-del-tipo-de-motivo.md).
- Los futuros reembolsos deberán conservar moneda original y efectiva, tasa original y tasa de reembolso cuando aplique, importes históricos y la descomposición de pagos parciales y mixtos.

## Roles empresariales implementados

- OWNER: control empresarial completo.
- ADMIN: administra empresa, usuarios y operaciones.
- MEMBER: opera y consulta.
- VIEWER: solo consulta.

Los permisos granulares se agrupan en visión y edición de tenant, usuarios y operaciones. Los permisos personalizados por empresa no están implementados.

## Plantillas empresariales

Aplicar una plantilla es opcional y cada empresa puede seleccionar varios catálogos de varias plantillas. Los cambios se restringen a los catálogos seleccionados. Se reutilizan vínculos por clave canónica y se conservan los registros manuales inequívocos e inactivos. Las colisiones se omiten con detalle y las dependencias obligatorias sin resolver bloquean la ejecución.

Los elementos compartidos se vinculan al mismo UUID dentro de la empresa y los estándares de unidades referencian el catálogo global. La configuración monetaria, proveedores, habilitaciones, tasas, preferencias y sincronización quedan intactos. El historial es de solo lectura. [ADR-0006](decisions/ADR-0006-aprovisionamiento-de-plantillas.md).

## Productos

- El código se normaliza con mayúsculas y espacios simples. Su unicidad abarca productos activos e inactivos de la misma empresa.
- El abastecimiento preferido orienta operaciones futuras. Se pueden registrar productos sin existencias para cualquiera de las modalidades. Un servicio usa control Ninguno y se realiza bajo pedido.
- La categoría y el material son opcionales. Material usa texto. La unidad base es obligatoria. Una nueva asociación requiere una categoría activa de la empresa y una unidad activa estándar o de la empresa. Si un maestro se desactiva después, el producto conserva su referencia.
- El alta genera la variante interna en la misma transacción. Al desactivar o reactivar un producto se conservan sus UUID, código y variantes. Los cambios efectivos se auditan con CRX-010. [ADR-0007](decisions/ADR-0007-identidad-de-productos-y-variantes.md).

## Configuración de producto

- Los atributos de producto son opcionales. Selección y Color usan valores maestros activos para nuevas asociaciones. Un valor retirado conserva la referencia histórica. Las dimensiones de variantes explícitas conservan sus valores permitidos; una dimensión existente puede admitir valores adicionales. La finalidad descriptiva admite valores libres según el tipo de atributo.
- Personalización permite varios pares de ubicación y técnica activos por producto. Reemplazar un par conserva el anterior inactivo. Si se desactiva un maestro, el vínculo se conserva y la nueva asociación o reactivación requiere maestros activos.
- Compra, Venta y Consumo pueden usar unidades alternativas. Una equivalencia dimensional compara factores de unidades de la misma magnitud y una comercial define un factor propio por producto. Los controles Periódico y Ninguno admiten operar sin equivalencias. La cantidad de prueba respeta la política de fracciones del vínculo. [ADR-0008](decisions/ADR-0008-configuracion-de-productos.md).

## Variantes y dimensiones

- Un producto admite múltiples variantes con un valor permitido por atributo generador. La vista previa propone hasta 200 combinaciones y conserva las ya registradas. Cada variante usa la misma identidad al pasar a inactiva o reactivarse.
- Al activar la primera variante explícita se desactiva la predeterminada. Al desactivar la última se recupera la variante predeterminada original. Para reactivar una variante, todos sus valores deben seguir disponibles.
- Las dimensiones pertenecen al par de ubicación y técnica ya registrado. Ancho y alto admiten límites parciales o vacíos. Los valores informados requieren una unidad de longitud, deben ser positivos y el mínimo de cada eje no supera al máximo. [ADR-0009](decisions/ADR-0009-variantes-y-dimensiones.md).

## Identificadores, imágenes y componentes de producto

- Una variante activa de un producto activo puede registrar un SKU y un código de barras opcionales. La empresa reserva cada valor normalizado por tipo, incluso después de retirarlo. La generación permite usar los valores de la combinación o el UUID de variante. La aplicación conserva los SKU vigentes y confirma la selección de la vista previa en una transacción.
- Cada ámbito de imagen admite una sola principal. Al elegir una portada se prioriza la principal y luego el orden. Una variante sin imagen usa la portada del producto si existe. Las imágenes son comerciales, opcionales y se entregan mediante una lectura autorizada del producto.
- Un kit comercial activo puede usar productos o variantes activas de la empresa. Un destino solo admite una asociación por kit. Las altas y reactivaciones rechazan ciclos directos e indirectos. La cantidad positiva usa una unidad base activa o una equivalencia de Consumo vigente, respeta sus fracciones y conserva el factor aplicado. La composición comercial queda disponible aunque después se desactive una referencia.

[ADR-0010](decisions/ADR-0010-identificadores-imagenes-y-componentes.md).

## Ficha e historial de producto

- La ficha usa los permisos de Catálogos para consulta y edición. Los kits y los productos con composición histórica muestran Componentes.
- OWNER y ADMIN pueden consultar el historial de CRX-010 para un producto de la empresa activa. Incluye eventos de producto y sus asociaciones y presenta fecha y nombre vigente del responsable cuando está disponible. Cada mutación de Producto registra el vínculo de auditoría en su transacción. [ADR-0011](decisions/ADR-0011-historial-de-productos.md).
