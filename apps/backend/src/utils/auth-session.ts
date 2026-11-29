import { getSessionFromHeaders } from '@repo/auth/server';

import { getRequestHeaders } from './request-headers';

import type { Request } from 'express';

export function getAuthSession(request: Request) {
  return getSessionFromHeaders(getRequestHeaders(request));
}
