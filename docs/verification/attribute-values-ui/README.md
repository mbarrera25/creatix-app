# Verificación visual · Valores de atributos

Prueba de CRX-014 en Chromium con Creatix App, la API local y PostgreSQL 17 de Docker Compose. La prueba crea una empresa temporal con cuentas OWNER y MEMBER, atributos de Selección y valores, y retira esos datos al finalizar.

| Superficie | Resolución | Evidencia |
|---|---|---|
| Escritorio | 1440 × 1000 | [Valores](values-desktop.png) · [Drawer de alta](values-drawer.png) |
| Tablet | 768 × 1024 | [Valores](values-tablet.png) |
| Móvil | 390 × 844 | [Valores](values-mobile.png) |

El flujo comprueba el acceso desde Atributos, la selección inicial incluso en la segunda página, la paginación independiente, los movimientos entre páginas y con filtro, la creación, la edición, la validación de duplicados, los estados y los permisos de MEMBER. También verifica carga, vacío y recuperación ante un error de consulta. En las tres resoluciones se comprueban el menú flotante, su cierre con Escape y retorno de foco, el ancho del documento y el espacio efectivo debajo del paginador para la navegación inferior.

## Reproducir en Windows

Ejecutar desde la raíz con Docker Compose levantado, Chrome y las dependencias del backend instaladas.

```powershell
$verificationTools = Join-Path $env:TEMP 'creatix-crx014-browser'
npm.cmd install --prefix $verificationTools playwright
$env:NODE_PATH = Join-Path $verificationTools 'node_modules'
$env:CREATIX_CHROMIUM_CHANNEL = 'chrome'
$env:CREATIX_UI_EVIDENCE = Join-Path (Get-Location).Path 'docs/verification/attribute-values-ui'
node --env-file=.env front/test/product-attribute-values.browser.cjs
```

`CREATIX_UI_EVIDENCE` es opcional. La prueba admite `CREATIX_APP_URL` y variables `DB_*` para configurar otro entorno de verificación.
