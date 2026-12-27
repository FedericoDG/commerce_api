# Commerce API — Technical Plan

> **Documento:** `plan.md`  
> **Basado en:** Commerce API — SDD v1.0  
> **Versión del plan:** 1.0.0  
> **Estado:** Ready for implementation planning  
> **Regla:** este documento traduce la SDD a decisiones técnicas. No amplía el alcance funcional.

## 1. Objetivo

Definir cómo implementar Commerce API v1.0 como un monolito modular REST con Node.js, TypeScript, Express, Prisma y PostgreSQL. La implementación debe satisfacer las reglas de negocio y los 26 criterios de aceptación de la SDD.

## 2. Decisiones técnicas

### 2.1 Plataforma y librerías

- Runtime: versión LTS de Node.js disponible al iniciar el proyecto.
- Lenguaje: TypeScript con `strict: true`.
- HTTP: Express.
- ORM y migraciones: Prisma.
- Base de datos: PostgreSQL.
- Validación: Zod.
- Autenticación: JWT para access tokens y refresh tokens opacos aleatorios.
- Hash de contraseñas: Argon2id. bcrypt queda como alternativa solo si Argon2id no resulta viable en el entorno.
- Documentación: OpenAPI 3.x y Swagger UI.
- Tests: Vitest o Jest para unitarios; Supertest para HTTP; PostgreSQL real en integración.
- Contenedores: Docker y Docker Compose.
- Calidad: ESLint, Prettier y TypeScript.

No agregar Redis, MongoDB, MySQL, NestJS, colas, microservicios ni frontend en v1.0.

### 2.2 Organización del código

Usar arquitectura modular por feature. Mantener las capas `routes/controller/service/repository` cuando aporten separación real; evitar capas ceremoniales sin lógica.

```text
commerce-api/
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed.ts
├── src/
│   ├── config/
│   │   ├── env.ts
│   │   └── database.ts
│   ├── docs/
│   │   ├── openapi.ts
│   │   └── paths/
│   ├── middlewares/
│   │   ├── authenticate.ts
│   │   ├── authorize.ts
│   │   ├── validate.ts
│   │   ├── error-handler.ts
│   │   └── not-found.ts
│   ├── modules/
│   │   ├── auth/
│   │   ├── users/
│   │   ├── categories/
│   │   ├── products/
│   │   ├── customers/
│   │   ├── inventory/
│   │   └── orders/
│   ├── shared/
│   │   ├── errors/
│   │   ├── http/
│   │   ├── pagination/
│   │   ├── security/
│   │   └── types/
│   ├── app.ts
│   └── server.ts
├── tests/
│   ├── integration/
│   ├── helpers/
│   └── setup/
├── .env.example
├── .gitignore
├── Dockerfile
├── docker-compose.yml
├── package.json
├── tsconfig.json
└── README.md
```

Cada módulo puede contener `*.routes.ts`, `*.controller.ts`, `*.service.ts`, `*.repository.ts`, `*.schemas.ts` y `*.types.ts`. No es obligatorio crear todos esos archivos si el módulo es pequeño.

### 2.3 Responsabilidades

- **Routes:** declarar método, path y middlewares.
- **Controller:** traducir HTTP a llamadas de aplicación y construir la respuesta.
- **Service:** ejecutar reglas de negocio y coordinar transacciones.
- **Repository:** encapsular consultas Prisma reutilizables.
- **Schemas:** validar body, params y query con Zod.
- **Middleware:** autenticación, autorización, validación y errores.
- **Shared:** utilidades realmente compartidas, no lógica específica de un módulo.

Los controladores no deben contener reglas de negocio ni consultas Prisma complejas.

## 3. Modelo de datos y persistencia

### 3.1 Entidades

Implementar las entidades de la SDD: `User`, `RefreshToken`, `Category`, `Product`, `Customer`, `Order`, `OrderItem` e `InventoryMovement`.

- Usar UUID como identificador.
- Usar `Decimal(12,2)` para importes.
- Usar enums para `UserRole`, `OrderStatus` e `InventoryMovementType`.
- Definir claves foráneas, índices y restricciones únicas en PostgreSQL.
- Normalizar email a minúsculas y SKU a mayúsculas antes de persistir.
- Guardar fechas en UTC.
- No exponer `passwordHash`, hashes de refresh token ni secretos en DTOs.

### 3.2 Resoluciones de modelado necesarias

Estas decisiones aclaran detalles de implementación sin cambiar el comportamiento de la SDD:

1. **Stock:** mantener `Product.stock` como contador actual para lecturas eficientes, pero nunca actualizarlo fuera del servicio de inventario. Toda modificación de `Product.stock` y la creación del `InventoryMovement` ocurren en la misma transacción.
2. **OrderItem:** agregar snapshots `productSku` y `productName` además de `unitPrice`, `quantity` y `subtotal`. Mantener `productId` como referencia histórica; los snapshots preservan el dato aunque el catálogo cambie.
3. **Estados de pedido:** implementar los cuatro estados enumerados: `PENDING`, `CONFIRMED`, `COMPLETED`, `CANCELLED`. La frase “tres estados” de la SDD se interpreta como un error editorial porque la tabla y las transiciones definen cuatro.
4. **Refresh token family:** incorporar `familyId`, `replacedByTokenId` (nullable) y los campos temporales necesarios para detectar reutilización y revocar toda la familia. Guardar únicamente el hash del token.
5. **Auditoría:** `InventoryMovement` es append-only desde la API. No crear endpoints de update/delete.
6. **Desactivación lógica:** usuarios, categorías y productos se desactivan; no exponer borrado físico para estos recursos.
7. **Moneda:** leer `APP_CURRENCY` al iniciar, validar que sea un código ISO 4217 permitido y guardar la moneda en cada pedido como snapshot.
8. **Stock inicial:** crear productos con stock cero. El inventario inicial se carga mediante `POST /inventory/movements` con `ENTRY`.

### 3.3 Índices y restricciones

Como mínimo:
- Unique en `User.email`, `Category.name` normalizado y `Product.sku`.
- Índices en relaciones y campos usados por filtros: `Product.categoryId`, `Order.customerId`, `Order.userId`, `Order.status`, `Order.createdAt`, `InventoryMovement.productId`, `InventoryMovement.userId`, `InventoryMovement.createdAt`.
- Restricciones de no negatividad para stock y cantidades cuando puedan expresarse en PostgreSQL.
- No hacer único `Customer.email`.

La unicidad case-insensitive de categorías debe resolverse de forma consistente en la base de datos (por ejemplo, columna normalizada o índice funcional) y no solo con una comprobación previa en la aplicación.

## 4. Configuración y entorno

Crear `src/config/env.ts` para validar todas las variables con Zod al iniciar. La aplicación debe fallar rápido si falta una variable obligatoria.

Variables iniciales:
- `NODE_ENV`
- `PORT`
- `DATABASE_URL`
- `JWT_ACCESS_SECRET`
- `JWT_ACCESS_EXPIRES_IN`
- `REFRESH_TOKEN_TTL_DAYS`
- `APP_CURRENCY`
- `CORS_ORIGIN`
- `RATE_LIMIT_WINDOW_MS`
- `RATE_LIMIT_MAX`

`.env.example` contiene nombres y valores ficticios seguros, nunca secretos reales.

Docker Compose debe levantar API y PostgreSQL, persistir datos en un volumen y definir health checks. En producción no se debe publicar PostgreSQL innecesariamente.

## 5. Diseño HTTP

- Prefijo: `/api/v1`.
- JSON para request y response.
- Registrar rutas en módulos y montarlas desde `app.ts`.
- Respetar los endpoints y permisos de la SDD.
- Implementar paginación compartida con `page` default 1, `limit` default 20 y máximo 100.
- Validar y permitir únicamente campos de ordenamiento declarados.
- Rechazar propiedades desconocidas en cuerpos de escritura.
- Mantener el envelope de éxito, paginación y error definido en la SDD.
- Usar códigos de error estables; no depender del texto del mensaje.

### 5.1 Middlewares globales

Orden recomendado:
1. Seguridad HTTP (Helmet).
2. CORS configurado.
3. Límite de tamaño del body.
4. Parser JSON.
5. Rate limiting específico para autenticación.
6. Router `/api/v1`.
7. Not found.
8. Error handler central.

La autenticación y autorización se aplican por ruta, no globalmente a endpoints públicos.

### 5.2 Errores

Crear errores de aplicación tipados para validación, autenticación, autorización, recurso inexistente, conflicto y regla de negocio. El middleware final convierte estos errores al contrato de la SDD. En producción nunca devuelve stack traces.

## 6. Seguridad y autenticación

1. Hashear passwords con Argon2id.
2. Login responde con access token JWT y refresh token aleatorio.
3. El access token tiene expiración corta configurable; el refresh token tiene TTL independiente.
4. Persistir únicamente el hash del refresh token.
5. En refresh: verificar hash, expiración, revocación y usuario activo; rotar el token dentro de una transacción.
6. Si se reutiliza un refresh token ya rotado/revocado, revocar la familia completa.
7. Logout revoca el refresh token correspondiente.
8. `authenticate` verifica firma y expiración del access token y carga/valida el estado del usuario según la estrategia elegida.
9. `authorize` compara el rol persistido/autorizado, nunca un rol enviado por el cliente.
10. Impedir desactivar al último ADMIN activo, con operación protegida ante concurrencia.
11. No registrar tokens, contraseñas ni hashes en logs.

El transporte del refresh token debe definirse de forma consistente: preferir cookie `HttpOnly`, `Secure` en HTTPS y `SameSite` apropiado. Si el proyecto usa body en vez de cookie, documentar la decisión y no mezclar ambos mecanismos. Swagger debe describir el mecanismo real.

## 7. Reglas transaccionales críticas

### 7.1 Movimientos manuales

