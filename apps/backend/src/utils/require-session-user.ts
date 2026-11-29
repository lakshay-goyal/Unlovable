import { UnauthorizedError } from '../errors/api-error';

import type { SessionReader } from '@repo/shared-types/backend/utils/require-session-user';
import type { Request } from 'express';

/** Loaded on first use so importing this helper does not open a database connection. */
async function readAuthSession(request: Request): Promise<unknown> {
  const { getAuthSession } = await import('./auth-session');
  return getAuthSession(request);
}

/** The signed-in user's id; throws UnauthorizedError (401) when the request has no session user. */
export async function requireSessionUserId(
  request: Request,
  readSession: SessionReader = readAuthSession
): Promise<string> {
  const session = (await readSession(request)) as { user?: { id?: unknown } } | null;
  const userId = session?.user?.id;

  if (typeof userId !== 'string' || userId.length === 0) {
    throw new UnauthorizedError('Please sign in to continue.');
  }

  return userId;
}
