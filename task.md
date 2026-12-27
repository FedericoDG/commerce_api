# Commerce API — Task Breakdown

> **Documento:** `task.md`  
> **Relacionado con:** `spec.md` / Commerce API SDD v1.0 y `plan.md`  
> **Estado inicial:** Not started  
> **Objetivo:** convertir el plan técnico en tareas pequeñas, verificables y ejecutables en orden.

## Instrucciones de ejecución

- Ejecutar las tareas en orden; respetar dependencias.
- No implementar tareas posteriores para “adelantarse”.
- Cada tarea debe terminar con cambios compilables y pruebas relevantes.
- No marcar una tarea como terminada solo porque el código existe: ejecutar y registrar los comandos de verificación.
- No inventar requisitos. Si aparece una contradicción con la SDD, detenerse y documentarla.
- Mantener este archivo actualizado marcando `[x]` únicamente al completar y verificar.
- No incluir secretos reales en archivos, commits, logs ni ejemplos.
- Usar TypeScript strict y mantener el alcance de la SDD v1.0.

## Fase 0 — Preparación

- [x] **T-001 — Revisar documentos fuente**
  - Leer completa la SDD v1.0 y `plan.md`.
  - Confirmar alcance, entidades, reglas, endpoints, permisos y AC-001 a AC-026.
  - Registrar dudas sin resolver; no cambiar la SDD silenciosamente.
  - **Verificación:** lista de decisiones confirmadas y dudas documentadas.

- [x] **T-002 — Inicializar repositorio**
  - Crear proyecto Node.js y Git.
  - Configurar `.gitignore`, scripts iniciales y estructura base.
  - **Verificación:** `npm install` y primer commit sin artefactos ni secretos.

- [x] **T-003 — Configurar TypeScript y calidad**
  - Configurar TypeScript con `strict: true`.
  - Configurar ESLint y Prettier.
  - Agregar scripts `typecheck`, `lint` y `format:check`.
  - **Verificación:** los scripts pasan en el proyecto vacío.

## Fase 1 — Infraestructura y base

- [x] **T-004 — Instalar dependencias**
  - Instalar Express, Prisma, Zod, Helmet, CORS y librerías necesarias.
  - Instalar herramientas de desarrollo, tests y Supertest.
  - Elegir y documentar Vitest o Jest.
  - **Verificación:** instalación reproducible y scripts de package.json válidos.

- [x] **T-005 — Configurar variables de entorno**
  - Crear `env.example` (decisión del usuario: sin punto inicial).
  - Implementar `src/config/env.ts` con Zod.
  - Validar `DATABASE_URL`, secretos JWT, expiraciones, moneda, CORS y rate limits.
  - **Verificación:** la app falla con mensaje claro ante variables inválidas y arranca con configuración válida.

- [x] **T-006 — Docker Compose y PostgreSQL**
  - Crear Dockerfile y `docker-compose.yml`.
  - Configurar servicio PostgreSQL, volumen y health check.
  - Configurar servicio API y dependencia saludable de DB.
  - **Verificación:** `docker compose up --build` levanta PostgreSQL y la API.

- [x] **T-007 — Prisma y primera migración**
  - Configurar Prisma y `schema.prisma`.
  - Definir enums y modelos iniciales según `plan.md`.
  - Configurar UUIDs, relaciones, índices y restricciones.
  - **Verificación:** migración aplicada sobre una base vacía y Prisma Client generado.

- [x] **T-008 — Aplicación Express mínima**
  - Crear `app.ts` y `server.ts`.
  - Agregar parser JSON, Helmet, CORS, límite de body, not-found y error handler.
  - Crear health check.
  - **Verificación:** endpoint de salud responde y errores mantienen el envelope acordado.

- [x] **T-009 — Infraestructura de tests**
  - Configurar entorno de tests y PostgreSQL aislado.
  - Crear helpers para limpiar DB, crear usuarios y obtener tokens de test.
  - **Verificación:** test de integración de humo conecta y limpia la base correctamente.

## Fase 2 — Componentes compartidos

- [x] **T-010 — Errores tipados**
  - Crear errores de validación, autenticación, autorización, not found, conflict y regla de negocio.
  - Mapearlos al contrato JSON de la SDD.
  - **Verificación:** tests unitarios de status, code y formato de error.

- [x] **T-011 — Validación Zod reutilizable**
  - Crear middleware para validar body, params y query.
  - Rechazar campos desconocidos en cuerpos de escritura.
  - **Verificación:** requests inválidos reciben 400 con detalles seguros.

- [x] **T-012 — Paginación y filtros**
  - Crear parser compartido para `page` y `limit`.
  - Aplicar máximo 100 y whitelist de ordenamiento.
  - **Verificación:** tests de límites, defaults y parámetros no permitidos.

