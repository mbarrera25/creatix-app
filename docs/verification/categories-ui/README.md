# Verificación visual · Categorías

Validación de CRX-012 en Creatix App con Chromium (Google Chrome), API NestJS y PostgreSQL 17 de Docker Compose. La prueba creó una empresa temporal con cuentas OWNER y MEMBER, y retiró sus datos tras ejecutarse.

| Superficie | Vista | Evidencia |
|---|---|---|
| Escritorio | 1440 × 1000 | [Captura](categories-desktop.png) |
| Tablet | 768 × 1024 | [Captura](categories-tablet.png) |
| Móvil | 390 × 844 | [Captura](categories-mobile.png) |

Se comparó la pantalla desplegada con el [prototipo aprobado](../../prototypes/categories-management.html). La pantalla conserva los indicadores, el toolbar, la tabla con jerarquía y badges, las acciones de fila y el drawer lateral. El header y la navegación inferior usan el layout compartido. El breadcrumb incorpora «Productos» y la tabla mantiene un grupo completo por página al paginar.

La prueba abre la pantalla desde Configuración, crea principales y subcategorías, expande y contrae grupos, busca por código y filtra por estado. Comprueba el rechazo de desactivación con una subcategoría activa, la consulta de MEMBER sin acciones de administración y el retorno del foco al botón tras cerrar el drawer. Comprueba en los tres tamaños la superposición del menú, el cierre por Escape y clic fuera, su navegación por teclado, las siete opciones de la barra y el espacio al final de la página.

## Reproducción en Windows

Con Docker Compose local levantado y las dependencias del backend instaladas, ejecutar desde la raíz del proyecto.

```powershell
$verificationTools = Join-Path $env:TEMP 'creatix-crx012-browser'
npm.cmd install --prefix $verificationTools playwright
$env:NODE_PATH = Join-Path $verificationTools 'node_modules'
$env:CREATIX_CHROMIUM_CHANNEL = 'chrome'
$env:CREATIX_UI_EVIDENCE = Join-Path (Get-Location).Path 'docs/verification/categories-ui'
node --env-file=.env front/test/product-categories.browser.cjs
```

`CREATIX_UI_EVIDENCE` es opcional y activa la captura de imágenes. La prueba usa la configuración de base de datos local de Docker Compose y admite valores `DB_*` mediante variables de entorno.
