# CREAT-10 | CRX-021 — Gestión manual y automática de tasas de cambio

## 1. Contexto

- Proyecto: Creatix App.
- Sprint 2 — Catálogos maestros.
- Historia: CREAT-10.
- Requerimiento: CRX-021.
- Dependencia: CREAT-9 / CRX-020.
- Auditoría: CRX-010.

Implementar un sistema multitenant de gestión de tasas de cambio manuales y automáticas, tomando como referencia funcional la implementación utilizada en OrbisLab para BCV y Binance P2P.

Inspeccionar primero AGENTS.md, la arquitectura del proyecto, la configuración de monedas, el programador de tareas, la persistencia, los mecanismos de seguridad, la auditoría y el sistema de logs.

Reutilizar los componentes existentes y evitar duplicar infraestructura.

## 2. Objetivos

- Registrar tasas de cambio manualmente.
- Consultar automáticamente tasas desde BCV y Binance P2P.
- Configurar el comportamiento de sincronización por empresa.
- Conservar el historial de tasas.
- Consultar tasas aplicables según fecha y hora.
- Permitir tasas entre diferentes pares monetarios.
- Preparar la infraestructura para futuras operaciones comerciales y financieras multimoneda.

No imponer VES, USD ni EUR como moneda base de todas las empresas.

## 3. Catálogo de monedas

Reutilizar CREAT-9.

Incorporar USDT como criptoactivo, diferenciándolo de las monedas fiduciarias.

Revisar las validaciones de códigos del catálogo para permitir identificadores de criptoactivos sin presentarlos como códigos ISO 4217 oficiales.

Configuración inicial de proveedores:

- USD: BCV, referencia dolar.
- EUR: BCV, referencia euro.
- USDT: Binance P2P, referencia USDT.
- VES: moneda destino de las consultas automáticas iniciales.
- Otras monedas: registro manual, salvo que se configure un proveedor compatible posteriormente.

No duplicar los datos maestros de monedas.

## 4. Configuración empresarial

Cada empresa debe poder configurar:

- Modo manual o automático.
- Monedas habilitadas para sincronización.
- Proveedor por par monetario compatible.
- Estado de sincronización.
- Fecha y hora de última consulta.
- Resultado de la última sincronización.

El modo manual debe impedir la incorporación automática de tasas por tareas programadas.

El modo automático debe permitir la sincronización únicamente de los pares habilitados.

El registro manual estará disponible en ambos modos.

La acción Actualizar ahora podrá ejecutarse explícitamente desde cualquiera de los dos modos, siempre que exista una configuración válida y el usuario tenga permisos.

La configuración de sincronización no debe modificar la moneda base ni la moneda predeterminada de la empresa.

## 5. Programación

Ejecutar la sincronización de lunes a viernes a las:

- 14:30.
- 16:30.
- 18:30.
- 20:30.

Zona horaria: America/Caracas.

Expresar el horario mediante configuración externa y reutilizar el programador de tareas existente.

Permitir modificar el horario sin cambiar el código fuente.

Evitar ejecuciones simultáneas o duplicadas en despliegues con múltiples instancias del backend.

## 6. Arquitectura de sincronización

Implementar adaptadores independientes para cada proveedor.

Separar:

- Obtención de datos externos.
- Parseo y validación.
- Normalización decimal.
- Persistencia de lecturas.
- Distribución de tasas a empresas configuradas.
- Resolución de tasas vigentes.
- Auditoría y logs.

No realizar una petición externa independiente por cada tenant.

Una ejecución debe consultar una sola vez cada proveedor para obtener los datos comunes requeridos.

Las lecturas externas podrán conservarse en una estructura compartida de solo lectura, mientras que la incorporación de tasas y las configuraciones empresariales deberán respetar el aislamiento multi-tenant.

Una empresa no debe acceder a las tasas manuales, configuraciones ni operaciones privadas de otra.

## 7. Proveedor BCV

Utilizar una URL configurable, inicialmente:

https://www.bcv.org.ve/

Realizar una sola petición HTTPS por ejecución para todas las monedas requeridas.

Extraer:

- Tasa USD mediante la referencia dolar.
- Tasa EUR mediante la referencia euro.
- Fecha de vigencia publicada.

Normalizar el formato numérico venezolano.

Ejemplo:

1.234,5678 → 1234.5678

Validar:

- Existencia del bloque de moneda.
- Valor estrictamente positivo.
- Formato decimal.
- Fecha de vigencia válida.
- Consistencia de los datos obtenidos.

No asumir que la fecha de captura es igual a la fecha de vigencia.

Si una tasa publicada hoy tiene vigencia mañana, almacenar el registro sin aplicarlo antes de su fecha efectiva.