- [x] **T-013 — Seguridad HTTP común**
  - Configurar CORS restrictivo, Helmet, límite de body y rate limiting para auth.
  - Asegurar que stack traces no se expongan en producción.
  - **Verificación:** tests de configuración y errores de producción.

## Fase 3 — Autenticación y usuarios

- [x] **T-014 — Modelo y utilidades de contraseña**
  - Implementar hash y verificación con Argon2id.
  - **Verificación:** tests de hash, verificación y que el texto original nunca se persiste.

- [x] **T-015 — Registro administrativo y login**
  - Implementar `POST /auth/register` solo ADMIN y `POST /auth/login` público.
  - Normalizar email; impedir asignación de rol por payload de registro.
  - Devolver tokens según el contrato definido.
  - **Verificación:** AC-001 a AC-005.

- [x] **T-016 — Access token y middleware de autenticación**
  - Firmar/verificar JWT y validar expiración.
  - Implementar `authenticate`.
  - **Verificación:** tokens inválidos/expirados reciben 401; usuario inactivo no accede.

- [x] **T-017 — Refresh token rotation**
  - Generar refresh tokens aleatorios.
  - Persistir hashes, expiración, familyId y relación de reemplazo.
  - Implementar `POST /auth/refresh`.
  - Detectar reutilización y revocar la familia completa.
  - **Verificación:** AC-006 y pruebas de rotación/reuso.

- [ ] **T-018 — Logout y usuario actual**
  - Implementar `POST /auth/logout` y `GET /auth/me`.
  - Revocar refresh token correspondiente.
  - **Verificación:** logout invalida renovación y `/me` requiere autenticación.

- [ ] **T-019 — Autorización por roles**
  - Implementar `authorize` con roles ADMIN/STAFF.
  - No confiar en roles del cliente.
  - **Verificación:** pruebas positivas y negativas de la matriz de permisos.

- [ ] **T-020 — Administración de usuarios**
  - Implementar `POST /users`, `GET /users`, `GET /users/:id`, `PATCH /users/:id` y `PATCH /users/:id/status`.
  - Impedir eliminar físicamente usuarios.
  - Impedir desactivar al último ADMIN activo, incluso ante concurrencia.
  - **Verificación:** AC-024 y reglas RB-001.

## Fase 4 — Categorías y productos

- [ ] **T-021 — Categorías**
  - Implementar schemas, service, repository, controller y routes.
  - Crear, listar, consultar, actualizar y desactivar categorías.
  - Normalizar nombre y garantizar unicidad case-insensitive.
  - No permitir asignar productos a categorías inactivas.
  - **Verificación:** permisos, duplicados y desactivación lógica.

- [ ] **T-022 — Productos**
  - Implementar schemas, service, repository, controller y routes.
  - Crear, listar, consultar, actualizar y desactivar productos.
  - Normalizar SKU a mayúsculas y garantizar unicidad.
  - Implementar filtros, búsqueda, paginación y ordenamiento permitido.
  - Crear productos con stock cero; no aceptar stock en payload.
  - **Verificación:** AC-007, AC-008, AC-009 y AC-010.

## Fase 5 — Inventario

- [ ] **T-023 — Consulta de inventario**
  - Implementar `GET /inventory` y `GET /inventory/:productId`.
  - Respetar permisos ADMIN/STAFF.
  - **Verificación:** respuestas correctas para producto existente/inexistente.

- [ ] **T-024 — Movimientos manuales**
  - Implementar `POST /inventory/movements` para ENTRY y EXIT únicamente.
  - Exigir reason para ENTRY/EXIT.
  - Actualizar stock y crear movimiento dentro de la misma transacción.
  - Proteger EXIT contra stock insuficiente y concurrencia.
  - **Verificación:** AC-011, AC-012 y AC-013.

- [ ] **T-025 — Consulta de auditoría**
  - Implementar listado y detalle de movimientos.
  - Agregar filtros `productId`, `type`, `userId` (solo ADMIN), `from`, `to`, `page`, `limit`.
  - No implementar update/delete de movimientos.
  - **Verificación:** filtros, permisos y evidencia de inmutabilidad.

## Fase 6 — Clientes

- [ ] **T-026 — CRUD permitido de clientes**
  - Implementar alta, listado, detalle y actualización.
  - No imponer unicidad de email.
  - No implementar eliminación física.
  - **Verificación:** validaciones, permisos ADMIN/STAFF y emails duplicados permitidos.

## Fase 7 — Pedidos

- [ ] **T-027 — Crear pedido**
  - Implementar `POST /orders`.
  - Validar customer, entre 1 y 50 ítems, productos no repetidos y cantidades positivas.
  - Obtener precios desde catálogo; ignorar/rechazar precio y subtotal enviados.
  - Guardar snapshots de SKU, nombre, precio y moneda.
  - Crear pedido `PENDING` sin modificar stock.
  - **Verificación:** AC-014, AC-015 y AC-016.

