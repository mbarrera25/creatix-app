# ADR-0003 · Configuración monetaria empresarial

- Fecha 2026-12-15.
- Decisión implementada en CRX-020.

## Decisión

`currencies` almacena los datos ISO compartidos. `tenant_currencies` conserva una asociación por empresa y moneda, incluso después de deshabilitarla. `tenants` almacena las dos preferencias opcionales. PostgreSQL exige que ambas estén ausentes o presentes y que las referencias presentes pertenezcan a esa empresa y estén habilitadas. La columna generada `currencySettingsEnabled` mantiene el valor requerido por las claves foráneas compuestas.

El backend serializa cambios monetarios sobre la fila de la empresa con `FOR NO KEY UPDATE`. Las mutaciones y la auditoría de CRX-010 se confirman juntas. La API usa `PATCH` y acepta cambios parciales después de la inicialización para que modificar una preferencia conserve la otra.

## Integración financiera

El token interno `CURRENCY_FINANCIAL_CHECKS` recibe verificadores de los módulos que gestionen operaciones financieras. Cada verificador consulta a la empresa en el `EntityManager` de la transacción, informa si existen operaciones que dependen de la base y devuelve motivos de bloqueo por moneda cuando existan obligaciones que impidan deshabilitarla. Si un verificador falla, se rechaza la mutación que requiere esa consulta. El listado distingue `not_applicable` cuando el despliegue carece de módulos financieros.

Al incorporar un módulo financiero, registrar su verificador y hacer que las escrituras que creen o modifiquen dependencias monetarias adquieran el mismo bloqueo sobre la fila empresarial y revaliden la configuración en la transacción. Para referenciar una moneda desde una operación, usar una FK a `tenant_currencies (tenantId, currencyId)` y verificar el estado habilitado en las nuevas asociaciones. Las operaciones históricas conservan sus referencias e importes cuando cambian las preferencias.

Las monedas retiradas globalmente conservan asociaciones existentes. Se impiden nuevas habilitaciones y asignaciones a preferencias, y se permite conservar una preferencia ya asignada mientras se actualiza la otra.
