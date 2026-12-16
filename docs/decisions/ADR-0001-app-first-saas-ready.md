# ADR-0001: App First, SaaS Ready

- Fecha: 2026-12-14
- Estado: Aprobado

## Contexto

Creatix necesita utilizarse como ERP empresarial antes de desarrollar administración interna del SaaS.

## Problema

Evitar construir primero un admin que retrase el MVP funcional sin impedir la evolución a SaaS.

## Alternativas consideradas

1. Priorizar Creatix Admin.
2. Construir aplicaciones acopladas desde el inicio.
3. Crear primero Creatix App y mantener bases SaaS en el backend compartido.

## Decisión

Se adopta App First, SaaS Ready. Creatix App tendrá prioridad. Creatix Admin, Web, suscripciones y facturación recurrente se posponen.

## Consecuencias

- Las funcionalidades operativas pueden validar el producto con Cielo Print.
- El backend debe mantener aislamiento, entidades empresariales y autorización extensible.
- El frontend Admin podrá incorporarse sin reconstruir el dominio empresarial.

## Riesgos

- Contruir un MVP sin suficientes bases SaaS.
- Deuda por no diseñar desde el inicio usuarios, roles y membresías.

## Dependencias

CRX-001 a CRX-011 del Sprint 1.

