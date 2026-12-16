# ADR-0007 · Identidad de productos y variantes

Fecha 2026-12-15. Decisión registrada para CRX-027.

## Contexto

Las próximas historias vinculan atributos, variantes, identificadores, personalización, unidades y componentes con el producto. Esas asociaciones deben conservar su identidad durante transiciones de modalidad y cambios de estado.

## Decisión

- El producto tiene un UUID estable y un código normalizado único dentro de cada empresa, incluidos los inactivos.
- El alta crea una variante interna con UUID propio y `combinationKey = ''` en la transacción del producto. La combinación vacía queda reservada para la variante predeterminada. La unicidad de combinación se aplica por empresa y producto.
- CRX-029 incorporará claves canónicas no vacías para variantes explícitas. Al habilitarlas, debe conservar la fila interna para resolver referencias anteriores y excluirla de las nuevas selecciones operativas mientras haya variantes explícitas habilitadas. Al volver al modo simple debe reutilizar esa fila y preservar las variantes explícitas y sus referencias.
- Las nuevas relaciones al producto usan `(tenantId, productId)`. Las que también identifican una variante de ese producto usan `(tenantId, productId, variantId)`. La unidad estándar es global y la empresarial se valida contra la empresa activa. Los cambios de magnitud, factor o pertenencia se bloquean mientras la unidad sea base de un producto.
- El estado del producto es independiente del estado propio de la variante. Para futuras asociaciones operativas se debe comprobar el estado del producto y de la variante seleccionada. Desactivar un producto conserva UUID, código, variante y referencias.
- La ficha Angular se extiende con rutas hijas. General se entrega en CRX-027 y las siguientes pestañas se incorporan con sus historias y permisos.

[Contrato de CRX-027](../sprints/sprint-03/CRX-027.md#contrato-para-las-siguientes-olas).
