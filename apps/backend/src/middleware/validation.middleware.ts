import { ZodError, type ZodType, type ZodTypeDef } from '@repo/validation-schemas/backend/zod';

import { ValidationError } from '../errors/api-error';

import type {
  ValidationIssue,
  ValidationSource,
} from '@repo/shared-types/backend/middleware/validation.middleware';
import type { NextFunction, Request, Response } from 'express';

export type { ValidatedRequest } from '@repo/shared-types/backend/middleware/validation.middleware';

const formatPath = (issue: ValidationIssue): string => {
  const field = issue.path
    .filter((segment) => typeof segment === 'string' || typeof segment === 'number')
    .map(String)
    .join('.');

  return field || 'this field';
};

const formatValidationMessage = (issue: ValidationIssue): string => {
  if (issue.code === 'invalid_type') {
    return `Please provide a valid value for ${formatPath(issue)}.`;
  }

  return issue.message;
};

const formatValidationErrors = (error: ZodError): Array<{ field: string; message: string }> => {
  return error.issues.map((issue) => ({
    field: formatPath(issue),
    message: formatValidationMessage(issue),
  }));
};

const assignValidatedRequestData = <T>(
  req: Request,
  source: ValidationSource,
  parsedData: T
): void => {
  if (source === 'body') {
    req.body = parsedData;
    return;
  }

  if (source === 'query') {
    Object.defineProperty(req, 'query', {
      value: parsedData,
      writable: true,
      enumerable: true,
      configurable: true,
    });
    return;
  }

  req.params = parsedData as Request['params'];
};

export const validateRequest = <
  TOutput = unknown,
  TDef extends ZodTypeDef = ZodTypeDef,
  TInput = unknown,
>(
  schema: ZodType<TOutput, TDef, TInput>,
  source: ValidationSource = 'body'
) => {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const dataToValidate: unknown =
        source === 'body' ? req.body : source === 'query' ? req.query : req.params;

      const parsedData = await schema.parseAsync(dataToValidate);
      assignValidatedRequestData(req, source, parsedData);
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        const firstIssue = error.issues[0];
        const message = firstIssue
          ? formatValidationMessage(firstIssue)
          : 'Please check the information you entered and try again.';

        const validationError = new ValidationError(message, formatValidationErrors(error));
        next(validationError);
        return;
      }
      next(error);
    }
  };
};
