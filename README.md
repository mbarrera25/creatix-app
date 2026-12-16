# Creatix

Creatix es una plataforma SaaS multiempresa para negocios creativos y de personalización.

## Documentación

- [AGENTS.md](AGENTS.md): instrucciones permanentes para agentes.
- [Contexto del proyecto](docs/PROJECT_CONTEXT.md)
- [Arquitectura](docs/ARCHITECTURE.md)
- [Estado del proyecto](docs/PROJECT_STATUS.md)
- [Contexto de sesión](docs/SESSION_CONTEXT.md)

## Inicio rápido

1. Copia `.env.example` como `.env`. Completa `DB_PASSWORD`, `JWT_ACCESS_SECRET` y `SEED_ADMIN_PASSWORD` con valores aleatorios distintos. Si ya tienes un volumen de PostgreSQL, usa la contraseña de ese volumen en `DB_PASSWORD`.
2. Ejecuta `docker compose up --build -d`. Espera a que [la API](http://localhost:3000/api/health) devuelva `status: "ok"`.
3. Para inicializar Cielo Print en una base nueva, ejecuta `docker compose exec back node dist/database/seed.js`.
4. Abre [Creatix App](http://localhost:4200/login) e ingresa con `SEED_ADMIN_EMAIL` y `SEED_ADMIN_PASSWORD`. El inicio carga el dashboard y la empresa activa. La [documentación interactiva de la API](http://localhost:3000/docs) está disponible en Swagger.

## Desarrollo local

Con PostgreSQL disponible y `.env` configurado, ejecuta el backend y el frontend en terminales separadas. Detén esos servicios de Compose primero si están usando los mismos puertos.

```powershell
cd back
npm install
npm run start:dev

cd ../front
npm install
npm start
```

## Servicios

- Frontend Angular 21: puerto 4200
- API NestJS: puerto 3000
- PostgreSQL 17: puerto 5433 del host y 5432 dentro de Docker

No uses `synchronize: true` en producción. Las entidades iniciales están preparadas para migraciones TypeORM.

Para los flujos de navegador de `front/test`, carga la configuración de PostgreSQL con `node --env-file=.env front/test/<archivo>.browser.cjs` desde la raíz. También puedes exportar las variables `DB_*` directamente.
