# Verificación de Configuración

La vista `/configuracion` usa una definición tipada para el menú, los acordeones, las tarjetas y la búsqueda. Lee los permisos de la empresa activa mediante `TenantUsersService`. Los catálogos requieren `CATALOGS_VIEW`. Usuarios y Auditoría aparecen para OWNER y ADMIN según las restricciones de sus servicios. Perfil pertenece a la sesión personal. Si falla la consulta de permisos, aparece la opción de reintentar y solo se puede acceder a Perfil desde el directorio.

## Rutas existentes

| Grupo | Opción | Ruta |
|---|---|---|
| Administración empresarial | Mi empresa | `/mi-empresa` |
| Administración empresarial | Sucursales | `/sucursales` |
| Seguridad y acceso | Usuarios | `/usuarios` |
| Seguridad y acceso | Roles y permisos | `/roles-permisos` |
| Seguridad y acceso | Auditoría | `/auditoria` |
| Catálogos de productos | Productos | `/productos` |
| Catálogos de productos | Categorías y subcategorías | `/configuracion/catalogos/productos/categorias` |
| Catálogos de productos | Atributos y valores | `/configuracion/catalogos/productos/atributos` |
| Catálogos de productos | Colores | `/configuracion/catalogos/productos/colores` |
| Catálogos de productos | Valores de atributos | `/configuracion/catalogos/productos/atributos/valores` |
| Catálogos de productos | Unidades de medida | `/configuracion/catalogos/produccion/unidades-de-medida` |
| Personalización | Técnicas de personalización | `/configuracion/catalogos/produccion/tecnicas-de-personalizacion` |
| Personalización | Ubicaciones de personalización | `/configuracion/catalogos/ubicaciones-de-personalizacion` |
| Configuración financiera | Monedas | `/configuracion/catalogos/monedas` |
| Configuración financiera | Tasas de cambio | `/configuracion/catalogos/tasas-de-cambio` |
| Configuración comercial | Modalidades de entrega | `/configuracion/catalogos/modalidades-de-entrega` |
| Configuración comercial | Canales de venta | `/configuracion/catalogos/canales-de-venta` |
| Configuración comercial | Motivos de cancelación y devolución | `/configuracion/catalogos/motivos-de-cancelacion-y-devolucion` |
| Plantillas empresariales | Inicialización de catálogos empresariales | `/configuracion/catalogos/plantillas-empresariales` |
| Mi cuenta | Perfil | `/perfil` |

## Prueba manual

Inicia sesión con OWNER o ADMIN de Cielo Print u otra empresa activa y abre [Configuración local](http://localhost:4200/configuracion). Para comprobar la visibilidad, repite con cuentas MEMBER y VIEWER de una empresa activa.

| Paso | Resultado esperado |
|---|---|
| En escritorio selecciona **Catálogos**, luego **Categorías y subcategorías**. | El grupo queda resaltado y la tarjeta abre la pantalla completa de Categorías por Angular Router. El drawer aparece al iniciar una operación desde esa pantalla. |
| Vuelve al directorio y escribe `bCv tasAs` en **Buscar configuraciones**. Abre **Tasas de cambio** y pulsa Atrás en el navegador. | Aparece Tasas de cambio bajo Configuración financiera. Al volver se recupera la búsqueda. Si borras el texto, reaparece el grupo que tenías seleccionado. |
| Busca `empresa` y luego `sin-coincidencias`. | Aparecen resultados agrupados para la primera búsqueda y un estado vacío para la segunda. |
| Con Tab y Enter elige un grupo y abre una tarjeta. Usa el breadcrumb **Configuración** del destino. | Se ve el foco en los controles y los enlaces funcionan con teclado. El breadcrumb vuelve al directorio. |
| Desde **Tasas de cambio**, pulsa **Finanzas** en el breadcrumb. | Abre `/configuracion?grupo=finanzas` con el grupo Finanzas seleccionado. |
| Repite a 390 px con **Volver a Finanzas**. | El acordeón Finanzas queda abierto al volver al directorio. |
| A 768, 390 y 320 px, abre **Configuración comercial**, ciérralo y abre **Mi cuenta**. Desplázate hasta el final. | Los acordeones muestran icono, descripción y conteo. El enlace Perfil queda completamente visible por encima de la barra y la página no tiene desplazamiento horizontal. |
| Entra como MEMBER y busca `Auditoría`. Repite como VIEWER y busca `Categorías`. | Ninguna búsqueda devuelve un acceso sin permiso. MEMBER sí puede consultar los catálogos. VIEWER conserva Empresa, Roles y permisos y Perfil. |

## Diferencias con la referencia visual

Se conservan Mi cuenta y el acceso directo a Valores de atributos. Materiales y Métodos de pago quedan pendientes de sus pantallas. Se retiró la tarjeta inactiva de Diseños y se dejó un solo acceso a Sucursales. Las ilustraciones SVG usan la misma composición con el icono de cada grupo. Los acordeones conservan la descripción y el conteo incluso en móvil estrecho. [Prototipo aprobado](../../prototypes/configuracion-creatix-v2.html).

## Reproducción automatizada

La prueba abre Creatix con Chrome y usa el backend local y cuentas temporales que elimina al terminar. Los flujos existentes de catálogos reutilizan la búsqueda del directorio para entrar a sus pantallas. Ejecuta lo siguiente desde la raíz del proyecto con Docker Compose en marcha.

```powershell
$verificationTools = Join-Path $env:TEMP 'creatix-settings-browser'
npm.cmd install --prefix $verificationTools playwright
$env:NODE_PATH = Join-Path $verificationTools 'node_modules'
$env:CREATIX_CHROMIUM_CHANNEL = 'chrome'
node --env-file=.env front/test/settings.browser.cjs
```

`CREATIX_UI_EVIDENCE` admite un directorio de salida para las capturas. `npm --prefix front test` no tiene un target de pruebas configurado en `front/angular.json`. La ejecución automatizada de esta entrega usa los flujos Playwright del proyecto.

## Resultados del 15 de diciembre de 2026

- El flujo del directorio pasó en Chrome con OWNER, ADMIN, MEMBER y VIEWER. Verificó las 19 rutas, agrupación, búsqueda por tildes y palabras clave, estado vacío, reintento de permisos, teclado e historial Atrás y Adelante. Comprobó el espacio inferior y el ancho en 1440 × 1000, 768 × 1024, 390 × 844 y 320 × 740. [Prueba automatizada](../../../front/test/settings.browser.cjs).
- Pasaron 13 flujos de regresión en Chrome para Categorías, Atributos, Valores de atributos, Colores, Técnicas, Unidades, Ubicaciones, Monedas, Tasas de cambio, Modalidades, Canales, Motivos y Plantillas.
- Pasaron `npm --prefix front run build` y `docker compose build front`. Continúa la advertencia TD-004 de 132 bytes en los estilos del dashboard.
- Docker reconstruyó y recreó `front`, y reinició `back` con su imagen vigente. El contenedor de PostgreSQL conservó su identidad y las 17 migraciones previamente registradas. El frontend devolvió HTTP 200 y `/api/health` devolvió `ok`.
