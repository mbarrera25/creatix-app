# Sprint 2 · Catálogos maestros

## Bloque 1

- [CRX-012 · Gestión de categorías y subcategorías](CRX-012.md) · [CREAT-1](https://devboxteam.atlassian.net/browse/CREAT-1).
- [CRX-013 · Gestión de atributos dinámicos](CRX-013.md) · [CREAT-2](https://devboxteam.atlassian.net/browse/CREAT-2).
- [CRX-014 · Gestión de valores de atributos](CRX-014.md) · [CREAT-3](https://devboxteam.atlassian.net/browse/CREAT-3).
- [CRX-015 · Gestión de colores](CRX-015.md) · [CREAT-4](https://devboxteam.atlassian.net/browse/CREAT-4).
- [CRX-016 · Gestión de técnicas de personalización](CRX-016.md) · [CREAT-5](https://devboxteam.atlassian.net/browse/CREAT-5).

El Sprint 2 reutiliza los permisos `CATALOGS_VIEW` y `CATALOGS_MANAGE` para los catálogos maestros. Al guardar un valor, CRX-014 valida que el atributo esté activo y usa la clave foránea compuesta documentada en [Base de datos](../../DATABASE.md).

## Bloque 2

- [CRX-017 · Gestión de unidades de medida](CRX-017.md) · [CREAT-6](https://devboxteam.atlassian.net/browse/CREAT-6). Catálogo de unidades estándar y empresariales con integración a atributos Medida.
- [CRX-019 · Ubicaciones de personalización](CRX-019.md) · [CREAT-8](https://devboxteam.atlassian.net/browse/CREAT-8). Catálogo empresarial de zonas de aplicación en productos.
- [CRX-020 · Gestión de monedas](CRX-020.md) · [CREAT-9](https://devboxteam.atlassian.net/browse/CREAT-9). Catálogo global, disponibilidad y preferencias monetarias por empresa.
- [CRX-021 · Gestión manual y automática de tasas de cambio](CRX-021.md) · [CREAT-10](https://devboxteam.atlassian.net/browse/CREAT-10). Registro empresarial, historial, BCV, Binance P2P y resolución por vigencia.

## Bloque 4

- [CRX-023 · Modalidades de entrega](CRX-023.md) · [CREAT-12](https://devboxteam.atlassian.net/browse/CREAT-12). Catálogo empresarial con requisitos para futuros pedidos.
- [CRX-024 · Canales de venta](CRX-024.md) · [CREAT-13](https://devboxteam.atlassian.net/browse/CREAT-13). Catálogo empresarial del origen comercial.
- [CRX-025 · Motivos de cancelación y devolución](CRX-025.md) · [CREAT-14](https://devboxteam.atlassian.net/browse/CREAT-14). Catálogo empresarial con observaciones configurables y protección del tipo histórico.

## Bloque 5

- [CRX-026 · Inicialización de catálogos empresariales](CRX-026.md) · [CREAT-15](https://devboxteam.atlassian.net/browse/CREAT-15).

## Navegación de Configuración

El directorio rediseñado agrupa los catálogos del Sprint 2 y los accesos administrativos de las historias CRX-002, CRX-004, CRX-005 y CRX-008 a CRX-010. Cada tarjeta abre su ruta existente. [Mapa de accesos y prueba manual](../../verification/settings-ui/README.md).

## Dependencia funcional del Sprint 3

Los productos deberán mostrar las categorías inactivas en las consultas históricas y ofrecer solo categorías activas al crear o cambiar una asociación. La validación de nuevas asociaciones debe aplicarse en el backend.

Las nuevas asociaciones de productos y variantes con valores predefinidos deberán validar en el backend que el atributo y el valor estén activos y pertenezcan a la misma empresa. Las consultas históricas conservarán los valores inactivos. Desactivar un valor no deberá eliminar ni modificar los productos o variantes que ya lo utilicen.

Los atributos de tipo Color tomarán las opciones disponibles de `GET /api/tenants/active/catalogs/product-colors/active`. La asociación guardará el UUID empresarial del color. El módulo de productos deberá validar el tipo del atributo, la pertenencia y los estados de ambos registros al crear la asociación. También deberá conservar colores inactivos en el historial e impedir cambios de tipo incompatibles con las referencias existentes. [Decisión sobre tonos](../../decisions/ADR-0002-tonos-del-catalogo-de-colores.md).

Los selectores de productos usarán el listado paginado de técnicas activas de CRX-016. Productos y técnicas podrán relacionarse de muchos a muchos mediante UUID y pertenencia empresarial. El backend deberá validar que la técnica siga activa al guardar una nueva asociación. Las asociaciones existentes y el estado de los productos se conservan al desactivar una técnica. [Reglas de integración](../../BUSINESS_RULES.md#técnicas-de-personalización).

Productos podrá reutilizar el selector de unidades activas por magnitud y la validación empresarial de CRX-017. Compras, inventario, costos y producción deberán preservar las conversiones aplicadas a operaciones históricas. [Reglas de unidades](../../BUSINESS_RULES.md#unidades-de-medida).

Al crear nuevas asociaciones con ubicaciones de personalización, el backend deberá exigir una ubicación activa de la misma empresa y conservar las referencias existentes cuando se desactive. [Reglas de ubicaciones](../../BUSINESS_RULES.md#ubicaciones-de-personalización).