Para `ENTRY` y `EXIT`:
1. Validar producto existente y cantidad positiva.
2. Iniciar transacción.
3. Leer/bloquear o actualizar condicionalmente el stock.
4. Rechazar `EXIT` si no hay stock suficiente.
5. Persistir nuevo stock y movimiento con `stockBefore`/`stockAfter`.
6. Confirmar la transacción.

No permitir `ORDER_OUT` ni `ORDER_RETURN` en el endpoint manual.

### 7.2 Confirmación de pedido

En una sola transacción:
1. Cargar pedido, ítems y productos.
2. Verificar que esté `PENDING`.
3. Verificar que todos los productos estén activos.
4. Descontar stock de todos los productos mediante actualización condicional o bloqueo apropiado.
5. Si un producto no tiene stock, abortar toda la transacción.
6. Crear un movimiento `ORDER_OUT` por ítem.
7. Cambiar el pedido a `CONFIRMED`.
8. Confirmar.

Debe existir protección contra doble confirmación y concurrencia. Ante conflictos transitorios, aplicar reintentos limitados y controlados; nunca reintentar errores de negocio.

### 7.3 Cancelación de pedido

En una sola transacción:
1. Verificar rol ADMIN.
2. Verificar estado `PENDING` o `CONFIRMED`.
3. Si está `PENDING`, cambiar a `CANCELLED` sin movimientos de stock.
4. Si está `CONFIRMED`, devolver stock y crear `ORDER_RETURN` por ítem.
5. Cambiar estado a `CANCELLED`.
6. Confirmar.

La operación debe ser idempotente en el sentido de que una segunda cancelación no duplique devoluciones: debe responder conflicto por transición inválida y no modificar stock.

### 7.4 Importes

- El backend obtiene precios vigentes del catálogo al crear el pedido.
- No aceptar precios, subtotales ni totales del cliente.
- Calcular y persistir `unitPrice`, `subtotal` y `total` con Decimal, no con aritmética binaria de `number`.
- Guardar snapshots de SKU, nombre y moneda.

## 8. Módulos y orden de implementación

1. **Foundation:** configuración, Express, Prisma, PostgreSQL, errores, logging básico, health check y Docker.
2. **Auth / Users:** registro administrativo, login, refresh rotation, logout, `me`, gestión de usuarios, roles y estado.
3. **Categories:** CRUD permitido, normalización y desactivación.
4. **Products:** CRUD permitido, filtros, paginación, estado y validaciones.
5. **Inventory:** consulta de stock, movimientos manuales y auditoría.
6. **Customers:** alta, consulta y actualización.
7. **Orders:** creación, listado, detalle, confirmación, completado y cancelación.
8. **Documentation:** OpenAPI/Swagger sincronizado con los contratos reales.
9. **Hardening:** pruebas de concurrencia, seguridad, Docker desde cero y README.

No empezar un módulo antes de que sus dependencias estén listas y testeadas.

## 9. Estrategia de testing

### Unitarios
- Servicios y reglas de dominio.
- Validaciones y normalización.
- Transiciones de estado.
- Cálculos Decimal.
- Mapeo de errores.

### Integración
- Repositorios y transacciones con PostgreSQL de testing.
- Restricciones únicas y foreign keys.
- Refresh token rotation y reuse detection.
- Stock y movimientos atómicos.

### HTTP
- Status codes y envelopes.
- Validación de body, params y query.
- Autenticación y matriz ADMIN/STAFF.
- Todos los endpoints de la SDD.

### Concurrencia
- Dos confirmaciones que compiten por el mismo stock.
- Dos salidas manuales simultáneas.
- Doble confirmación y doble cancelación.
- Garantizar stock nunca negativo y ausencia de movimientos parciales.

Los tests de integración deben usar una base de datos aislada, migrada desde cero y reiniciada de forma determinista.

## 10. Documentación y entrega

- Swagger UI disponible en una ruta documentada (por ejemplo `/api/docs`).
- OpenAPI debe describir autenticación, roles, schemas, respuestas y errores.
- README en inglés con descripción, stack, requisitos, instalación, variables, Docker, migraciones, seed, tests, Swagger y ejemplos.
- Seed de desarrollo reproducible: crear un ADMIN inicial de forma segura y datos de demostración no sensibles. No dejar credenciales reales por defecto en producción.
- Health check que compruebe disponibilidad de la aplicación y, en el endpoint de readiness, conexión a PostgreSQL.

## 11. Criterios de finalización

El plan se considera implementado cuando:
- Los 26 AC de la SDD están cubiertos por pruebas reproducibles.
- Las reglas RB-001 a RB-008 se cumplen.
- Las operaciones críticas son transaccionales.
- No hay stock negativo ni cambios parciales.
- Swagger refleja la API real.
- Docker Compose levanta el sistema desde cero.
- Migraciones y seed funcionan.
- README está completo en inglés.
- No hay secretos versionados ni errores críticos conocidos.

## 12. Límites de cambio

No agregar features fuera de la SDD. Si una decisión de implementación exige cambiar comportamiento funcional, detenerse y proponer una nueva versión de la SDD antes de codificarla.
