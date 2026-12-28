const ref = (name: string): Record<string, string> => ({
  $ref: `#/components/schemas/${name}`,
});

const errorResponse = (description: string): Record<string, unknown> => ({
  description,
  content: { 'application/json': { schema: ref('ErrorEnvelope') } },
});

const envelope = (data: Record<string, unknown>): Record<string, unknown> => ({
  type: 'object',
  required: ['success', 'data'],
  properties: {
    success: { type: 'boolean', enum: [true] },
    data,
  },
});

const paginatedEnvelope = (itemSchema: Record<string, unknown>): Record<string, unknown> => ({
  type: 'object',
  required: ['success', 'data', 'meta'],
  properties: {
    success: { type: 'boolean', enum: [true] },
    data: { type: 'array', items: itemSchema },
    meta: ref('PaginationMeta'),
  },
});

const jsonResponse = (description: string, schema: Record<string, unknown>) => ({
  description,
  content: { 'application/json': { schema } },
});

const bearerSecurity = [{ bearerAuth: [] }];
const publicSecurity: unknown[] = [];

const idParameter = (name = 'id') => ({
  name,
  in: 'path',
  required: true,
  schema: { type: 'string', format: 'uuid' },
});

const commonErrors: Record<string, unknown> = {
  '400': errorResponse('Invalid request data'),
  '401': errorResponse('Not authenticated'),
  '403': errorResponse('Insufficient permissions'),
  '404': errorResponse('Resource not found'),
  '409': errorResponse('Business conflict'),
  '422': errorResponse('Business rule not satisfied'),
  '500': errorResponse('Internal server error'),
};

const authRateLimitError = {
  '429': errorResponse('Rate limit exceeded'),
};

