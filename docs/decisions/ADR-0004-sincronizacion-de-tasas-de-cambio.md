# ADR-0004 · Sincronización de tasas de cambio

- Fecha 2026-12-15.
- Decisión implementada en CRX-021.

## Programación en el monolito

El backend principal registra una vez `ScheduleModule.forRoot()`. Catálogos registra los trabajos cron de tasas con `SchedulerRegistry` al inicializar el módulo. NestJS gestiona los trabajos y los detiene al cerrar la aplicación. Se usó `@nestjs/schedule@6.1.3`, compatible con NestJS 11 y con la configuración CommonJS de Jest, y `cron@4.4.0`, la versión del motor que usa ese módulo. [Programación en NestJS](https://docs.nestjs.com/application/task-scheduling).

`EXCHANGE_RATES_DAYS`, `EXCHANGE_RATES_TIMES` y `EXCHANGE_RATES_TIME_ZONE` definen el horario. El valor inicial equivale a lunes a viernes a las 14:30, 16:30, 18:30 y 20:30 en `America/Caracas`. La zona programada es independiente de la fecha comercial de Binance, que se calcula en Caracas. `EXCHANGE_RATES_SCHEDULER_ENABLED=false` pausa los disparos y conserva el acceso a Actualizar ahora.

## Exclusión e idempotencia

El comando manual y el trabajo cron llaman a `ExchangeRateSyncService`. Un `QueryRunner` reserva una conexión PostgreSQL durante cada ejecución. `pg_try_advisory_lock(1743000000)` concede el bloqueo de sesión a una sola réplica. La ejecución manual concurrente recibe HTTP 409. Entre réplicas de un mismo disparo trabaja la primera que adquiere el bloqueo.

Cada disparo reclamado guarda primero una fila `RUNNING` en autocommit. La clave única es fecha, hora y zona configuradas. Se realiza una solicitud HTTPS por cada proveedor requerido con la conexión en autocommit. Una segunda fase abre la transacción, conserva las revisiones necesarias y distribuye las lecturas bajo el bloqueo empresarial de CRX-020. El estado `COMPLETED`, las lecturas, las tasas, los resultados empresariales y la auditoría se confirman juntos. `COMPLETED` indica que esa transacción terminó y el resultado funcional identifica éxito, fallo total o parcial. Una excepción imprevista revierte la transacción y marca el registro como `FAILED` cuando hay conexión.

El bloque `finally` libera el bloqueo antes de devolver la conexión. Si falla la liberación explícita se descarta la sesión. PostgreSQL libera el bloqueo al cerrar la conexión o finalizar el proceso. Al adquirir el bloqueo, la siguiente ejecución marca como `INTERRUPTED` cualquier registro que todavía figure `RUNNING`. Un disparo reclamado conserva su clave incluso si falló o fue interrumpido. Ante una caída del backend, un horario que pasó durante el apagado o que coincidió con una sincronización en curso se omite. El próximo disparo vigente o Actualizar ahora vuelven a consultar con una nueva ejecución.

## Datos y selección

La deduplicación compara el valor con la última revisión del mismo proveedor, par y vigencia, incluidas las vigencias futuras. La consulta y la inserción ocurren bajo el bloqueo distribuido y dentro de la transacción. La restricción por empresa y lectura impide importar dos veces la misma revisión. A → B → A conserva tres lecturas. Una empresa puede incorporar la última revisión compartida en su primera consulta, aunque otra ya la tenga.

Las lecturas automáticas son globales. Cada importación crea una fila empresarial que conserva tanto la referencia de origen como su propio UUID. Las consultas y la configuración se restringen al tenant activo. El modelo conserva series separadas por par, fuente y método de captura. Al resolver un par se aplica la máxima vigencia hasta el instante solicitado y, si empata, la última revisión persistida.

Las operaciones futuras guardarán una copia de la tasa aplicada, los UUID de sus revisiones, el instante y los importes en ambas monedas. El servicio ofrece equivalencia, consulta directa, inversa o cruzada con moneda puente explícita, y devuelve una razón decimal exacta para evitar redondeos intermedios. La política comercial elegirá la fuente y método que correspondan al documento o pago.
