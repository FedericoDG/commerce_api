# Commerce API --- SDD v1.0

> **Specification v1.0**\
> **Estado:** Draft funcional\
> **Proyecto:** Commerce API\
> **Descripción:** Backend REST para administración de productos,
> categorías, inventario y pedidos comerciales.

  Propiedad       Definición
  --------------- ------------------------
  Versión         1.0.0
  Estado          Especificación inicial
  Arquitectura    Monolito modular
  API             REST / JSON
  Runtime         Node.js
  Lenguaje        TypeScript
  Framework       Express
  ORM             Prisma
  Base de datos   PostgreSQL
  Validación      Zod
  Autenticación   JWT
  Documentación   OpenAPI
  Entorno         Docker Compose

## 1. Objetivos y alcance

### 1.1 Objetivo general

Desarrollar una API REST que permita administrar el catálogo de
productos de un comercio, controlar su inventario y gestionar pedidos,
garantizando integridad de datos, autenticación, autorización y
trazabilidad de operaciones.

### 1.2 Objetivos específicos

-   Proporcionar operaciones CRUD para productos y categorías.
-   Gestionar usuarios y roles.
-   Implementar autenticación segura.
-   Controlar entradas y salidas de inventario.
-   Procesar pedidos de forma transaccional.
-   Evitar inconsistencias de stock ante operaciones concurrentes.
-   Proporcionar documentación OpenAPI.
-   Permitir ejecución reproducible mediante Docker Compose.

### 1.3 Fuera del alcance de v1.0

No se implementarán:

-   Pasarelas de pago.
-   Facturación electrónica.
-   Envíos y logística.
-   Integración con ERP.
-   Multi-tenancy.
-   Múltiples sucursales o depósitos.
-   Carrito de compras persistente.
-   Frontend administrativo.
-   Notificaciones por email.
-   Gestión de proveedores.
-   Cupones y promociones.

Estos límites evitan que un portfolio termine convirtiéndose en un
producto comercial interminable.

## 2. Actores y roles

La API tendrá dos roles internos.

  Operación                    ADMIN   STAFF
  --------------------------- ------- -------
  Consultar productos           Sí      Sí
  Crear productos               Sí      No
  Modificar productos           Sí      No
  Eliminar productos            Sí      No
  Consultar categorías          Sí      Sí
  Administrar categorías        Sí      No
  Consultar inventario          Sí      Sí
  Registrar movimientos         Sí      Sí
  Consultar pedidos             Sí      Sí
  Crear pedidos                 Sí      Sí
  Cambiar estado de pedidos     Sí      No
  Cancelar pedidos              Sí      No
  Administrar usuarios          Sí      No
  Consultar auditoría (movimientos)  Sí  Sí

**Regla:** ningún usuario puede asignarse privilegios mediante datos
enviados desde el cliente.

El rol se obtiene del usuario autenticado y se verifica en el backend.

**Aclaración (§6.5):** la consulta de movimientos de inventario
(`GET /inventory/movements` y `GET /inventory/movements/:id`) está
disponible para ADMIN y STAFF; el filtro `userId` está restringido a
ADMIN.

## 3. Modelo de dominio y entidades

La base de datos utilizará PostgreSQL con identificadores UUID.

### 3.1 Diagrama de relaciones