export const openApiDocument: Record<string, unknown> = {
  openapi: '3.0.3',
  info: {
    title: 'Commerce API',
    version: '1.0.0',
    description:
      'REST API for catalog, inventory and order management. Authentication uses Bearer JWT access tokens; the refresh token is stored in an HttpOnly `refresh_token` cookie scoped to `/api/v1/auth`. Roles: ADMIN and STAFF.',
  },
  servers: [{ url: '/', description: 'Same origin' }],
  tags: [
    { name: 'Health' },
    { name: 'Auth' },
    { name: 'Users' },
    { name: 'Categories' },
    { name: 'Products' },
    { name: 'Inventory' },
    { name: 'Customers' },
    { name: 'Orders' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Access token returned by POST /api/v1/auth/login or /api/v1/auth/refresh.',
      },
      refreshCookie: {
        type: 'apiKey',
        in: 'cookie',
        name: 'refresh_token',
        description: 'HttpOnly refresh token cookie (Secure in production, SameSite=Lax).',
      },
    },
    schemas: {
      ErrorEnvelope: {
        type: 'object',
        required: ['success', 'error'],
        properties: {
          success: { type: 'boolean', enum: [false] },
          error: {
            type: 'object',
            required: ['code', 'message'],
            properties: {
              code: { type: 'string', example: 'INSUFFICIENT_STOCK' },
              message: { type: 'string', example: 'Insufficient stock for product' },
              details: { type: 'object', nullable: true },
            },
          },
        },
      },
      PaginationMeta: {
        type: 'object',
        required: ['page', 'limit', 'total', 'totalPages'],
        properties: {
          page: { type: 'integer', example: 1 },
          limit: { type: 'integer', example: 20 },
          total: { type: 'integer', example: 45 },
          totalPages: { type: 'integer', example: 3 },
        },
      },
      ServiceInfo: {
        type: 'object',
        properties: {
          name: { type: 'string', example: 'Commerce API' },
          version: { type: 'string', example: '1.0.0' },
          apiVersion: { type: 'string', example: 'v1' },
          documentation: { type: 'string', example: '/api/docs' },
          openapi: { type: 'string', example: '/api/docs.json' },
          health: { type: 'string', example: '/health' },
          readiness: { type: 'string', example: '/health/ready' },
        },
      },
      PublicUser: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          name: { type: 'string' },
          email: { type: 'string', format: 'email' },
          role: { type: 'string', enum: ['ADMIN', 'STAFF'] },
          isActive: { type: 'boolean' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      AuthSession: {
        type: 'object',
        properties: {
          accessToken: { type: 'string' },
          tokenType: { type: 'string', enum: ['Bearer'] },
          user: ref('PublicUser'),
        },
      },
      RegisterRequest: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'email', 'password'],
        properties: {
          name: { type: 'string', minLength: 2, maxLength: 100, example: 'John Smith' },
          email: { type: 'string', format: 'email', example: 'john@example.com' },
          password: { type: 'string', minLength: 12, example: 'SecurePassword123' },
        },
        description:
          'Administrative registration always creates a STAFF user; the role field is rejected.',
      },
      LoginRequest: {
        type: 'object',
        additionalProperties: false,
        required: ['email', 'password'],
        properties: {
          email: { type: 'string', format: 'email' },
          password: { type: 'string', minLength: 1 },
        },
      },
      CreateUserRequest: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'email', 'password'],
        properties: {
          name: { type: 'string', minLength: 2, maxLength: 100 },
          email: { type: 'string', format: 'email' },
          password: { type: 'string', minLength: 12, maxLength: 128 },
          role: { type: 'string', enum: ['ADMIN', 'STAFF'], default: 'STAFF' },
        },
      },
      UpdateUserRequest: {
        type: 'object',
        additionalProperties: false,
        properties: {
          name: { type: 'string', minLength: 2, maxLength: 100 },
          email: { type: 'string', format: 'email' },
          password: { type: 'string', minLength: 12, maxLength: 128 },
          role: { type: 'string', enum: ['ADMIN', 'STAFF'] },
        },
      },
      StatusRequest: {
        type: 'object',
        additionalProperties: false,
        required: ['isActive'],
        properties: { isActive: { type: 'boolean' } },
      },
      PublicCategory: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          name: { type: 'string' },
          description: { type: 'string', nullable: true },
          isActive: { type: 'boolean' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      CategoryRequest: {
        type: 'object',
        additionalProperties: false,
        required: ['name'],
        properties: {
          name: { type: 'string', minLength: 2, maxLength: 100 },
          description: { type: 'string', maxLength: 500, nullable: true },
        },
      },
      UpdateCategoryRequest: {
        type: 'object',
        additionalProperties: false,
        properties: {
          name: { type: 'string', minLength: 2, maxLength: 100 },
          description: { type: 'string', maxLength: 500, nullable: true },
        },
      },
      PublicProduct: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          categoryId: { type: 'string', format: 'uuid' },
          sku: { type: 'string', example: 'KEYBOARD-001' },
          name: { type: 'string' },
          description: { type: 'string', nullable: true },
          price: { type: 'string', example: '89.90' },
          stock: { type: 'integer', example: 0 },
          isActive: { type: 'boolean' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      ProductRequest: {
        type: 'object',
        additionalProperties: false,
        required: ['sku', 'name', 'categoryId', 'price'],
        properties: {
          sku: { type: 'string', minLength: 3, maxLength: 50, example: 'KEYBOARD-001' },
          name: { type: 'string', minLength: 2, maxLength: 150 },
          description: { type: 'string', maxLength: 2000, nullable: true },
          categoryId: { type: 'string', format: 'uuid' },
          price: { oneOf: [{ type: 'string' }, { type: 'number' }], example: '89.90' },
        },
        description:
          'Stock is not accepted in product payloads; initial stock must be loaded via an ENTRY movement.',
      },
      UpdateProductRequest: {
        type: 'object',
        additionalProperties: false,
        properties: {
          sku: { type: 'string', minLength: 3, maxLength: 50 },
          name: { type: 'string', minLength: 2, maxLength: 150 },
          description: { type: 'string', maxLength: 2000, nullable: true },
          categoryId: { type: 'string', format: 'uuid' },
          price: { oneOf: [{ type: 'string' }, { type: 'number' }] },
        },
      },
      InventoryItem: {
        type: 'object',
        properties: {
          productId: { type: 'string', format: 'uuid' },
          sku: { type: 'string' },
          name: { type: 'string' },
          stock: { type: 'integer' },
          isActive: { type: 'boolean' },
          categoryId: { type: 'string', format: 'uuid' },
          categoryName: { type: 'string' },
        },
      },
      InventoryMovement: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          productId: { type: 'string', format: 'uuid' },
          userId: { type: 'string', format: 'uuid' },
          orderId: { type: 'string', format: 'uuid', nullable: true },
          type: { type: 'string', enum: ['ENTRY', 'EXIT', 'ORDER_OUT', 'ORDER_RETURN'] },
          quantity: { type: 'integer', example: 20 },
          stockBefore: { type: 'integer', example: 0 },
          stockAfter: { type: 'integer', example: 20 },
          reason: { type: 'string', nullable: true },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
      MovementRequest: {
        type: 'object',
        additionalProperties: false,
        required: ['productId', 'type', 'quantity', 'reason'],
        properties: {
          productId: { type: 'string', format: 'uuid' },
          type: { type: 'string', enum: ['ENTRY', 'EXIT'] },
          quantity: { type: 'integer', minimum: 1, example: 20 },
          reason: { type: 'string', minLength: 1, maxLength: 500, example: 'Initial stock' },
        },
      },
      PublicCustomer: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          name: { type: 'string' },
          email: { type: 'string', format: 'email' },
          phone: { type: 'string', nullable: true },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      CustomerRequest: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'email'],
        properties: {
          name: { type: 'string', minLength: 2, maxLength: 150 },
          email: { type: 'string', format: 'email' },
          phone: { type: 'string', maxLength: 30, nullable: true },
        },
      },
      UpdateCustomerRequest: {
        type: 'object',
        additionalProperties: false,
        properties: {
          name: { type: 'string', minLength: 2, maxLength: 150 },
          email: { type: 'string', format: 'email' },
          phone: { type: 'string', maxLength: 30, nullable: true },
        },
      },
      OrderItem: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          orderId: { type: 'string', format: 'uuid' },
          productId: { type: 'string', format: 'uuid' },
          productSku: { type: 'string' },
          productName: { type: 'string' },
          quantity: { type: 'integer' },
          unitPrice: { type: 'string', example: '89.90' },
          subtotal: { type: 'string', example: '179.80' },
        },
      },
      Order: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          customerId: { type: 'string', format: 'uuid' },
          userId: { type: 'string', format: 'uuid' },
          status: { type: 'string', enum: ['PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED'] },
          total: { type: 'string', example: '200.30' },
          currency: { type: 'string', example: 'USD' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
          items: { type: 'array', items: ref('OrderItem') },
        },
      },
      OrderRequest: {
        type: 'object',
        additionalProperties: false,
        required: ['customerId', 'items'],
        properties: {
          customerId: { type: 'string', format: 'uuid' },
          items: {
            type: 'array',
            minItems: 1,
            maxItems: 50,
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['productId', 'quantity'],
              properties: {
                productId: { type: 'string', format: 'uuid' },
                quantity: { type: 'integer', minimum: 1 },
              },
            },
          },
        },
        description:
          'Prices, subtotals and totals are computed by the backend and rejected if sent by clients.',
      },
    },
  },
  paths: {
    '/': {
      get: {
        tags: ['Health'],
        summary: 'Service metadata and documentation links',
        security: publicSecurity,
        responses: {
          '200': jsonResponse('Service metadata', envelope(ref('ServiceInfo'))),
        },
      },
    },
    '/health': {
      get: {
        tags: ['Health'],
        summary: 'Application health check',
        security: publicSecurity,
        responses: {
          '200': jsonResponse('Application is available', envelope({ status: { type: 'string' } })),
        },
      },
    },
    '/health/ready': {
      get: {
        tags: ['Health'],
        summary: 'Readiness check including PostgreSQL connectivity',
        security: publicSecurity,
        responses: {
          '200': jsonResponse(
            'Database connection is available',
            envelope({ status: { type: 'string' } }),
          ),
          '503': errorResponse('Database connection is not available'),
        },
      },
    },
    '/api/v1/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Register an internal user (ADMIN only, always STAFF)',
        description: 'Requires role ADMIN. The role field is rejected in the payload.',
        security: bearerSecurity,
        requestBody: {
          required: true,
          content: { 'application/json': { schema: ref('RegisterRequest') } },
        },
        responses: {
          '201': jsonResponse('User created', envelope(ref('PublicUser'))),
          ...commonErrors,
          ...authRateLimitError,
        },
      },
    },
    '/api/v1/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Authenticate with email and password',
        description:
          'Public endpoint. Returns access token in JSON and sets HttpOnly refresh cookie.',
        security: publicSecurity,
        requestBody: {
          required: true,
          content: { 'application/json': { schema: ref('LoginRequest') } },
        },
        responses: {
          '200': jsonResponse('Authenticated', envelope(ref('AuthSession'))),
          ...commonErrors,
          ...authRateLimitError,
        },
      },
    },
    '/api/v1/auth/refresh': {
      post: {
        tags: ['Auth'],
        summary: 'Rotate the refresh token and obtain a new access token',
        description:
          'Uses the HttpOnly refresh_token cookie. Reuse of a rotated/revoked token revokes the whole family.',
        security: [{ refreshCookie: [] }],
        responses: {
          '200': jsonResponse('Token rotated', envelope(ref('AuthSession'))),
          ...commonErrors,
          ...authRateLimitError,
        },
      },
    },
    '/api/v1/auth/logout': {
      post: {
        tags: ['Auth'],
        summary: 'Revoke the caller refresh token and clear the cookie',
        description: 'Requires any authenticated role.',
        security: bearerSecurity,
        responses: { '204': { description: 'Logged out' }, ...commonErrors },
      },
    },
    '/api/v1/auth/me': {
      get: {
        tags: ['Auth'],
        summary: 'Return the authenticated user',
        description: 'Requires any authenticated role.',
        security: bearerSecurity,
        responses: {
          '200': jsonResponse('Current user', envelope(ref('PublicUser'))),
          ...commonErrors,
        },
      },
    },
    '/api/v1/users': {
      post: {
        tags: ['Users'],
        summary: 'Create a user with role (ADMIN only)',
        description: 'Requires role ADMIN.',
        security: bearerSecurity,
        requestBody: {
          required: true,
          content: { 'application/json': { schema: ref('CreateUserRequest') } },
        },
        responses: {
          '201': jsonResponse('User created', envelope(ref('PublicUser'))),
          ...commonErrors,
        },
      },
      get: {
        tags: ['Users'],
        summary: 'List users (ADMIN only)',
        description: 'Requires role ADMIN.',
        security: bearerSecurity,
        parameters: [
          { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
          {
            name: 'limit',
            in: 'query',
            schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
          },
        ],
        responses: {
          '200': jsonResponse('Paginated users', paginatedEnvelope(ref('PublicUser'))),
          ...commonErrors,
        },
      },
    },
    '/api/v1/users/{id}': {
      get: {
        tags: ['Users'],
        summary: 'Get a user by id (ADMIN only)',
        description: 'Requires role ADMIN.',
        security: bearerSecurity,
        parameters: [idParameter()],
        responses: {
          '200': jsonResponse('User detail', envelope(ref('PublicUser'))),
          ...commonErrors,
        },
      },
      patch: {
        tags: ['Users'],
        summary: 'Update a user (ADMIN only)',
        description: 'Requires role ADMIN. Protects the last active ADMIN.',
        security: bearerSecurity,
        parameters: [idParameter()],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: ref('UpdateUserRequest') } },
        },
        responses: {
          '200': jsonResponse('User updated', envelope(ref('PublicUser'))),
          ...commonErrors,
        },
      },
    },
    '/api/v1/users/{id}/status': {
      patch: {
        tags: ['Users'],
        summary: 'Activate or deactivate a user (ADMIN only)',
        description:
          'Requires role ADMIN. Deactivating the last active ADMIN returns 422 LAST_ADMIN_PROTECTED.',
        security: bearerSecurity,
        parameters: [idParameter()],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: ref('StatusRequest') } },
        },
        responses: {
          '200': jsonResponse('User status updated', envelope(ref('PublicUser'))),
          ...commonErrors,
        },
      },
    },
    '/api/v1/categories': {
      post: {
        tags: ['Categories'],
        summary: 'Create a category (ADMIN only)',
        security: bearerSecurity,
        requestBody: {
          required: true,
          content: { 'application/json': { schema: ref('CategoryRequest') } },
        },
        responses: {
          '201': jsonResponse('Category created', envelope(ref('PublicCategory'))),
          ...commonErrors,
        },
      },
      get: {
        tags: ['Categories'],
        summary: 'List categories (ADMIN or STAFF)',
        security: bearerSecurity,
        parameters: [
          { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
          {
            name: 'limit',
            in: 'query',
            schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
          },
        ],
        responses: {
          '200': jsonResponse('Paginated categories', paginatedEnvelope(ref('PublicCategory'))),
          ...commonErrors,
        },
      },
    },
    '/api/v1/categories/{id}': {
      get: {
        tags: ['Categories'],
        summary: 'Get a category (ADMIN or STAFF)',
        security: bearerSecurity,
        parameters: [idParameter()],
        responses: {
          '200': jsonResponse('Category detail', envelope(ref('PublicCategory'))),
          ...commonErrors,
        },
      },
      patch: {
        tags: ['Categories'],
        summary: 'Update a category (ADMIN only)',
        security: bearerSecurity,
        parameters: [idParameter()],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: ref('UpdateCategoryRequest') } },
        },
        responses: {
          '200': jsonResponse('Category updated', envelope(ref('PublicCategory'))),
          ...commonErrors,
        },
      },
    },
    '/api/v1/categories/{id}/status': {
      patch: {
        tags: ['Categories'],
        summary: 'Activate or deactivate a category (ADMIN only)',
        security: bearerSecurity,
        parameters: [idParameter()],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: ref('StatusRequest') } },
        },
        responses: {
          '200': jsonResponse('Category status updated', envelope(ref('PublicCategory'))),
          ...commonErrors,
        },
      },
    },
    '/api/v1/products': {
      post: {
        tags: ['Products'],
        summary: 'Create a product (ADMIN only)',
        security: bearerSecurity,
        requestBody: {
          required: true,
          content: { 'application/json': { schema: ref('ProductRequest') } },
        },
        responses: {
          '201': jsonResponse('Product created', envelope(ref('PublicProduct'))),
          ...commonErrors,
        },
      },
      get: {
        tags: ['Products'],
        summary: 'List products with filters, pagination and sorting (ADMIN or STAFF)',
        security: bearerSecurity,
        parameters: [
          { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
          {
            name: 'limit',
            in: 'query',
            schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
          },
          { name: 'search', in: 'query', schema: { type: 'string' } },
          { name: 'categoryId', in: 'query', schema: { type: 'string', format: 'uuid' } },
          { name: 'isActive', in: 'query', schema: { type: 'boolean' } },
          {
            name: 'sortBy',
            in: 'query',
            schema: { type: 'string', enum: ['name', 'price', 'createdAt'] },
          },
          { name: 'sortOrder', in: 'query', schema: { type: 'string', enum: ['asc', 'desc'] } },
        ],
        responses: {
          '200': jsonResponse('Paginated products', paginatedEnvelope(ref('PublicProduct'))),
          ...commonErrors,
        },
      },
    },
    '/api/v1/products/{id}': {
      get: {
        tags: ['Products'],
        summary: 'Get a product (ADMIN or STAFF)',
        security: bearerSecurity,
        parameters: [idParameter()],
        responses: {
          '200': jsonResponse('Product detail', envelope(ref('PublicProduct'))),
          ...commonErrors,
        },
      },
      patch: {
        tags: ['Products'],
        summary: 'Update a product (ADMIN only)',
        security: bearerSecurity,
        parameters: [idParameter()],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: ref('UpdateProductRequest') } },
        },
        responses: {
          '200': jsonResponse('Product updated', envelope(ref('PublicProduct'))),
          ...commonErrors,
        },
      },
    },
    '/api/v1/products/{id}/status': {
      patch: {
        tags: ['Products'],
        summary: 'Activate or deactivate a product (ADMIN only)',
        security: bearerSecurity,
        parameters: [idParameter()],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: ref('StatusRequest') } },
        },
        responses: {
          '200': jsonResponse('Product status updated', envelope(ref('PublicProduct'))),
          ...commonErrors,
        },
      },
    },
    '/api/v1/inventory': {
      get: {
        tags: ['Inventory'],
        summary: 'List stock by product (ADMIN or STAFF)',
        security: bearerSecurity,
        parameters: [
          { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
          {
            name: 'limit',
            in: 'query',
            schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
          },
        ],
        responses: {
          '200': jsonResponse('Paginated inventory', paginatedEnvelope(ref('InventoryItem'))),
          ...commonErrors,
        },
      },
    },
    '/api/v1/inventory/{productId}': {
      get: {
        tags: ['Inventory'],
        summary: 'Get stock detail for a product (ADMIN or STAFF)',
        security: bearerSecurity,
        parameters: [idParameter('productId')],
        responses: {
          '200': jsonResponse('Inventory detail', envelope(ref('InventoryItem'))),
          ...commonErrors,
        },
      },
    },
    '/api/v1/inventory/movements': {
      post: {
        tags: ['Inventory'],
        summary: 'Register a manual ENTRY or EXIT movement (ADMIN or STAFF)',
        description:
          'ORDER_OUT and ORDER_RETURN cannot be created through this endpoint. Reason is required.',
        security: bearerSecurity,
        requestBody: {
          required: true,
          content: { 'application/json': { schema: ref('MovementRequest') } },
        },
        responses: {
          '201': jsonResponse('Movement created', envelope(ref('InventoryMovement'))),
          ...commonErrors,
        },
      },
      get: {
        tags: ['Inventory'],
        summary: 'List inventory movements (ADMIN or STAFF)',
        description: 'STAFF cannot use the userId filter (403 FORBIDDEN).',
        security: bearerSecurity,
        parameters: [
          { name: 'productId', in: 'query', schema: { type: 'string', format: 'uuid' } },
          {
            name: 'type',
            in: 'query',
            schema: { type: 'string', enum: ['ENTRY', 'EXIT', 'ORDER_OUT', 'ORDER_RETURN'] },
          },
          {
            name: 'userId',
            in: 'query',
            schema: { type: 'string', format: 'uuid' },
            description: 'ADMIN only',
          },
          { name: 'from', in: 'query', schema: { type: 'string', format: 'date-time' } },
          { name: 'to', in: 'query', schema: { type: 'string', format: 'date-time' } },
          { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
          {
            name: 'limit',
            in: 'query',
            schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
          },
        ],
        responses: {
          '200': jsonResponse('Paginated movements', paginatedEnvelope(ref('InventoryMovement'))),
          ...commonErrors,
        },
      },
    },
    '/api/v1/inventory/movements/{id}': {
      get: {
        tags: ['Inventory'],
        summary: 'Get an inventory movement (ADMIN or STAFF)',
        security: bearerSecurity,
        parameters: [idParameter()],
        responses: {
          '200': jsonResponse('Movement detail', envelope(ref('InventoryMovement'))),
          ...commonErrors,
        },
      },
    },
    '/api/v1/customers': {
      post: {
        tags: ['Customers'],
        summary: 'Create a customer (ADMIN or STAFF)',
        description: 'Customer email is not unique.',
        security: bearerSecurity,
        requestBody: {
          required: true,
          content: { 'application/json': { schema: ref('CustomerRequest') } },
        },
        responses: {
          '201': jsonResponse('Customer created', envelope(ref('PublicCustomer'))),
          ...commonErrors,
        },
      },
      get: {
        tags: ['Customers'],
        summary: 'List customers (ADMIN or STAFF)',
        security: bearerSecurity,
        parameters: [
          { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
          {
            name: 'limit',
            in: 'query',
            schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
          },
        ],
        responses: {
          '200': jsonResponse('Paginated customers', paginatedEnvelope(ref('PublicCustomer'))),
          ...commonErrors,
        },
      },
    },
    '/api/v1/customers/{id}': {
      get: {
        tags: ['Customers'],
        summary: 'Get a customer (ADMIN or STAFF)',
        security: bearerSecurity,
        parameters: [idParameter()],
        responses: {
          '200': jsonResponse('Customer detail', envelope(ref('PublicCustomer'))),
          ...commonErrors,
        },
      },
      patch: {
        tags: ['Customers'],
        summary: 'Update a customer (ADMIN or STAFF)',
        security: bearerSecurity,
        parameters: [idParameter()],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: ref('UpdateCustomerRequest') } },
        },
        responses: {
          '200': jsonResponse('Customer updated', envelope(ref('PublicCustomer'))),
          ...commonErrors,
        },
      },
    },
    '/api/v1/orders': {
      post: {
        tags: ['Orders'],
        summary: 'Create a PENDING order (ADMIN or STAFF)',
        description:
          'Prices are read from the catalog; client prices/subtotals/totals are rejected. Stock is not modified.',
        security: bearerSecurity,
        requestBody: {
          required: true,
          content: { 'application/json': { schema: ref('OrderRequest') } },
        },
        responses: {
          '201': jsonResponse('Order created', envelope(ref('Order'))),
          ...commonErrors,
        },
      },
      get: {
        tags: ['Orders'],
        summary: 'List orders with filters (ADMIN or STAFF)',
        security: bearerSecurity,
        parameters: [
          {
            name: 'status',
            in: 'query',
            schema: { type: 'string', enum: ['PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED'] },
          },
          { name: 'customerId', in: 'query', schema: { type: 'string', format: 'uuid' } },
          { name: 'from', in: 'query', schema: { type: 'string', format: 'date-time' } },
          { name: 'to', in: 'query', schema: { type: 'string', format: 'date-time' } },
          { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
          {
            name: 'limit',
            in: 'query',
            schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
          },
          {
            name: 'sortOrder',
            in: 'query',
            schema: { type: 'string', enum: ['asc', 'desc'], default: 'desc' },
          },
        ],
        responses: {
          '200': jsonResponse('Paginated orders', paginatedEnvelope(ref('Order'))),
          ...commonErrors,
        },
      },
    },
    '/api/v1/orders/{id}': {
      get: {
        tags: ['Orders'],
        summary: 'Get an order (ADMIN or STAFF)',
        security: bearerSecurity,
        parameters: [idParameter()],
        responses: { '200': jsonResponse('Order detail', envelope(ref('Order'))), ...commonErrors },
      },
    },
    '/api/v1/orders/{id}/confirm': {
      post: {
        tags: ['Orders'],
        summary: 'Confirm a PENDING order (ADMIN only)',
        description: 'Deducts stock and creates ORDER_OUT movements in one transaction.',
        security: bearerSecurity,
        parameters: [idParameter()],
        responses: {
          '200': jsonResponse('Order confirmed', envelope(ref('Order'))),
          ...commonErrors,
        },
      },
    },
    '/api/v1/orders/{id}/complete': {
      post: {
        tags: ['Orders'],
        summary: 'Complete a CONFIRMED order (ADMIN only)',
        description: 'Only CONFIRMED -> COMPLETED. Does not change stock.',
        security: bearerSecurity,
        parameters: [idParameter()],
        responses: {
          '200': jsonResponse('Order completed', envelope(ref('Order'))),
          ...commonErrors,
        },
      },
    },
    '/api/v1/orders/{id}/cancel': {
      post: {
        tags: ['Orders'],
        summary: 'Cancel a PENDING or CONFIRMED order (ADMIN only)',
        description:
          'CONFIRMED orders return stock and create ORDER_RETURN movements atomically. COMPLETED orders cannot be cancelled.',
        security: bearerSecurity,
        parameters: [idParameter()],
        responses: {
          '200': jsonResponse('Order cancelled', envelope(ref('Order'))),
          ...commonErrors,
        },
      },
    },
  },
};
