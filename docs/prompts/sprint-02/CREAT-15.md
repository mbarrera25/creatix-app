# CREAT-15 | CRX-026 — Inicialización de catálogos empresariales

## 1. Contexto

- Proyecto: Creatix App.
- Sprint 2 — Catálogos maestros.
- Bloque 5.
- Historia: CREAT-15.
- Requerimiento: CRX-026.
- Prioridad: Alta.
- Jira: https://devboxteam.atlassian.net/browse/CREAT-15

Antes de implementar, revisar:

- AGENTS.md.
- Documentación funcional y técnica.
- Arquitectura multi-tenant.
- Implementaciones de los catálogos maestros anteriores.
- Mecanismos existentes de inicialización empresarial.
- Infraestructura de auditoría CRX-010.
- Componentes y prototipos visuales aprobados.

Reutilizar la infraestructura existente y evitar duplicar entidades, servicios, validaciones o componentes.

## 2. Objetivo funcional

Implementar un asistente opcional de inicialización de catálogos empresariales mediante plantillas predefinidas según la actividad comercial de cada empresa.

Las empresas podrán:

- Consultar las plantillas disponibles.
- Visualizar su contenido antes de aplicarlas.
- Seleccionar los catálogos que desean importar.
- Aplicar múltiples plantillas.
- Aplicar plantillas posteriormente a la creación de la empresa.
- Reaplicar plantillas sin generar duplicados.
- Consultar el historial de aplicaciones.

La aplicación de plantillas nunca deberá sobrescribir registros personalizados de la empresa.

## 3. Plantillas iniciales

Implementar las siguientes plantillas globales:

### Personalización textil

Categorías:

- Franelas.
- Gorras.
- Uniformes.
- Bolsos textiles.
- Sudaderas.

Atributos:

- Talla.
- Color.
- Tipo de tela.

Valores de talla referenciales:

- XS, S, M, L, XL, XXL.

Materiales:

- Algodón.
- Poliéster.
- Mezcla algodón-poliéster.

Técnicas:

- DTF.
- Vinil textil.
- Bordado.
- Serigrafía.
- Sublimación.

Ubicaciones:

- Pecho izquierdo.
- Pecho derecho.
- Frente completo.
- Espalda completa.
- Manga izquierda.
- Manga derecha.

Unidades:

- Unidad.
- Metro.
- Centímetro.

### Sublimación

Categorías:

- Tazas.
- Termos.
- Vasos.
- Cojines.
- Llaveros.

Atributos:

- Capacidad.
- Color.
- Tamaño.

Materiales:

- Cerámica.
- Poliéster.
- Acero inoxidable.
- Aluminio.

Técnicas:

- Sublimación.

Ubicaciones:

- Frontal.
- Posterior.
- Envolvente.

Unidades:

- Unidad.
- Mililitro.
- Centímetro.

### Papelería

Categorías:

- Stickers.
- Agendas.
- Invitaciones.
- Tarjetas.
- Etiquetas.

Atributos:

- Tamaño.
- Acabado.
- Tipo de papel.

Materiales:

- Papel.
- Cartulina.
- Papel adhesivo.
- Vinil adhesivo.

Técnicas:

- Impresión.
- Corte.
- Laminado.
- Troquelado.

Unidades:

- Unidad.
- Hoja.
- Centímetro.

Ubicaciones:

- Frontal.
- Reverso.

### Producción artesanal

Categorías:

- Pulseras.
- Lazos.
- Accesorios.
- Collares.
- Llaveros.
- Manualidades.

Atributos:

- Tamaño.
- Color.
- Material.

Materiales:

- Cinta.
- Hilo.
- Resina.
- Cuero.
- Madera.
- Acrílico.

Técnicas:

- Ensamblado.
- Tejido.
- Grabado.
- Corte.

Unidades:

- Unidad.
- Metro.
- Centímetro.
- Gramo.

### Configuración general

Unidades:

- Unidad.
- Metro.
- Centímetro.
- Kilogramo.
- Gramo.
- Litro.
- Mililitro.

Modalidades de entrega:

- Retiro personal.
- Delivery.
- Encomienda.
- Entrega en evento.
- Punto de encuentro.

Canales de venta:

- WhatsApp.
- Instagram.
- TikTok.
- Tienda física.
- Evento.
- Catálogo web.
- Referido.

Motivos de cancelación:

- Desistimiento.
- Falta de material.
- Impago.

Motivos de devolución:

- Defecto.
- Talla incorrecta.
- Diseño incorrecto.

Colores básicos:

- Blanco.
- Negro.
- Gris.
- Rojo.
- Azul.
- Verde.
- Amarillo.
- Rosado.
- Naranja.
- Morado.
- Marrón.
- Vinotinto.

Los valores anteriores constituyen una propuesta inicial.

Adaptarlos a los modelos, tipos, dependencias y campos obligatorios de los catálogos realmente implementados.

No insertar registros incompletos ni utilizar valores arbitrarios para satisfacer restricciones de persistencia.

## 4. Arquitectura

Evaluar la arquitectura existente antes de introducir nuevas entidades.

Modelo conceptual:

### CatalogTemplate

Representa una plantilla global.

Campos:

- id.
- code.
- name.
- description.
- version.
- active.
- Campos de auditoría existentes.

### CatalogTemplateItem

Representa cada elemento de una plantilla.

Campos:

- id.
- templateId.
- stableItemKey.
- catalogType.
- itemData.
- processingOrder.
- Campos de auditoría correspondientes.

Cada elemento deberá disponer de una identidad estable, independiente del nombre visible.

Los elementos compartidos entre distintas plantillas deberán utilizar identidades canónicas compatibles.

### TenantTemplateApplication

Representa una ejecución de aprovisionamiento.

Campos:

- id.
- tenantId.
- templateId.
- templateVersion.
- selectedCatalogs.
- status.
- totalItems.
- createdItems.
- skippedItems.
- conflictingItems.
- requestedBy.
- startedAt.
- completedAt.
- resultDetail.

### TenantTemplateItemMapping

Representa la asociación entre un elemento de plantilla y su registro empresarial.

Campos:

- id.
- tenantId.
- stableItemKey.
- catalogType.
- targetRecordId.
- applicationId.
- createdAt.

Utilizar nombres y estructuras compatibles con el proyecto.

Evitar duplicar la infraestructura de auditoría.

Evaluar restricciones referenciales según los diferentes tipos de catálogo.

## 5. Inicialización de plantillas globales

Las plantillas deberán aprovisionarse mediante migraciones o seeds versionados, según el mecanismo existente.

Garantizar:

- Inicialización idempotente.
- Identificadores estables.
- Versionamiento de contenido.
- Integridad de dependencias.
- Ausencia de duplicados.
- Reproducibilidad entre ambientes.

No desarrollar una interfaz de administración global de plantillas.

La creación y edición visual de plantillas pertenecerá posteriormente a Creatix Admin.

## 6. Reglas de negocio

### Aplicación opcional

No aplicar plantillas automáticamente al crear una empresa.

La empresa debe decidir explícitamente qué plantillas desea utilizar.

No exigir la aplicación de una plantilla para comenzar a trabajar con Creatix.

### Selección múltiple

Una empresa puede utilizar varias plantillas.

No restringirla a una única actividad comercial.

Las plantillas se podrán aplicar sucesivamente desde la misma pantalla.

### Aplicación parcial

Permitir seleccionar los catálogos que se desean importar.

Por ejemplo:

- Categorías.
- Materiales.
- Técnicas.
- Atributos.
- Ubicaciones.

Si existen dependencias obligatorias entre elementos, identificarlas en la vista previa.

No agregar dependencias no seleccionadas de forma silenciosa.

Informar al usuario y solicitar su inclusión cuando sea necesario.

### Protección de registros personalizados

No sobrescribir:

- Nombres.
- Códigos.
- Descripciones.
- Estados.
- Configuraciones.
- Valores de atributos.
- Relaciones.
- Parámetros personalizados.

No reactivar registros inactivos automáticamente.

No eliminar registros existentes.

## 7. Idempotencia

La reaplicación de una plantilla no debe generar duplicados.

No depender exclusivamente del nombre visible para identificar registros previamente aprovisionados.

Utilizar identificadores estables y asociaciones persistentes entre los elementos globales y los registros empresariales.

Ejemplo:

1. La plantilla crea el material Algodón.
2. La empresa modifica su nombre a Algodón premium.
3. La empresa reaplica la plantilla.
4. El sistema reconoce el registro previamente aprovisionado y conserva Algodón premium.

Cuando dos plantillas compartan un mismo elemento, como Unidad o Poliéster, el sistema deberá reutilizar el registro existente.

Si existe un registro creado manualmente que coincide inequívocamente con un elemento de plantilla, conservarlo y registrar la asociación correspondiente.

Si existe un conflicto ambiguo entre códigos, nombres o asociaciones, informar el conflicto y no sobrescribir ni vincular arbitrariamente los registros.