``` mermaid
erDiagram
    USER ||--o{ REFRESH_TOKEN : owns
    USER ||--o{ INVENTORY_MOVEMENT : performs
    USER ||--o{ ORDER : creates
    CATEGORY ||--o{ PRODUCT : classifies
    PRODUCT ||--o{ INVENTORY_MOVEMENT : tracks
    CUSTOMER ||--o{ ORDER : places
    ORDER ||--|{ ORDER_ITEM : contains
    PRODUCT ||--o{ ORDER_ITEM : references

    USER {
        uuid id PK
        string email UK
        string passwordHash
        enum role
        boolean isActive
    }

    REFRESH_TOKEN {
        uuid id PK
        uuid userId FK
        string tokenHash
        datetime expiresAt
        datetime revokedAt
    }

    CATEGORY {
        uuid id PK
        string name UK
        string description
        boolean isActive
    }

    PRODUCT {
        uuid id PK
        uuid categoryId FK
        string sku UK
        string name
        decimal price
        integer stock
        boolean isActive
    }

    CUSTOMER {
        uuid id PK
        string name
        string email
        string phone
    }

    ORDER {
        uuid id PK
        uuid customerId FK
        uuid userId FK
        string status
        decimal total
    }

    ORDER_ITEM {
        uuid id PK
        uuid orderId FK
        uuid productId FK
        integer quantity
        decimal unitPrice
        decimal subtotal
    }

    INVENTORY_MOVEMENT {
        uuid id PK
        uuid productId FK
        uuid userId FK
        string type
        integer quantity
        integer stockBefore
        integer stockAfter
    }
```

### 3.2 Definición de entidades

#### User

Representa a un usuario interno autorizado para utilizar el sistema.

  Campo          Tipo       Restricción
  -------------- ---------- -------------------------------
  id             UUID       PK
  name           String     Obligatorio, 2-100 caracteres
  email          String     Obligatorio, único
  passwordHash   String     Obligatorio
  role           Enum       ADMIN / STAFF
  isActive       Boolean    Default true
  createdAt      DateTime   Automático
  updatedAt      DateTime   Automático

#### RefreshToken

Almacena sesiones renovables. El token original nunca se guarda en texto
plano.

  Campo       Tipo       Restricción
  ----------- ---------- -------------
  id          UUID       PK
  userId      UUID       FK User
  tokenHash   String     Obligatorio
  expiresAt   DateTime   Obligatorio
  revokedAt   DateTime   Nullable
  createdAt   DateTime   Automático

#### Category

  Campo         Tipo       Restricción
  ------------- ---------- ----------------------
  id            UUID       PK
  name          String     Obligatorio, único
  description   String     Opcional, máximo 500
  isActive      Boolean    Default true
  createdAt     DateTime   Automático
  updatedAt     DateTime   Automático

#### Product

  Campo         Tipo            Restricción
  ------------- --------------- ------------------------
  id            UUID            PK
  categoryId    UUID            FK Category
  sku           String          Obligatorio, único
  name          String          Obligatorio
  description   String          Opcional
  price         Decimal(12,2)   Mayor que cero
  stock         Integer         Default 0, no negativo
  isActive      Boolean         Default true
  createdAt     DateTime        Automático
  updatedAt     DateTime        Automático

#### Customer

Representa al comprador de un pedido. No necesita autenticarse.

  Campo       Tipo       Restricción
  ----------- ---------- -------------
  id          UUID       PK
  name        String     Obligatorio
  email       String     Obligatorio
  phone       String     Opcional
  createdAt   DateTime   Automático
  updatedAt   DateTime   Automático

#### Order

  Campo        Tipo            Restricción
  ------------ --------------- -------------------
  id           UUID            PK
  customerId   UUID            FK Customer
  userId       UUID            FK User
  status       Enum            Estado del pedido
  total        Decimal(12,2)   Calculado
  currency     String          Código ISO 4217
  createdAt    DateTime        Automático
  updatedAt    DateTime        Automático

#### OrderItem

  Campo       Tipo            Restricción
  ----------- --------------- ------------------
  id          UUID            PK
  orderId     UUID            FK Order
  productId   UUID            FK Product
  quantity    Integer         Mayor que cero
  unitPrice   Decimal(12,2)   Precio histórico
  subtotal    Decimal(12,2)   Calculado

El precio se almacena como una fotografía del precio del producto en el
momento de crear el pedido. Cambiar posteriormente el precio del
catálogo no debe modificar pedidos anteriores.

#### InventoryMovement

  Campo         Tipo       Restricción
  ------------- ---------- -----------------------------------------
  id            UUID       PK
  productId     UUID       FK Product
  userId        UUID       FK User
  orderId       UUID       FK Order, nullable
  type          Enum       ENTRY / EXIT / ORDER_OUT / ORDER_RETURN
  quantity      Integer    Mayor que cero
  stockBefore   Integer    No negativo
  stockAfter    Integer    No negativo
  reason        String     Opcional
  createdAt     DateTime   Automático

