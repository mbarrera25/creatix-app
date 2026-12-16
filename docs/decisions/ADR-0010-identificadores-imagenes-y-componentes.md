# ADR-0010 · Identificadores, imágenes y componentes de producto

Fecha 2026-12-15. Sprint 3, Ola 4.

## Contexto

Los identificadores, las imágenes y las composiciones se gestionan desde la ficha. Las variantes conservan su UUID al cambiar de modalidad. Las equivalencias activas de Consumo proporcionan cantidades y factores para la composición comercial.

## Decisión

- Los SKU y códigos de barras se asignan al UUID de variante, incluida la predeterminada. Las reservas se normalizan y conservan por empresa y tipo de identificador. Retirar un código permite recuperarlo en la misma variante y mantiene su reserva histórica. La vista previa de generación y su aplicación comparten las reglas y la aplicación revalida bajo el bloqueo empresarial.
- Los archivos de imágenes de catálogo viven en PostgreSQL y se sirven mediante la API autorizada. La selección de principal se resuelve por ámbito de producto o variante. La variante puede usar una imagen del producto como respaldo. El archivo se valida y se vuelve a codificar antes de persistirlo. Quitar una imagen elimina sus bytes y conserva el registro de la operación.
- Los componentes de kits comerciales apuntan a productos o variantes mediante UUID del mismo tenant. Cada cantidad conserva la unidad, la base, el factor y la referencia a la equivalencia de Consumo aplicada cuando corresponde. Las altas y reactivaciones validan el grafo activo por producto bajo el bloqueo empresarial. Los componentes históricos sobreviven a los cambios de estado. La lista de materiales de fabricación tendrá su propio contrato.
- Las escrituras registran auditoría de CRX-010 en la misma transacción. Las tres pestañas reutilizan el armazón de la ficha y los permisos de Catálogos.

## Referencias

[CRX-030 · SKU y códigos](../sprints/sprint-03/CRX-030.md) · [CRX-033 · Imágenes](../sprints/sprint-03/CRX-033.md) · [CRX-035 · Componentes](../sprints/sprint-03/CRX-035.md).
