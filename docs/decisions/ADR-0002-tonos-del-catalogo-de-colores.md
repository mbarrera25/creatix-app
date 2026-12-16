# ADR-0002 · Tonos del catálogo de colores

- Fecha de aprobación 2026-12-14.
- Estado `Aprobado`.
- Historia [CRX-015 · CREAT-4](../sprints/sprint-02/CRX-015.md).

Cada color pertenece a una empresa y tiene un UUID propio. Sus tonos son datos de apariencia y se editan juntos. El catálogo necesita conservar su orden, buscar por HEX y validar la cantidad y la unicidad dentro de cada paleta.

Se guarda un arreglo JSONB de cadenas `#RRGGBB` en `product_colors.tones`. La posición en el arreglo representa el orden. Un sólido guarda un elemento, un multicolor guarda entre dos y seis tonos distintos y un estampado guarda una lista vacía con un nombre descriptivo en `patternName`. La API y una restricción de PostgreSQL validan la forma de cada registro.

Una tabla de tonos permitiría dar identidad propia a cada tono y añadir metadatos por separado. Para el alcance actual, la colección breve se actualiza en un solo registro, puede auditarse como secuencia y se consulta por HEX dentro del tenant. Si aparecen referencias o propiedades independientes por tono, se podrá migrar esa colección conservando el UUID del color y el orden.

Los atributos de Color comparten el catálogo empresarial. El Sprint 3 definirá la persistencia de las asociaciones y las reglas de compatibilidad cuando haya productos o variantes vinculados. La clave única `(tenantId, id)` permite una referencia compuesta para acotar estas asociaciones a la misma empresa.
