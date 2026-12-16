# Reglas de desarrollo

## Calidad

- Priorizar funcionalidad utilizable y cambios pequeños.
- Reutilizar infraestructura y componentes existentes.
- Mantener el código limpio y tipado.
- Implementar migraciones controladas.
- No usar `synchronize: true`.
- No almacenar secretos en Git.
- Ejecutar build y pruebas relacionadas.
- Documentar cada decisión relevante.
- Mantener compatibilidad con comportamiento existente.

## Backend

- Usar DTO y `class-validator` para entradas.
- Aplicar autorización desde el backend.
- Validar pertenencia y estado de la empresa antes de operaciones protegidas.
- No confiar en `tenantId` enviado por el frontend.
- Separar permisos de plataforma y permisos empresariales.

## Frontend

- Usar componentes standalone y rutas lazy.
- Reutilizar `@creatix/components`.
- Mantener el menú inferior flotante.
- Mantener responsiveness y accesibilidad.
- No agregar lógica de negocio en componentes genéricos.

## Interfaz y prototipo aprobado

- `docs/prototypes/users-management.html` es la referencia visual oficial del módulo de usuarios y patrón CRUD.
- `docs/prototypes/attributes-management.html` es la referencia específica del listado y los paneles de Atributos.
- `docs/prototypes/configuracion-creatix-v2.html` guía el centro de navegación de `/configuracion`. Las tarjetas enlazan a pantallas completas y los drawers se reservan para operaciones internas.
- Los listados deben usar breadcrumb, page header, stat cards, toolbar, table, badges, actions, empty state y pagination.
- Los formularios de CRUD deben abrirse en `cx-drawer` salvo una razón funcional documentada.
- Los drawers deben cerrar con Escape, mover el foco y evitar envíos duplicados.
- Las tablas deben conservar el contexto en mobile mediante scroll horizontal o columnas adaptadas.
- El menú inferior flotante requiere reserva inferior en el layout.

## Pruebas

- Agregar unitarias o integración según el comportamiento cambiado.
- Agregar pruebas negativas de aislamiento para acceso entre tenants.
- Registrar exactamente qué se ejecutó y su resultado.