Si falla el parseo de una moneda, conservar su última tasa válida y continuar procesando las demás.

No sustituir una fecha de vigencia faltante por la fecha actual de manera silenciosa.

## 8. Proveedor Binance P2P

Encapsular la integración en un adaptador independiente.

URL inicial configurable:

https://p2p.binance.com/bapi/c2c/v2/friendly/c2c/adv/search

Método: POST.

Payload inicial de referencia:

```json
{
  "asset": "USDT",
  "fiat": "VES",
  "tradeType": "SELL",
  "page": 1,
  "rows": 20
}
```

Antes de implementar, verificar la disponibilidad, comportamiento y condiciones de acceso del proveedor.

No asumir que el endpoint es una API pública estable o que su contrato está garantizado.

Procesar data[].adv.price.

Descartar valores:

- Nulos.
- Inválidos.
- No numéricos.
- Menores o iguales a cero.

Ordenar los precios válidos y calcular la mediana.

Si la cantidad de precios es par, promediar los dos valores centrales.

Registrar:

- Valor obtenido.
- Cantidad de precios válidos.
- Tamaño de muestra solicitado.
- Fecha y hora de captura.
- Parámetros relevantes de consulta.
- Proveedor.
- Referencia de origen.

Utilizar como fecha de vigencia el día de consulta en America/Caracas.

Identificar la tasa como referencia de mercado P2P, no como tasa oficial.

Si no existen precios válidos, conservar la última tasa disponible e informar el fallo.

## 9. Registro manual

Permitir registrar tasas entre dos monedas habilitadas para la empresa.

Campos:

- Moneda origen.
- Moneda destino.
- Tasa.
- Fecha de vigencia.
- Hora de vigencia.
- Fuente.
- Referencia.
- Observaciones.

Fuentes:

- Manual.
- BCV.
- Binance P2P.
- Otra.

Diferenciar el proveedor o fuente declarada del método de captura:

- MANUAL.
- AUTOMATIC.

Una tasa BCV registrada manualmente deberá identificarse como fuente BCV y método de captura manual.

Registrar el usuario autenticado en las operaciones manuales.

Para operaciones programadas, identificar el proceso de sistema responsable sin inventar un usuario humano.

## 10. Persistencia

Reutilizar las entidades existentes cuando sea posible.

Campos conceptuales de una tasa:

- id.
- tenantId, cuando corresponda al ámbito empresarial.
- sourceCurrencyId.
- targetCurrencyId.
- rate.
- effectiveAt.
- capturedAt.
- provider.
- captureMethod.
- sourceReference.
- notes.
- createdBy.
- createdAt.

Utilizar representación decimal exacta.

Conservar hasta ocho decimales de la tasa, conforme al modelo utilizado en OrbisLab, verificando que dicha precisión sea suficiente para los pares soportados.

Si algún par requiere mayor precisión, documentar y resolver la limitación antes de aceptar valores que puedan convertirse en cero o perder exactitud.

No utilizar float ni double para cálculos monetarios.

El redondeo de importes debe aplicarse según la precisión de la moneda destino y las reglas monetarias del sistema.

## 11. Historial y deduplicación

Conservar el historial de tasas.

No sobrescribir registros previamente utilizados.

Si se obtiene nuevamente la misma tasa del mismo proveedor, par y fecha de vigencia, evitar duplicarla.

Si el proveedor corrige el valor publicado para una misma fecha de vigencia, registrar una nueva lectura.

Si el valor cambia y posteriormente regresa a un valor anterior, conservar esa nueva lectura como una revisión válida.

Proteger la persistencia frente a ejecuciones concurrentes mediante restricciones, bloqueos o mecanismos transaccionales adecuados.

No establecer una restricción de unicidad que impida registrar correcciones correspondientes a una misma fecha de vigencia.

No implementar eliminación física de tasas.

## 12. Resolución de tasas vigentes

Centralizar la resolución en un servicio reutilizable.

Parámetros:

- Empresa.
- Moneda origen.
- Moneda destino.
- Fecha y hora de operación.
- Proveedor o fuente, cuando corresponda.

Seleccionar la tasa con mayor fecha de vigencia menor o igual a la fecha consultada.

Cuando existan varias lecturas del mismo proveedor para una misma vigencia, seleccionar la última revisión registrada conforme a una política determinista.

No aplicar tasas futuras anticipadamente.

No utilizar indistintamente tasas oficiales, manuales o de mercado P2P sin una política explícita de selección.

Si no existe una tasa válida, devolver un estado explícito de tasa no disponible.

Para conversiones entre la misma moneda, utilizar una equivalencia de 1 sin crear registros innecesarios.

Las conversiones inversas o cruzadas deberán conservar la referencia a las tasas utilizadas y aplicar una precisión suficiente.

