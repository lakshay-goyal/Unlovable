import { ForbiddenError } from '../errors/api-error';

/**
 * The `origin` check for the cors middleware. A browser origin outside ALLOWED_ORIGINS is
 * refused with a 403 through the error handler (it used to become a 500 echoing the origin);
 * requests without an Origin header (curl, server-side fetches, mobile) are allowed.
 */
export function allowConfiguredOrigins(allowedOrigins: string[]) {
  return (
    origin: string | undefined,
    callback: (error: Error | null, allow?: boolean) => void
  ): void => {
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
      return;
    }

    callback(new ForbiddenError('This origin is not allowed.'));
  };
}
