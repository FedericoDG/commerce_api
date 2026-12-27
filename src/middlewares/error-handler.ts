import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../shared/errors/index.js';

interface BodyParserSyntaxError extends SyntaxError {
  status?: number;
}

function isBodyParserSyntaxError(error: unknown): error is BodyParserSyntaxError {
  return error instanceof SyntaxError && (error as BodyParserSyntaxError).status === 400;
}

function isPayloadTooLargeError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }

  return (error as { status?: unknown }).status === 413;
}

export function errorHandler(
  error: unknown,
  request: Request,
  response: Response,
  _next: NextFunction,
): void {
  if (isBodyParserSyntaxError(error)) {
    response.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid JSON body',
      },
    });
    return;
  }

  if (isPayloadTooLargeError(error)) {
    response.status(413).json({
      success: false,
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Request body too large',
      },
    });
    return;
  }

  if (error instanceof AppError) {
    response.status(error.statusCode).json({
      success: false,
      error: {
        code: error.code,
        message: error.message,
        ...(error.details === undefined ? {} : { details: error.details }),
      },
    });
    return;
  }

  if (process.env.NODE_ENV !== 'test') {
    // Log only request metadata and status; never log request bodies, tokens or secrets.
    console.error(`[error] ${request.method} ${request.originalUrl} -> 500 INTERNAL_ERROR`);
  }

  response.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
    },
  });
}
