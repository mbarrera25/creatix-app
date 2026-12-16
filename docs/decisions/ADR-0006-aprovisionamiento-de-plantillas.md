# ADR-0006 · Aprovisionamiento de plantillas empresariales

- Fecha 2026-12-15.
- Historia [CRX-026](../sprints/sprint-02/CRX-026.md).

## Identidad y versiones

El módulo Catálogos registra una instantánea global por UUID de plantilla y versión. Cada revisión conserva el UUID y código de la plantilla y añade sus propios elementos. Cada concepto aprovisionable conserva una clave canónica por catálogo, incluso si su código inicial o nombre visible cambia en una revisión posterior. Las plantillas pueden incluir la misma clave para compartir un registro empresarial.

La asociación por empresa, catálogo y clave canónica prevalece durante la reaplicación. La unicidad por empresa, catálogo y UUID de destino impide adjudicar el mismo registro a dos conceptos. La aplicación valida la visibilidad de cada destino según su catálogo. El destino es polimórfico y su UUID se valida con el repositorio correspondiente. La aplicación de origen tiene una FK compuesta por empresa y UUID. Una asociación cuyo destino dejó de estar disponible genera un conflicto y se conserva para diagnóstico.

## Plan y aplicación

La API de vista previa usa una instantánea de lectura para clasificar los elementos. Una coincidencia manual requiere exactamente un candidato con nombre y código equivalentes y tipo o relación compatible cuando corresponda. Colisiones parciales, dos candidatos distintos, una unidad incompatible o un destino reclamado por otra clave se omiten y se detallan. Un registro inactivo puede vincularse y conserva su estado. Las dependencias para altas exigen un destino activo y compatible o la selección explícita de su catálogo para crearlo en esa ejecución.

La aplicación toma el mismo bloqueo de fila empresarial que los CRUD de catálogos y recalcula el plan. Podrá aplicar los elementos válidos cuando haya colisiones y bloqueará todo el aprovisionamiento si falta una dependencia obligatoria. El servicio invoca los DTO y servicios de creación existentes con el mismo gestor de transacción. Una unidad estándar se vincula a su UUID global. Hoja es una unidad empresarial de cantidad con factor decimal 1. Capacidad usa la unidad estándar Mililitro. Los nuevos valores de Talla se incorporan al final del orden vigente.

El resultado se guarda con las asociaciones y los eventos CRX-010. Un punto de guardado permite revertir las altas, asociaciones y eventos de catálogo ante un error y conservar el intento fallido con cero altas. Si la auditoría del resultado sigue indisponible después de la reversión, el intento fallido queda en el historial empresarial y el backend registra el error de auditoría. Los eventos de alta incluyen `templateApplicationId` para correlacionarlos con el resultado global de la ejecución.

## Publicación de contenido

1. Crea una migración con una instantánea nueva e inmutable. Conserva las versiones anteriores y sus UUID para el historial.
2. Para una revisión, conserva el UUID, código y claves canónicas vigentes. Para un concepto compartido reutiliza la misma clave, tipo y dependencia. Para un concepto nuevo asigna una clave propia y revisa cada campo obligatorio con el DTO correspondiente.
3. Registra la plantilla, sus elementos y dependencias ordenadas. Cada requisito debe preceder a sus dependientes y existir en la misma revisión. Usa inserciones idempotentes con claves explícitas.
4. Prueba la migración, confirma la vista previa y reaplica en una empresa con personalizaciones. La revisión superior activa es la publicada. Para retirar una plantilla se publica una revisión superior inactiva. Las revisiones antiguas siguen consultables mediante las aplicaciones históricas.

La cobertura efectiva se calcula sobre asociaciones vigentes y también refleja elementos compartidos. Aparece **Actualización disponible** cuando la empresa conserva cobertura de una revisión anterior y la revisión vigente introduce elementos todavía pendientes. El historial mantiene la versión, el nombre y el usuario tal como se registraron al aplicar.