Proteger el aprovisionamiento frente a solicitudes concurrentes.

Implementar restricciones de base de datos y mecanismos transaccionales adecuados.

## 8. Vista previa

Antes de aplicar una plantilla, ejecutar una consulta de previsualización desde el backend.

Mostrar:

- Plantilla seleccionada.
- Versión.
- Catálogos seleccionados.
- Cantidad total de elementos.
- Nuevos registros.
- Registros existentes.
- Registros previamente aprovisionados.
- Conflictos.
- Dependencias pendientes.

La vista previa no debe modificar registros.

Actualizar el resumen cuando cambie la selección de catálogos.

Al aplicar la plantilla, volver a validar las condiciones en el backend para evitar inconsistencias causadas por cambios posteriores a la previsualización.

No confiar en los conteos calculados por el frontend.

## 9. Aprovisionamiento transaccional

Centralizar la lógica mediante un servicio de aprovisionamiento.

Flujo:

1. Obtener el tenant autenticado.
2. Validar permisos.
3. Consultar la plantilla y versión.
4. Validar los catálogos seleccionados.
5. Resolver dependencias.
6. Identificar registros existentes.
7. Identificar asociaciones previas.
8. Validar conflictos.
9. Crear los registros faltantes.
10. Registrar las asociaciones correspondientes.
11. Registrar el resultado de aplicación.
12. Generar auditoría.
13. Devolver el resumen.

Procesar los elementos conforme a sus dependencias reales.

Reutilizar las validaciones de los catálogos existentes.

Ejecutar la creación de registros y asociaciones dentro de una transacción consistente.

Si ocurre un error inesperado, revertir el aprovisionamiento incompleto.

Conservar un registro del intento fallido sin reportar como creados los registros revertidos.

Los conflictos identificados deberán tratarse mediante una política explícita y consistente con la vista previa.

No permitir que una aplicación simultánea genere registros duplicados.

## 10. Protección de la configuración monetaria

Respetar los lineamientos multimoneda definidos para Creatix.

La aplicación de plantillas empresariales no debe:

- Cambiar la moneda base.
- Cambiar la moneda predeterminada.
- Habilitar monedas automáticamente.
- Generar tasas de cambio ficticias.
- Modificar tasas existentes.
- Activar sincronización automática.
- Modificar proveedores monetarios.
- Alterar configuraciones financieras existentes.

Las monedas globales deberán continuar administrándose mediante CREAT-9.

Las tasas de cambio deberán continuar gestionándose mediante CREAT-10.

Los métodos de pago solo podrán incorporarse como elementos opcionales cuando exista una definición funcional aprobada y no requieran decidir parámetros financieros en nombre de la empresa.

No crear cuentas bancarias ficticias.

No crear productos, variantes, precios, existencias, movimientos de inventario ni operaciones financieras.

## 11. Backend

Implementar las capas correspondientes siguiendo la arquitectura existente:

- Entidades.
- Migraciones.
- Repositorios.
- DTOs.
- Servicios.
- Controladores.
- Validaciones.
- Pruebas.

Operaciones funcionales:

- Consultar plantillas disponibles.
- Consultar detalle y contenido.
- Consultar estado de aplicación para el tenant.
- Previsualizar una aplicación.
- Aplicar una plantilla.
- Consultar historial paginado.
- Consultar detalle de una aplicación.

Endpoints referenciales:

- GET /catalog-templates
- GET /catalog-templates/:id
- POST /catalog-templates/:id/preview
- POST /catalog-templates/:id/apply
- GET /catalog-template-applications
- GET /catalog-template-applications/:id

Adaptar rutas, nombres y contratos a las convenciones reales de Creatix App.

No implementar endpoints empresariales para crear, editar o eliminar plantillas globales.

## 12. Estados de las plantillas

Calcular el estado de cada plantilla para la empresa autenticada.

Estados funcionales:

- No aplicada.
- Aplicada parcialmente.
- Completa.
- Actualización disponible, cuando corresponda por versionamiento.

No confundir la cantidad de ejecuciones históricas con el estado efectivo de aprovisionamiento.

Una plantilla puede haberse aplicado varias veces.

Una plantilla aplicada parcialmente deberá poder completarse posteriormente.

Una actualización de plantilla podrá incorporar nuevos elementos, pero no sobrescribir ni eliminar registros ya personalizados.

## 13. Historial

Registrar cada aplicación confirmada.

Mostrar:

