import { AppError } from './app-error.js';

export { AppError } from './app-error.js';

export class ValidationError extends AppError {
  constructor(details?: unknown, message = 'Validation failed') {
    super(400, 'VALIDATION_ERROR', message, details);
  }
}

export class AuthenticationError extends AppError {
  constructor(message = 'Authentication required', details?: unknown, code = 'UNAUTHORIZED') {
    super(401, code, message, details);
  }
}

export class AuthorizationError extends AppError {
  constructor(message = 'Insufficient permissions', details?: unknown) {
    super(403, 'FORBIDDEN', message, details);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found', details?: unknown) {
    super(404, 'NOT_FOUND', message, details);
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Resource conflict', details?: unknown) {
    super(409, 'CONFLICT', message, details);
  }
}

export class BusinessRuleError extends AppError {
  constructor(
    message = 'Business rule violation',
    details?: unknown,
    code = 'BUSINESS_RULE_VIOLATION',
  ) {
    super(422, code, message, details);
  }
}