Los movimientos de inventario son registros históricos inmutables. No se
podrán editar ni eliminar mediante la API.

### 3.3 Relaciones e integridad referencial

-   Un producto pertenece a una categoría.
-   Una categoría puede tener muchos productos.
-   Un pedido pertenece a un cliente.
-   Un pedido fue creado por un usuario interno.
-   Un pedido contiene uno o varios ítems.
-   Cada ítem referencia un producto.
-   Cada movimiento corresponde a un producto y a un usuario.
-   Un movimiento de tipo `ORDER_OUT` o `ORDER_RETURN` puede vincularse
    a un pedido.
-   Los registros históricos no deben perder su integridad cuando se
    desactiva un producto, categoría o usuario.

## 4. Reglas de negocio

Esta sección tiene prioridad sobre cualquier decisión de implementación
que contradiga su comportamiento.

### RB-001 --- Usuarios

-   El email debe ser único.
-   Los usuarios inactivos no pueden autenticarse.
-   Solamente ADMIN puede crear usuarios y cambiar sus roles.
-   No se permite eliminar físicamente usuarios que tengan actividad
    histórica.
-   No se permite desactivar al último administrador activo.

### RB-002 --- Autenticación

-   Las contraseñas deben almacenarse mediante Argon2id o bcrypt con una
    configuración segura.
-   Access tokens y refresh tokens deben tener expiraciones
    independientes.
-   Los refresh tokens deben almacenarse mediante hashes.
-   Cada renovación debe rotar el refresh token.
-   Un token revocado o expirado no puede renovar una sesión.
-   El logout debe revocar el refresh token correspondiente.

### RB-003 --- Categorías

-   No se permiten nombres duplicados, ignorando mayúsculas y espacios
    externos.
-   Una categoría inactiva no puede recibir nuevos productos.
-   No se puede eliminar una categoría que tenga productos asociados.
-   Las categorías se desactivan en lugar de eliminarse físicamente.

### RB-004 --- Productos

-   El SKU debe ser único, normalizado a mayúsculas.
-   El precio debe ser positivo.
-   El stock nunca puede ser negativo.
-   Un producto inactivo no puede incorporarse a pedidos nuevos.
-   Un producto asociado a pedidos o movimientos históricos no puede
    eliminarse físicamente.
-   Los productos se desactivan mediante `isActive = false`.

### RB-005 --- Inventario

-   Toda modificación de stock debe generar un movimiento.
-   No se permiten modificaciones directas de stock sin registrar
    auditoría.
-   ENTRY incrementa el stock.
-   EXIT disminuye el stock.
-   ORDER_OUT disminuye el stock por confirmación de pedido.
-   ORDER_RETURN incrementa el stock por cancelación de pedido
    confirmado.
-   No se permiten salidas superiores al stock disponible.
-   Los cambios de stock deben ser atómicos.

### RB-006 --- Pedidos

-   Todo pedido debe tener al menos un ítem.
-   Un mismo producto no debe aparecer duplicado en los ítems del
    pedido.
-   La cantidad de cada ítem debe ser un entero positivo.
-   El backend calcula todos los importes.
-   El cliente nunca determina el precio unitario ni el total.
-   Los productos deben estar activos al momento de confirmar el pedido.
-   Crear un pedido en estado PENDING no modifica el inventario.
-   Confirmar un pedido descuenta el stock de todos sus productos en una
    única transacción.
-   Si algún producto no tiene stock suficiente, se rechaza la
    confirmación completa.
-   No se puede confirmar dos veces el mismo pedido.
-   Los pedidos confirmados pueden cancelarse solamente por ADMIN.
-   Cancelar un pedido confirmado devuelve las cantidades al inventario.
-   Un pedido COMPLETED no puede cancelarse.
-   Los cambios de estado deben respetar las transiciones permitidas.

### RB-007 --- Moneda

