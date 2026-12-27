import type { Request, RequestHandler } from 'express';
import { z, type ZodType } from 'zod';
import { ValidationError } from '../shared/errors/index.js';

export interface RequestValidationSchemas {
  body?: ZodType;
  params?: ZodType;
  query?: ZodType;
}

export interface ValidatedRequestData<Body = unknown, Params = unknown, Query = unknown> {
  body?: Body;
  params?: Params;
  query?: Query;
}

interface ValidationIssue {
  source: 'body' | 'params' | 'query';
  path: string;
  message: string;
  code: string;
}

const validatedRequests = new WeakMap<Request, ValidatedRequestData>();

function enforceStrictObject(schema: ZodType): ZodType {
  if (schema instanceof z.ZodObject) {
    return schema.strict();
  }

  return schema;
}

export function validate(schemas: RequestValidationSchemas): RequestHandler {
  const bodySchema = schemas.body === undefined ? undefined : enforceStrictObject(schemas.body);

  return (request, _response, next) => {
    const sources = {
      params: schemas.params === undefined ? undefined : request.params,
      query: schemas.query === undefined ? undefined : request.query,
      body: bodySchema === undefined ? undefined : (request.body as unknown),
    };

    const issues: ValidationIssue[] = [];
    const validated: ValidatedRequestData = {};

    for (const source of ['params', 'query', 'body'] as const) {
      const schema = source === 'body' ? bodySchema : schemas[source];
      const input: unknown = sources[source];

      if (schema === undefined) {
        continue;
      }

      const result = schema.safeParse(input);

      if (result.success) {
        validated[source] = result.data;
        continue;
      }

      for (const issue of result.error.issues) {
        const path =
          'keys' in issue && Array.isArray(issue.keys)
            ? issue.keys.join('.')
            : issue.path.map(String).join('.');

        issues.push({
          source,
          path,
          message: issue.message,
          code: issue.code,
        });
      }
    }

    if (issues.length > 0) {
      next(new ValidationError({ issues }));
      return;
    }

    validatedRequests.set(request, validated);
    next();
  };
}

export function getValidated<Body = unknown, Params = unknown, Query = unknown>(
  request: Request,
): ValidatedRequestData<Body, Params, Query> {
  const validated = validatedRequests.get(request);

  if (validated === undefined) {
    throw new Error('Request validation middleware was not applied to this route');
  }

  return validated as ValidatedRequestData<Body, Params, Query>;
}
