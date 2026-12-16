# Verificación visual · Unidades de medida

La prueba usa la API de Creatix y PostgreSQL 17 de Docker Compose. Crea una empresa temporal con OWNER y MEMBER y retira sus datos al finalizar.

| Superficie | Resolución | Evidencia |
|---|---|---|
| Escritorio | 1440 × 1000 | [Listado](units-desktop.png) · [Equivalencia en el drawer](units-preview.png) · [Menú contextual](units-menu.png) |
| Tablet | 768 × 1024 | [Listado](units-tablet.png) |
| Móvil | 390 × 844 | [Listado](units-mobile.png) · [Drawer](units-drawer-mobile.png) · [Paginador](units-mobile-pagination.png) |

Se verificaron navegación desde Configuración, estándar de solo lectura, alta sin envíos duplicados, edición, vista previa para superficie y cantidad, cambios de estado, filtros, indicadores, paginación y acceso de MEMBER. En las tres resoluciones se comprobó que el menú conserve el tamaño de la tabla, Escape devuelva el foco y el contenido se desplace por encima de la navegación inferior. La prueba de Atributos comprueba el selector de unidad y el símbolo después de guardar.

## Reproducción en Windows

Con Docker Compose levantado, Chrome instalado y las dependencias del backend disponibles, ejecutar desde la raíz.

```powershell
$verificationTools = Join-Path $env:TEMP 'creatix-crx017-browser'
npm.cmd install --prefix $verificationTools playwright
$env:NODE_PATH = Join-Path $verificationTools 'node_modules'
$env:CREATIX_CHROMIUM_CHANNEL = 'chrome'
$env:CREATIX_UI_EVIDENCE = Join-Path (Get-Location).Path 'docs/verification/units-ui'
node --env-file=.env front/test/units-of-measure.browser.cjs
node --env-file=.env front/test/product-attributes.browser.cjs
```

`CREATIX_UI_EVIDENCE` es opcional para el flujo de Unidades. [Guía manual de CRX-017](../../sprints/sprint-02/CRX-017.md#qué-probar-manualmente).