- Plantilla.
- Versión.
- Usuario responsable.
- Fecha y hora.
- Catálogos seleccionados.
- Registros creados.
- Registros omitidos.
- Conflictos.
- Resultado.
- Detalle de la ejecución.

Estados funcionales:

- Aplicada.
- Sin cambios.
- Aplicada con conflictos omitidos, cuando la política lo permita.
- Fallida.

No registrar una simple previsualización como una aplicación exitosa.

No permitir editar ni eliminar el historial desde la interfaz.

## 14. Seguridad y multi-tenant

Las definiciones de plantillas son globales y de solo lectura para las empresas.

Los siguientes elementos deben pertenecer exclusivamente al tenant autenticado:

- Registros aprovisionados.
- Asociaciones con elementos de plantilla.
- Historial de aplicaciones.
- Resultados.
- Configuración empresarial.

Obtener el tenant desde el contexto autenticado.

No confiar en tenantId enviado por el cliente.

Reutilizar los permisos existentes de consulta y gestión de catálogos.

Si los catálogos tienen permisos de gestión diferenciados, validar todos los permisos correspondientes a los elementos seleccionados.

Impedir cualquier acceso cruzado entre empresas.

## 15. Auditoría

Integrar CRX-010.

Registrar:

- Aplicación de plantilla.
- Usuario responsable.
- Empresa.
- Plantilla y versión.
- Catálogos seleccionados.
- Registros creados.
- Registros omitidos.
- Conflictos.
- Resultado final.

Garantizar la trazabilidad de los registros aprovisionados sin duplicar innecesariamente eventos de auditoría.

Reutilizar el mecanismo de correlación de operaciones existente, cuando esté disponible.

## 16. Frontend

Agregar la opción Plantillas empresariales en:

Configuración → Catálogos → Plantillas empresariales.

Mantener el sistema visual aprobado de Creatix App.

Reutilizar:

- Shell y navegación.
- _catalog-page.scss.
- cx-drawer.
- cx-action-menu.
- Tarjetas.
- Badges.
- Tabla.
- Paginador.
- Confirmaciones.
- Toasts.
- Componentes de selección.

No crear un sistema de diseño independiente.

### Encabezado

Título:

Plantillas empresariales.

Subtítulo:

Inicializa tus catálogos según la actividad comercial de tu empresa.

### Indicadores

- Plantillas disponibles.
- Plantillas aplicadas.
- Aplicaciones realizadas.

Mantener dimensiones uniformes, tamaños de fuente proporcionales y espaciados consistentes.

### Tarjetas de plantillas

Presentar una tarjeta por plantilla.

Cada tarjeta deberá incluir:

- Icono representativo.
- Nombre.
- Descripción.
- Estado para la empresa.
- Cantidad de catálogos.
- Cantidad de elementos.
- Botón Ver contenido.

Utilizar un grid responsive.

No incorporar botones de creación o edición de plantillas globales.

## 17. Drawer de detalle y aplicación

Mantener exactamente la estructura aprobada en los catálogos anteriores:

- Apertura lateral derecha.
- Ancho de referencia de 460 px.
- Overlay.
- Encabezado fijo.
- Botón de cierre.
- Cuerpo con scroll independiente.
- Footer fijo.
- Diseño responsive.

### Contenido

Mostrar:

- Nombre de la plantilla.
- Descripción.
- Versión.
- Catálogos disponibles.
- Casillas de selección por catálogo.
- Cantidad de elementos.
- Detalle expandible de los valores incluidos.

Permitir seleccionar o deseleccionar todos los catálogos.

### Resumen de aplicación

Mostrar:

- Nuevos registros.
- Registros existentes.
- Conflictos, cuando existan.
- Dependencias pendientes, cuando existan.

Actualizar el resumen mediante el servicio de previsualización.

Mostrar un mensaje informativo:

Los registros personalizados de tu empresa no serán sobrescritos.

Informar que las monedas y configuraciones financieras no serán modificadas.

### Footer

Botones:

- Cancelar.
- Aplicar plantilla.

Deshabilitar Aplicar plantilla cuando:

- No existan catálogos seleccionados.
- Se esté ejecutando una previsualización.
- Existan dependencias obligatorias pendientes.
- El usuario no tenga permisos.
- Exista una operación de aplicación en progreso.

Solicitar confirmación antes del aprovisionamiento.

Impedir envíos duplicados.

Mostrar el resultado mediante una notificación y actualizar las tarjetas e historial.

## 18. Historial de aplicaciones

Incorporar una sección debajo de las tarjetas.

Columnas:

- Plantilla.
- Fecha.
- Usuario.
- Registros creados.
- Registros omitidos.
- Resultado.
- Acciones.

Filtros:

- Búsqueda por plantilla o usuario.
- Resultado.
- Rango de fechas, siguiendo los componentes existentes.

Utilizar paginación real desde el backend.

Reutilizar el selector de cantidad de registros:

- 5.
- 10.
- 20.
- 50.

No descargar todo el historial para paginarlo localmente en producción.

### Menú contextual

- Ver detalle.

No incluir edición ni eliminación.

### Drawer de detalle de aplicación

Reutilizar el mismo patrón lateral aprobado.

Mostrar:

- Plantilla.
- Versión.
- Usuario.
- Fecha de aplicación.
- Estado.
- Catálogos seleccionados.
- Registros creados.
- Registros conservados.
- Registros omitidos.
- Conflictos.
- Motivos de error, cuando corresponda.

Presentar la información en modo de solo lectura.

Botón Cerrar en el footer.

## 19. Estados de interfaz

Contemplar:

- Carga inicial.
- Plantillas no disponibles.
- Empresa sin aplicaciones previas.
- Plantilla parcialmente aplicada.
- Previsualización en progreso.
- Conflictos.
- Dependencias pendientes.
- Aplicación en progreso.
- Aplicación exitosa.
- Aplicación sin cambios.
- Aplicación fallida.
- Error de comunicación.
- Permisos de solo lectura.
- Historial sin resultados.
- Diseño responsive.
- Accesibilidad y navegación mediante teclado.

## 20. Pruebas

Agregar pruebas de:

- Inicialización idempotente de plantillas globales.
- Consulta de plantillas.
- Previsualización sin modificaciones.
- Aplicación completa.
- Aplicación parcial.
- Aplicación de múltiples plantillas.
- Reaplicación sin duplicados.
- Elementos compartidos entre plantillas.
- Conservación de registros personalizados.
- Conservación de registros inactivos.
- Coincidencias con registros creados manualmente.
- Conflictos ambiguos.
- Protección de referencias.
- Resolución de dependencias.
- Rollback ante errores.
- Aplicaciones concurrentes.
- Aislamiento multi-tenant.
- Permisos.
- Auditoría.
- Historial paginado.
- Versionamiento.
- Protección de configuración monetaria.
- Validaciones del frontend.

## 21. Criterios de aceptación

- Existen las cinco plantillas empresariales iniciales.
- La aplicación de plantillas es opcional.
- Una empresa puede utilizar múltiples plantillas.
- Es posible seleccionar catálogos específicos.
- Existe una vista previa antes de la aplicación.
- Los registros personalizados no se sobrescriben.
- Los registros inactivos no se reactivan automáticamente.
- La reaplicación no genera duplicados.
- Los elementos compartidos no se duplican.
- Las dependencias se validan correctamente.
- El aprovisionamiento es transaccional.
- Se mantiene el aislamiento multi-tenant.
- Existe historial paginado de aplicaciones.
- Las operaciones quedan auditadas.
- La configuración monetaria permanece intacta.
- La interfaz mantiene el diseño aprobado de Creatix App.
- No se desarrolla Creatix Admin.

## 22. Fuera del alcance

- Administración visual de plantillas globales.
- Creación de plantillas personalizadas por empresas.
- Exportación e importación de plantillas externas.
- Desinstalación de plantillas.
- Eliminación masiva de registros.
- Creación automática de productos.
- Generación de variantes.
- Configuración automática de precios.
- Inventario inicial.
- Operaciones financieras.
- Creatix Admin.

## 23. Documentación

Prototipo:

docs/prototypes/catalog-templates-management.html

Prompt:

docs/prompts/sprint-02/CREAT-15.md

Actualizar AGENTS.md y la documentación correspondiente.

Documentar el proceso de creación de nuevas plantillas, versionamiento, aprovisionamiento, idempotencia y resolución de conflictos.

## 24. Entregables

Al finalizar, informar:

- Archivos creados y modificados.
- Entidades y migraciones.
- Plantillas iniciales.
- Contenido de cada plantilla.
- Endpoints implementados.
- Componentes reutilizados.
- Estrategia de idempotencia.
- Estrategia de concurrencia.
- Manejo de dependencias.
- Política de conflictos.
- Estrategia de versionamiento.
- Pruebas ejecutadas y resultados.
- Decisiones técnicas.
- Desviaciones y bloqueos.

No modificar funcionalidades ajenas a CREAT-15.

No modificar estados de Jira ni realizar commits o pushes sin autorización.