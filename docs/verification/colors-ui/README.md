# Verificación visual · Colores

La prueba usa Chromium, la API de Creatix y PostgreSQL 17 de Docker Compose. Prepara una empresa temporal con OWNER y MEMBER, y elimina los datos de prueba al finalizar.

| Superficie | Resolución | Evidencia |
|---|---|---|
| Escritorio | 1440 × 1000 | [Colores](colors-desktop.png) · [Drawer de multicolor](colors-drawer.png) |
| Tablet | 768 × 1024 | [Colores](colors-tablet.png) |
| Móvil | 390 × 844 | [Colores](colors-mobile.png) |

El flujo verifica alta y edición de las apariencias, sincronización del selector con el HEX, orden de la vista previa, límites de tonos, confirmación de estado, búsqueda, filtros y paginación. También comprueba recuperación ante fallo de consulta, acceso desde un atributo Color, consulta de MEMBER y posición del menú sobre la tabla. En las tres resoluciones verifica el retorno de foco con Escape y el espacio entre el paginador y la navegación inferior al final de la página.

## Reproducir en Windows

Con Docker Compose levantado, Chrome y las dependencias del backend instaladas, ejecutar desde la raíz.

```powershell
$verificationTools = Join-Path $env:TEMP 'creatix-crx015-browser'
npm.cmd install --prefix $verificationTools playwright
$env:NODE_PATH = Join-Path $verificationTools 'node_modules'
$env:CREATIX_CHROMIUM_CHANNEL = 'chrome'
$env:CREATIX_UI_EVIDENCE = Join-Path (Get-Location).Path 'docs/verification/colors-ui'
node --env-file=.env front/test/product-colors.browser.cjs
```

`CREATIX_UI_EVIDENCE` es opcional. `CREATIX_APP_URL` y las variables `DB_*` permiten usar otro entorno de verificación.
