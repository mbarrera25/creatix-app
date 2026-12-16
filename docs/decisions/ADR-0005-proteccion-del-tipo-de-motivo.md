# ADR-0005 · Protección del tipo de motivo

- Fecha 2026-12-15.
- Estado Implementado en CRX-025.

## Decisión

La clasificación se puede cambiar hasta que exista uso histórico. PostgreSQL protege la identidad empresarial y la clasificación con una clave única `(tenantId, id, type)` del catálogo y una FK desde `cancellation_return_reason_uses`, donde la clave primaria es `(tenantId, reasonId, type)`. Una fila de uso registra que la combinación forma parte del historial y la respuesta del catálogo deriva `isTypeLocked` de su existencia. La base aplica la restricción aunque una edición coincida con el registro de una referencia.

## Integración transaccional

1. En la misma transacción, bloquear la empresa como las escrituras de Catálogos, leer el motivo y validar empresa, estado activo y tipo correspondiente a la operación.
2. Validar una observación no vacía si el motivo la exige. Conservar el requisito aplicado y el texto en la operación.
3. Insertar la clave del motivo en `cancellation_return_reason_uses` con `ON CONFLICT DO NOTHING`. Una cancelación o devolución debe referenciar esa clave compuesta y fijar su tipo según su proceso. Persistir la operación en la misma transacción que el registro de uso.

El registro de uso representa el historial y se conserva. Así se puede consultar el tipo protegido en el catálogo antes de editarlo. La operación futura conserva su clasificación ante un cambio de nombre, de observaciones requeridas o de estado.
