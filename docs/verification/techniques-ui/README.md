# Verificación visual · Técnicas de personalización

El flujo usa la API de Creatix y PostgreSQL 17 de Docker Compose. Crea una empresa temporal con OWNER y MEMBER y retira sus datos al finalizar.

| Superficie | Resolución | Evidencia |
|---|---|---|
| Escritorio | 1440 × 1000 | [Listado](techniques-desktop.png) · [Menú de fila](techniques-menu.png) · [Drawer](techniques-drawer-desktop.png) · [Confirmación](techniques-confirmation.png) |
| Tablet | 768 × 1024 | [Listado](techniques-tablet.png) |
| Móvil | 390 × 844 | [Listado](techniques-mobile.png) · [Paginador](techniques-mobile-pagination.png) · [Drawer](techniques-drawer-mobile.png) |

El flujo verifica validaciones, alta sin envío duplicado, edición, cancelación y confirmación de cambios de estado, conflictos, búsqueda, filtros, tamaños de página, indicadores globales, recuperación ante error de consulta y permisos de MEMBER. En las tres resoluciones verifica el anclaje del menú sin alterar la tabla, la navegación con flechas, el cierre con Escape y clic fuera, el retorno del foco desde el menú y el drawer, y el límite entre la zona de contenido y la barra inferior.

La comparación con el [prototipo](../../prototypes/techniques-management.html) sigue las mismas jerarquías, iconos de fila, estados, texto contextual y campos. Se aplican la cabecera, la tipografía y los controles corporativos de la aplicación.

## Reproducir en Windows

Con Docker Compose levantado, Chrome y las dependencias del backend instaladas, ejecutar desde la raíz.

```powershell
$verificationTools = Join-Path $env:TEMP 'creatix-crx016-browser'
npm.cmd install --prefix $verificationTools playwright
$env:NODE_PATH = Join-Path $verificationTools 'node_modules'
$env:CREATIX_CHROMIUM_CHANNEL = 'chrome'
$env:CREATIX_UI_EVIDENCE = Join-Path (Get-Location).Path 'docs/verification/techniques-ui'
node --env-file=.env front/test/personalization-techniques.browser.cjs
```

`CREATIX_UI_EVIDENCE` es opcional. `CREATIX_APP_URL` y las variables `DB_*` permiten usar otro entorno de verificación.