-   Cada instalación tendrá una única moneda comercial configurada.
-   La moneda se definirá mediante una variable de entorno, por ejemplo
    `APP_CURRENCY=USD`.
-   No se permitirán monedas diferentes dentro de una misma instalación.
-   Los importes utilizarán Decimal y precisión de dos decimales.

### RB-008 --- Consistencia y concurrencia

-   Las operaciones que modifican stock utilizarán transacciones de base
    de datos.
-   Las salidas de stock deberán protegerse contra condiciones de
    carrera.
-   Se utilizarán actualizaciones condicionales o bloqueos apropiados
    para garantizar que dos pedidos concurrentes no consuman las mismas
    unidades.
-   Las transacciones que fallen deberán revertir todos sus cambios.
-   Los movimientos de inventario y los cambios de stock deben persistir
    juntos.

## 5. Ciclo de vida de los pedidos

Definimos tres estados:

  Estado      Descripción
  ----------- -----------------------------------------------
  PENDING     Pedido creado, todavía sin afectar inventario
  CONFIRMED   Pedido confirmado y stock descontado
  COMPLETED   Pedido completado
  CANCELLED   Pedido cancelado

### Transiciones permitidas

``` mermaid
stateDiagram-v2
    [*] --> PENDING
    PENDING --> CONFIRMED: ADMIN confirma
    PENDING --> CANCELLED: ADMIN cancela
    CONFIRMED --> COMPLETED: ADMIN completa
    CONFIRMED --> CANCELLED: ADMIN cancela
    COMPLETED --> [*]
    CANCELLED --> [*]
```

No se permiten transiciones desde COMPLETED ni CANCELLED.

**Importante:** un pedido PENDING no reserva stock. Esto significa que
podría existir un pedido pendiente que posteriormente no pueda
confirmarse por falta de inventario. El sistema debe comunicarlo
claramente.

## 6. API REST --- Endpoints

Prefijo general:

`/api/v1`

Todas las respuestas utilizarán JSON.

### 6.1 Autenticación

  Método   Endpoint           Acceso
  -------- ------------------ -------------------------
  POST     `/auth/register`   ADMIN
  POST     `/auth/login`      Público
  POST     `/auth/refresh`    Público + refresh token
  POST     `/auth/logout`     Autenticado
  GET      `/auth/me`         Autenticado

El registro administrativo permitirá crear usuarios internos. No
existirá un registro público abierto.

### 6.2 Usuarios

  Método   Endpoint              Acceso
  -------- --------------------- --------
  POST     `/users`              ADMIN
  GET      `/users`              ADMIN
  GET      `/users/:id`          ADMIN
  PATCH    `/users/:id`          ADMIN
  PATCH    `/users/:id/status`   ADMIN

No habrá eliminación física de usuarios.

### 6.3 Categorías

  Método   Endpoint                   Acceso
  -------- -------------------------- ---------------
  POST     `/categories`              ADMIN
  GET      `/categories`              ADMIN / STAFF
  GET      `/categories/:id`          ADMIN / STAFF
  PATCH    `/categories/:id`          ADMIN
  PATCH    `/categories/:id/status`   ADMIN

### 6.4 Productos

  Método   Endpoint                 Acceso
  -------- ------------------------ ---------------
  POST     `/products`              ADMIN
  GET      `/products`              ADMIN / STAFF
  GET      `/products/:id`          ADMIN / STAFF
  PATCH    `/products/:id`          ADMIN
  PATCH    `/products/:id/status`   ADMIN

Parámetros de consulta para `GET /products`:

  Parámetro    Descripción
  ------------ ----------------------------------------------
  page         Página, default 1
  limit        Registros por página, default 20, máximo 100
  search       Buscar por nombre o SKU
  categoryId   Filtrar por categoría
  isActive     Filtrar por estado
  sortBy       name, price, createdAt
  sortOrder    asc / desc