No persistir automáticamente tasas derivadas como si fueran tasas publicadas por proveedores.

## 13. Consideraciones multimoneda para futuras implementaciones

Preparar el servicio para que los módulos posteriores puedan manejar independientemente:

- Moneda base empresarial.
- Moneda predeterminada.
- Moneda de negociación.
- Moneda de pago.
- Tasa aplicada en la operación.
- Tasa aplicada en el pago.
- Pagos parciales.
- Pagos mixtos.
- Diferencias cambiarias.

Ejemplo funcional:

Una empresa cotiza una franela en EUR y recibe el pago en VES utilizando la tasa EUR/VES correspondiente al día del pago.

El sistema debe permitir que futuras transacciones conserven el importe negociado, importe recibido, monedas involucradas y tasas aplicadas.

No modificar retroactivamente operaciones históricas cuando se actualicen las tasas.

No implementar todavía los módulos transaccionales.

## 14. Seguridad

Reutilizar los permisos existentes de catálogos y configuración.

Validar los permisos tanto en frontend como en backend.

Obtener el tenant desde el contexto autenticado.

Separar claramente:

- Configuración técnica global de proveedores.
- Lecturas externas compartidas.
- Configuración monetaria empresarial.
- Tasas manuales empresariales.
- Historial aplicable a cada empresa.

No desarrollar Creatix Admin.

No permitir que los usuarios empresariales modifiquen URLs arbitrarias de proveedores.

Mantener secretos y parámetros sensibles fuera del frontend.

## 15. Manejo de fallos

- Timeout máximo de 15 segundos por solicitud.
- Validación TLS activa.
- Manejo independiente de fallos por proveedor.
- Conservación de última tasa válida.
- Protección contra respuestas inválidas.
- Logs estructurados.
- Control de concurrencia.
- Reintentos limitados, si la infraestructura existente lo permite.

Registrar por ejecución:

- Identificador.
- Hora de inicio y finalización.
- Proveedor.
- Monedas actualizadas.
- Monedas sin cambios.
- Monedas con errores.
- Motivos de error.
- Cantidad de lecturas procesadas.

Mostrar resultados parciales sin representar una ejecución parcialmente fallida como completamente exitosa.

## 16. Backend

Implementar las operaciones necesarias para:

- Listar tasas con paginación.
- Registrar tasa manual.
- Consultar detalle.
- Consultar historial.
- Resolver tasa vigente.
- Consultar configuración empresarial.
- Actualizar configuración empresarial.
- Ejecutar sincronización manual.
- Consultar estado de sincronización.
- Consultar indicadores.

Adaptar endpoints y contratos a las convenciones reales del proyecto.

La búsqueda, filtrado, ordenamiento y paginación deben ejecutarse desde el backend.

## 17. Frontend

Ubicación:

Configuración → Catálogos → Tasas de cambio.

Mantener el diseño aprobado de CREAT-8 y CREAT-9.

Reutilizar:

- cx-drawer.
- cx-action-menu.
- _catalog-page.scss.
- Tabla.
- Badges.
- Paginador.
- Selectores.
- Confirmaciones.
- Toasts.

### Encabezado

Título: Tasas de cambio.

Acciones:

- Configuración.
- Actualizar ahora.
- Nueva tasa.

### Indicadores

- Modo de sincronización.
- Última actualización.
- Pares con tasa vigente.
- Errores de sincronización.

### Tasas vigentes

Mostrar los principales pares configurados:

- USD → VES.
- EUR → VES.
- USDT → VES.

Cada indicador deberá mostrar el valor, proveedor, fecha de vigencia y última captura.

No mostrar como vigente una tasa futura.

### Listado histórico

Columnas:

- Par monetario.
- Tasa.
- Proveedor.
- Captura.
- Fecha y hora de vigencia.
- Fecha y hora de registro.
- Estado.
- Acciones.

Estados:

- Vigente.
- Histórica.
- Programada.

Filtros:

- Moneda origen.
- Moneda destino.
- Proveedor.
- Método de captura.
- Estado.
- Rango de fechas.

Implementar paginación real.

### Menú contextual

- Ver detalle.
- Consultar historial del par.
- Registrar nueva tasa para este par.

No incluir eliminación física.

## 18. Drawers

Mantener el patrón visual aprobado:

- Apertura lateral derecha.
- Overlay.
- Encabezado fijo.
- Cuerpo con scroll independiente.
- Footer fijo.
- Ancho consistente con los catálogos anteriores.
- Botones Cancelar y Guardar.
- Diseño responsive.

### Drawer Nueva tasa

Campos:

- Moneda origen.
- Moneda destino.
- Tasa.
- Fecha y hora de vigencia.
- Fuente.
- Referencia.
- Observaciones.

