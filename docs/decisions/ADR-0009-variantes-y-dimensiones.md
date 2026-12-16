# ADR-0009 · Variantes y dimensiones de personalización

Fecha 2026-12-15. Sprint 3, Ola 3.

- Las variantes explícitas guardan una elección por atributo mediante UUID del valor permitido. La combinación canónica se obtiene ordenando esos UUID. El backend y la clave única de PostgreSQL impiden repetirla dentro del producto, incluidos los registros inactivos.
- La vista previa calcula un producto cartesiano de hasta 200 combinaciones. Los lotes aceptan hasta 200 selecciones y las combinaciones admiten hasta 24 atributos. La creación manual sigue disponible cuando el espacio cartesiano supera el límite. El lote vuelve a validar valores y unicidad bajo el bloqueo empresarial y se confirma en una sola transacción.
- El modo se deriva del estado de las variantes explícitas. Crear o reactivar la primera deshabilita la predeterminada; desactivar la última vuelve a habilitar ese mismo UUID. Se conservan las combinaciones inactivas y sus elecciones. Reactivar exige que los valores sigan disponibles. El estado del producto permanece independiente. [ADR-0007](ADR-0007-identidad-de-productos-y-variantes.md).
- Las dimensiones viven en la asociación de Personalización existente. Los cuatro límites son `numeric(30,12)` opcionales, positivos si se informan y ordenados por eje. Al incluir límites se exige unidad de longitud. La unidad inactiva conserva su referencia histórica y debe sustituirse si se modifican límites que la utilizan.
- Ambos módulos conservan el ámbito de producto y tenant, los permisos de Catálogos y CRX-010 en transacción. Dimensiones reutiliza la tabla y el formulario lateral compartidos de configuración.