### 6.5 Inventario

  Método   Endpoint                     Acceso
  -------- ---------------------------- ---------------
  GET      `/inventory`                 ADMIN / STAFF
  GET      `/inventory/:productId`      ADMIN / STAFF
  POST     `/inventory/movements`       ADMIN / STAFF
  GET      `/inventory/movements`       ADMIN / STAFF
  GET      `/inventory/movements/:id`   ADMIN / STAFF

El endpoint de movimientos permitirá registrar operaciones ENTRY y EXIT
manuales.

Los movimientos ORDER_OUT y ORDER_RETURN solamente podrán generarse
mediante el ciclo de vida de los pedidos.

Parámetros de consulta para movimientos:

-   `productId`
-   `type`
-   `userId` (solo ADMIN)
-   `from`
-   `to`
-   `page`
-   `limit`

### 6.6 Clientes

  Método   Endpoint           Acceso
  -------- ------------------ ---------------
  POST     `/customers`       ADMIN / STAFF
  GET      `/customers`       ADMIN / STAFF
  GET      `/customers/:id`   ADMIN / STAFF
  PATCH    `/customers/:id`   ADMIN / STAFF

No habrá endpoint de eliminación física de clientes.

El email no será necesariamente único: un cliente puede compartir una
dirección de correo con otros contactos o registros.

### 6.7 Pedidos

  Método   Endpoint                 Acceso
  -------- ------------------------ ---------------
  POST     `/orders`                ADMIN / STAFF
  GET      `/orders`                ADMIN / STAFF
  GET      `/orders/:id`            ADMIN / STAFF
  POST     `/orders/:id/confirm`    ADMIN
  POST     `/orders/:id/complete`   ADMIN
  POST     `/orders/:id/cancel`     ADMIN

Parámetros de consulta:

-   `status`
-   `customerId`
-   `from`
-   `to`
-   `page`
-   `limit`
-   `sortOrder`

Los pedidos no tendrán operaciones de edición general después de su
creación. Esto evita modificar accidentalmente información histórica.

## 7. Validaciones

Las validaciones se implementarán mediante esquemas Zod.

### 7.1 Validaciones generales

  Elemento       Regla
  -------------- ----------------------------------------
  UUID           Formato UUID válido
  Email          Formato válido
  Strings        Trim y límites de longitud
  Cantidades     Enteros positivos
  Precios        Decimal positivo, máximo 2 decimales
  Paginación     page ≥ 1
  Limit          1-100
  Fechas         ISO 8601 válida
  Ordenamiento   Solamente campos permitidos
  Enums          Valores definidos en la especificación

Los campos desconocidos en los cuerpos de escritura deberán rechazarse,
no ignorarse silenciosamente.

### 7.2 Registro de usuarios

``` json
{
  "name": "John Smith",
  "email": "john@example.com",
  "password": "SecurePassword123"
}
```

Reglas:

-   Nombre: 2-100 caracteres.
-   Email válido.
-   Password: mínimo 12 caracteres.
-   El rol no puede enviarse libremente en un registro.
-   El email se normaliza a minúsculas.

### 7.3 Productos

``` json
{
  "sku": "KEYBOARD-001",
  "name": "Mechanical Keyboard",
  "description": "Mechanical keyboard",
  "categoryId": "UUID",
  "price": "89.90"
}
```

Reglas:

-   SKU: 3-50 caracteres.
-   Nombre: 2-150 caracteres.
-   Descripción: máximo 2000 caracteres.
-   Categoría existente y activa.
-   Precio mayor que cero.
-   El stock inicial no podrá establecerse directamente en el producto:
    deberá registrarse mediante un movimiento ENTRY.

### 7.4 Movimientos de inventario

``` json
{
  "productId": "UUID",
  "type": "ENTRY",
  "quantity": 20,
  "reason": "Initial stock"
}
```

Reglas:

-   Producto existente.
-   Cantidad entera mayor que cero.
-   Motivo obligatorio para EXIT y ENTRY.
-   No se permiten tipos ORDER_OUT ni ORDER_RETURN desde este endpoint.
-   EXIT debe comprobar stock suficiente.
-   Usuario responsable obtenido del token autenticado.

