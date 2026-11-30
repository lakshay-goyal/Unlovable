'use client';

import { createAuthClient } from 'better-auth/react';

import {
  readWebPublicConfiguration,
  resolvePublicBackendUrl,
} from '@repo/utils/env/clients/web-public';

function getBaseURL(): string {
  const { authUrl, betterAuthUrl } = readWebPublicConfiguration();
  return authUrl || betterAuthUrl || resolvePublicBackendUrl();
}

const baseURL = getBaseURL();

export const authClient = createAuthClient({
  ...(baseURL ? { baseURL } : {}),
});
