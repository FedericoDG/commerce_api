import type { NextFunction, Request, Response } from 'express';

interface HttpErrorLike {
  statusCode: number;
  code: string;
  message: string;
  details?: unknown;
}

function isHttpErrorLike(error: unknown): error is HttpErrorLike {
  if (typeof error !== 'object' || error === null) {
    return false;
  }

  const candidate = error as Record<string, unknown>;
  return (
    typeof candidate.statusCode === 'number' &&
    candidate.statusCode >= 400 &&
    candidate.statusCode <= 599 &&
    typeof candidate.code === 'string' &&
    typeof candidate.message === 'string'
  );
}

interface BodyParserSyntaxError extends SyntaxError {
  status?: number;
}

function isBodyParserSyntaxError(error: unknown): error is BodyParserSyntaxError {
  return error instanceof SyntaxError && (error as BodyParserSyntaxError).status === 400;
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

  if (isHttpErrorLike(error)) {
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