### 7.5 Creación de pedidos

``` json
{
  "customerId": "UUID",
  "items": [
    {
      "productId": "UUID",
      "quantity": 2
    },
    {
      "productId": "UUID",
      "quantity": 1
    }
  ]
}
```

Reglas:

-   Customer existente.
-   Al menos un ítem.
-   Máximo 50 ítems diferentes por pedido.
-   ProductId válido.
-   No se permiten productos repetidos.
-   Quantity entero positivo.
-   No aceptar precio ni subtotal enviados por el cliente.
-   El backend calcula el total.

### 7.6 Protección contra datos maliciosos

-   No utilizar directamente propiedades recibidas del cliente para
    construir consultas Prisma.
-   Evitar asignación masiva de campos.
-   No exponer contraseñas, hashes ni refresh tokens.
-   Limitar tamaño del body.
-   Aplicar rate limiting a endpoints de autenticación.
-   Utilizar Helmet y configuración CORS restrictiva.
-   No revelar stack traces en producción.

## 8. Contrato de respuestas HTTP

### Respuesta exitosa

Ejemplo:

``` json
{
  "success": true,
  "data": {
    "id": "UUID",
    "name": "Mechanical Keyboard",
    "price": "89.90"
  }
}
```

### Respuesta paginada

``` json
{
  "success": true,
  "data": [],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 45,
    "totalPages": 3
  }
}
```

### Respuesta de error

``` json
{
  "success": false,
  "error": {
    "code": "INSUFFICIENT_STOCK",
    "message": "Insufficient stock for product",
    "details": {
      "productId": "UUID",
      "available": 2,
      "requested": 5
    }
  }
}
```

### Códigos HTTP

  Código   Utilización
  -------- ---------------------------------
  200      Operación exitosa
  201      Recurso creado
  204      Operación exitosa sin contenido
  400      Datos inválidos
  401      No autenticado
  403      Sin permisos
  404      Recurso inexistente
  409      Conflicto de negocio
  422      Regla de negocio no satisfecha
  429      Límite de solicitudes excedido
  500      Error interno

Las reglas de negocio deberán utilizar códigos de error estables,
independientes del texto del mensaje.

## 9. Seguridad y requisitos no funcionales

### NFR-001 --- Seguridad

-   Contraseñas hasheadas.
-   JWT firmado con secreto configurable.
-   Refresh tokens rotativos y revocables.
-   Autorización por roles.
-   Variables sensibles fuera del repositorio.
-   Protección de endpoints administrativos.
-   CORS restringido por configuración.

### NFR-002 --- Integridad

-   Restricciones de unicidad en PostgreSQL.
-   Foreign keys.
-   Transacciones para operaciones críticas.
-   Control de concurrencia del inventario.
-   Historial de movimientos inmutable.

### NFR-003 --- Mantenibilidad

-   TypeScript strict.
-   Separación de responsabilidades.
-   Arquitectura modular.
-   Errores centralizados.
-   Código sin dependencias circulares evitables.
-   Configuración mediante variables de entorno.

### NFR-004 --- Testing

-   Tests unitarios para servicios y reglas de negocio.
-   Tests de integración con PostgreSQL real de testing.
-   Tests de endpoints HTTP.
-   Pruebas de autorización.
-   Pruebas de concurrencia en operaciones de inventario.

### NFR-005 --- Ejecución

-   Dockerfile.
-   Docker Compose.
-   Health check.
-   Migraciones reproducibles.
-   Seed de datos.
-   README con instrucciones completas.

No vamos a imponer un SLA de producción ni objetivos de rendimiento sin
medirlos. Para este portfolio bastará con que la aplicación sea
reproducible y tenga pruebas verificables.

## 10. Criterios de aceptación

