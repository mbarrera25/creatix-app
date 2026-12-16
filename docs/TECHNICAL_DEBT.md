# Deuda técnica

| ID | Fecha | Descripción | Módulo | Impacto | Prioridad | Solución propuesta | Estado |
|---|---|---|---|---|---|---|---|
| TD-001 | 2026-12-14 | Permisos empresariales personalizados por operación pendientes | Backend, seguridad | Los permisos de catálogos se asignan mediante la matriz fija vigente | Alta | Extender la matriz empresarial en una historia posterior | Abierta |
| TD-004 | 2026-12-14 | El dashboard excede el budget de estilos por 132 bytes | Frontend dashboard | Advertencia de build | Baja | Ajustar budget o extraer estilos | Abierta |
| TD-005 | 2026-12-14 | RefreshToken no declara FKs ni se encontró rotación | Backend auth | Integridad y seguridad incompletas | Media | Diseñar migración y estrategia de rotación | Abierta |
| TD-007 | 2026-12-15 | Los módulos financieros aún no aportan consultas de operaciones u obligaciones a Monedas | Backend, finanzas | La verificación financiera en despliegues actuales es `not_applicable` | Alta | Registrar verificadores al introducir cada módulo y usar el bloqueo empresarial compartido. [ADR-0003](decisions/ADR-0003-configuracion-monetaria-empresarial.md) | Abierta |
| TD-006 | 2026-12-15 | ESLint general reporta 1240 errores y 5 avisos fuera de los archivos modificados por CRX-019 | Backend y pruebas | La revisión global falla aunque los archivos de la entrega pasan | Media | Corregir el formato y las reglas de tipado en los archivos pendientes | Abierta |
| TD-008 | 2026-12-15 | La mediana de Binance P2P depende del endpoint web de anuncios, sin un contrato público estable | Tasas de cambio | Un cambio de acceso o formato puede dejar USDT/VES con la última lectura válida | Media | Revisar disponibilidad y condiciones del proveedor al desplegar y evaluar un origen con contrato documentado si corresponde. [Historia](sprints/sprint-02/CRX-021.md#proveedores-y-consultas) | Abierta |

