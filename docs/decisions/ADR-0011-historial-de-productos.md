# ADR-0011 · Historial de productos

Fecha 2026-12-16. Sprint 3, Ola 5.

## Contexto

CRX-010 registra los cambios de producto y sus secciones desde las Olas 1 a 4. Algunos eventos identifican el producto en la entidad auditada y otros lo conservan en los metadatos de la asociación o de la variante.

## Decisión

- La ficha consulta CRX-010 con el UUID de producto y el tenant activo. Se requieren `CATALOGS_VIEW` y el rol de auditoría OWNER o ADMIN. Cada fila de historial presenta evento, responsable y fecha.
- `audit_logs.productId` vincula los nuevos eventos al producto dentro de la transacción de la mutación. La migración recupera los UUID históricos a partir de la entidad o los metadatos y exige coincidencia de empresa con el producto vigente. Los registros cuya relación queda indeterminada conservan su trazabilidad en CRX-010.
- Un índice parcial por empresa, producto, fecha e ID organiza la consulta paginada. El responsable se resuelve con su nombre actual si conserva vínculo empresarial. Se muestra **Sistema** para eventos automáticos y **Responsable no disponible** cuando falta el vínculo o el nombre.
- La ficha expone Componentes para kits y para productos con asociaciones históricas. La capacidad de edición sigue las reglas de Catálogos y de cada sección.

[CRX-036 · Ficha integral](../sprints/sprint-03/CRX-036.md)