Estos criterios determinan cuándo podemos considerar terminada cada
funcionalidad.

  ID       Criterio                        Resultado esperado
  -------- ------------------------------- ---------------------------------------
  AC-001   Registro de usuario             Usuario creado correctamente
  AC-002   Email duplicado                 Se rechaza con 409
  AC-003   Login válido                    Devuelve tokens
  AC-004   Login inválido                  No revela si existe el email
  AC-005   Usuario inactivo                No puede autenticarse
  AC-006   Refresh token revocado          Renovación rechazada
  AC-007   STAFF crea producto             Acceso denegado
  AC-008   ADMIN crea producto             Producto creado
  AC-009   SKU duplicado                   Se rechaza
  AC-010   Producto inactivo en pedido     Confirmación rechazada
  AC-011   Stock inicial                   Se registra mediante ENTRY
  AC-012   Salida superior al stock        Operación rechazada
  AC-013   Movimiento manual               Stock e historial actualizados juntos
  AC-014   Pedido sin ítems                Se rechaza
  AC-015   Precio manipulado por cliente   Campo rechazado
  AC-016   Pedido creado                   Estado PENDING
  AC-017   Pedido confirmado               Stock descontado
  AC-018   Stock insuficiente              Ningún descuento parcial
  AC-019   Confirmación duplicada          Operación rechazada
  AC-020   Pedido confirmado cancelado     Stock devuelto una sola vez
  AC-021   Pedido completado               No permite cancelación
  AC-022   Dos pedidos concurrentes        No generan stock negativo
  AC-023   Error en transacción            No quedan cambios parciales
  AC-024   Usuario STAFF                   No puede administrar usuarios
  AC-025   Documentación                   Swagger permite explorar endpoints
  AC-026   Docker Compose                  Sistema ejecutable desde cero

**Condición de finalización:** todos los criterios aplicables deben
contar con pruebas reproducibles. No alcanza con que el endpoint
responda correctamente en una prueba manual.

## 11. Decisiones técnicas pendientes de formalización

Hay algunos detalles que no conviene dejar librados a la IA durante la
implementación:

1.  **Refresh tokens:** utilizar rotación con detección de reutilización
    y revocación de la familia de tokens.
2.  **Concurrencia:** implementar actualizaciones condicionales de stock
    dentro de transacciones con aislamiento adecuado y reintentos
    controlados ante conflictos.
3.  **Pedidos:** conservar snapshots de SKU, nombre y precio de cada
    producto dentro de OrderItem. Esto permite preservar la información
    histórica incluso si el catálogo cambia.
4.  **Auditoría:** movimientos de inventario inmutables; toda
    modificación de stock debe tener una operación identificable.
5.  **Eliminaciones:** desactivación lógica para entidades que tengan
    referencias históricas.

Estas decisiones se incorporarán al plan técnico antes de comenzar a
programar.

## 12. Definición de terminado (Definition of Done)

Commerce API v1.0 estará terminado cuando:

-   Todos los módulos funcionales estén implementados.
-   Todas las reglas de negocio estén verificadas.
-   Los 26 criterios de aceptación estén cubiertos.
-   Los tests pasen.
-   No existan errores críticos conocidos.
-   Docker Compose levante la aplicación desde cero.
-   Las migraciones funcionen sobre una base vacía.
-   Swagger refleje el comportamiento real.
-   README esté escrito en inglés.
-   El repositorio esté listo para mostrarse a potenciales clientes.

## 13. Resumen de decisiones de v1.0

  Decisión             Valor
  -------------------- ----------------------------
  Tipo de aplicación   Monolito modular
  Modelo comercial     Un único comercio
  Usuarios internos    ADMIN / STAFF
  Compradores          Customer sin autenticación
  Base de datos        PostgreSQL
  Identificadores      UUID
  Dinero               Decimal
  Moneda               Una por instalación
  Stock                No negativo
  Pedido inicial       PENDING
  Descuento de stock   Al confirmar
  Cancelación          ADMIN
  Historial            Inmutable
  Eliminación          Lógica cuando corresponda

## 14. Fuera de esta especificación

La implementación de esta versión no debe introducir funcionalidades que
no estén documentadas.

Cualquier modificación deberá pasar por una actualización de la
especificación, con una versión nueva y una justificación.

------------------------------------------------------------------------

**Fin de Commerce API --- SDD v1.0.**