Mostrar vista previa de equivalencia y última tasa vigente para el par seleccionado.

### Drawer Configuración de sincronización

Campos:

- Modo manual o automático.
- Monedas y pares habilitados para sincronización.
- Proveedor correspondiente.
- Estado de sincronización por moneda.

Mostrar horario configurado y zona horaria como información de solo lectura, salvo que exista una configuración empresarial de horarios previamente aprobada.

Mostrar última ejecución y resultado.

### Drawer Detalle de tasa

Mostrar todos los datos en modo de solo lectura, incluyendo procedencia, fecha de captura, vigencia y referencia.

## 19. Auditoría

Reutilizar CRX-010.

Auditar:

- Creación manual de tasas.
- Cambios de configuración empresarial.
- Habilitación y deshabilitación de sincronización.
- Ejecuciones administrativas.
- Incorporación automática de nuevas tasas.
- Correcciones publicadas por proveedores.

Diferenciar acciones de usuarios y procesos automáticos.

## 20. Pruebas

Implementar pruebas con respuestas simuladas de proveedores.

Cubrir:

- Parseo del BCV.
- Formato decimal venezolano.
- Extracción de fecha de vigencia.
- Mediana de Binance con muestras pares e impares.
- Precios inválidos.
- Fallos parciales.
- Timeouts.
- Deduplicación.
- Correcciones del mismo día.
- Cambio de valor que regresa a una lectura anterior.
- Tasas futuras.
- Consulta por vigencia.
- Registro manual.
- Modo automático.
- Modo manual.
- Actualizar ahora.
- Aislamiento multi-tenant.
- Concurrencia.
- Precisión decimal.
- Permisos.
- Auditoría.
- Paginación.
- Conservación de tasas históricas.

Las pruebas automatizadas no deben depender de la disponibilidad real de los proveedores externos.

## 21. Criterios de aceptación

- Se pueden registrar tasas manualmente.
- Se pueden consultar tasas automáticamente desde proveedores compatibles.
- Cada empresa controla su configuración de sincronización.
- Una ejecución consulta cada proveedor sin multiplicar peticiones por tenant.
- Se conserva el historial.
- Se registran correcciones del proveedor.
- No se generan duplicados innecesarios.
- Las tasas futuras no se utilizan anticipadamente.
- Se conserva la precisión decimal.
- Los fallos parciales no eliminan tasas válidas.
- Se respetan los permisos y el aislamiento multi-tenant.
- La interfaz mantiene la estructura de los catálogos aprobados.
- No se modifica retroactivamente la información financiera.
- No se desarrolla Creatix Admin.

## 22. Documentación

Actualizar:

- AGENTS.md.
- Documentación técnica.
- Documentación funcional.
- Configuración de proveedores.
- Configuración de tareas programadas.

Prototipo:

docs/prototypes/exchange-rates-management.html

Prompt:

docs/prompts/sprint-02/CREAT-10.md

## 23. Entregables

Informar al finalizar:

- Archivos creados y modificados.
- Migraciones.
- Endpoints.
- Adaptadores implementados.
- Componentes reutilizados.
- Configuración del horario.
- Configuración de proveedores.
- Procedimiento de actualización manual.
- Estrategia de concurrencia.
- Estrategia multi-tenant.
- Comandos para ejecutar pruebas.
- Resultados de pruebas.
- Limitaciones de proveedores.
- Bloqueos y desviaciones.

No realizar commits, pushes ni modificar estados de Jira sin autorización.

## 24. Aclaración sobre OrbisLab y la coordinación

OrbisLab utiliza `@nestjs/schedule` en el backend principal de NestJS. Creatix debe mantener ese patrón con una versión compatible con NestJS 11 y registrar `ScheduleModule.forRoot()` una sola vez. El horario y la zona horaria se configuran externamente y la aplicación usa el ciclo de vida de NestJS para las tareas.

Las ejecuciones programadas y explícitas deben compartir el mismo servicio. Los bloqueos de sesión PostgreSQL usan una conexión dedicada y se liberan al terminar, también ante errores. Las consultas HTTPS se realizan fuera de la transacción. Cada disparo programado tiene un registro persistente e idempotente. La documentación debe explicar la recuperación tras interrupciones y qué sucede con los horarios omitidos.

Los adaptadores de BCV y Binance se mantienen independientes y consultan una vez por proveedor en cada ejecución. La deduplicación se compara con la última revisión del mismo proveedor, par y vigencia, incluidas tasas futuras. Se conservan las correcciones y los resultados parciales. La configuración y las tasas empresariales siguen el aislamiento multi-tenant. El backend conserva el monolito modular y PostgreSQL como infraestructura compartida.