- [ ] **T-028 — Listar y consultar pedidos**
  - Implementar `GET /orders` y `GET /orders/:id`.
  - Agregar filtros status, customerId, from, to, page, limit y sortOrder.
  - **Verificación:** filtros, paginación y permisos ADMIN/STAFF.

- [ ] **T-029 — Confirmar pedido**
  - Implementar `POST /orders/:id/confirm` solo ADMIN.
  - Descontar todos los ítems, generar ORDER_OUT y cambiar estado en una transacción.
  - Proteger contra stock insuficiente, productos inactivos, doble confirmación y concurrencia.
  - **Verificación:** AC-017, AC-018, AC-019, AC-022 y AC-023.

- [ ] **T-030 — Completar pedido**
  - Implementar `POST /orders/:id/complete` solo ADMIN.
  - Permitir únicamente transición CONFIRMED → COMPLETED.
  - No modificar stock.
  - **Verificación:** transición válida y rechazos de estados inválidos.

- [ ] **T-031 — Cancelar pedido**
  - Implementar `POST /orders/:id/cancel` solo ADMIN.
  - PENDING → CANCELLED sin stock.
  - CONFIRMED → CANCELLED con ORDER_RETURN y devolución atómica.
  - Impedir cancelación de COMPLETED/CANCELLED y devoluciones duplicadas.
  - **Verificación:** AC-020 y AC-021.

## Fase 8 — Documentación y datos de desarrollo

- [ ] **T-032 — OpenAPI y Swagger**
  - Documentar todos los endpoints, schemas, roles, autenticación y errores.
  - Publicar Swagger UI.
  - **Verificación:** AC-025; probar manualmente flujos documentados.

- [ ] **T-033 — Seed de desarrollo**
  - Crear seed reproducible con usuario ADMIN y datos demostrativos.
  - Evitar credenciales por defecto inseguras en producción.
  - **Verificación:** seed puede ejecutarse repetidamente sin duplicar datos ni corromper estado.

- [ ] **T-034 — README**
  - Escribir README en inglés.
  - Incluir descripción, stack, requisitos, setup, env vars, Docker, migraciones, seed, tests y Swagger.
  - **Verificación:** una persona puede ejecutar el proyecto siguiendo solo el README.

## Fase 9 — Verificación final

- [ ] **T-035 — Matriz de aceptación**
  - Relacionar AC-001 a AC-026 con sus tests.
  - Identificar cualquier criterio sin cobertura.
  - **Verificación:** los 26 criterios tienen evidencia reproducible.

- [ ] **T-036 — Pruebas de concurrencia y atomicidad**
  - Ejecutar pruebas concurrentes de confirmación y movimientos.
  - Forzar fallos dentro de transacciones.
  - Verificar ausencia de stock negativo y cambios parciales.
  - **Verificación:** AC-018, AC-022 y AC-023.

- [ ] **T-037 — Revisión de seguridad**
  - Revisar secretos, logs, CORS, rate limiting, autorización, exposición de datos y manejo de errores.
  - **Verificación:** checklist de seguridad completado sin hallazgos críticos abiertos.

- [ ] **T-038 — Prueba desde cero con Docker**
  - Eliminar volúmenes de desarrollo de forma controlada.
  - Levantar servicios, aplicar migraciones y seed.
  - Ejecutar suite de tests y comprobar Swagger.
  - **Verificación:** AC-026 y Definition of Done de la SDD.

- [ ] **T-039 — Preparar repositorio de portfolio**
  - Revisar nombres, commits, README, ejemplos y documentación.
  - Asegurar que no haya datos personales ni secretos.
  - **Verificación:** repositorio reproducible y presentable para revisión técnica.

## Dependencias principales

```text
T-001 → T-002 → T-003 → T-004 → T-005 → T-006 → T-007 → T-008 → T-009
                                      ↓
T-010 → T-011 → T-012 → T-013
                         ↓
T-014 → T-015 → T-016 → T-017 → T-018 → T-019 → T-020
                                      ↓
T-021 → T-022 → T-023 → T-024 → T-025
                                      ↓
T-026 → T-027 → T-028 → T-029 → T-030 → T-031
                                      ↓
T-032 → T-033 → T-034 → T-035 → T-036 → T-037 → T-038 → T-039
```

## Definition of Done por tarea

Una tarea solo puede marcarse `[x]` cuando:

- [ ] El código/documentación está completo y alineado con la SDD y `plan.md`.
- [ ] No se introdujo alcance no solicitado.
- [ ] Los tests relevantes fueron agregados y ejecutados.
- [ ] `typecheck` y `lint` pasan.
- [ ] Se documentaron decisiones o limitaciones relevantes.
- [ ] No hay secretos ni datos sensibles en el repositorio.

## Estado

- Total de tareas: 39
- Completadas: 17
- En progreso: 0
- Bloqueadas: 0
