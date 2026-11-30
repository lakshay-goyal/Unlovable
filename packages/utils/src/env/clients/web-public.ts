import { DEFAULT_BACKEND_PORT } from '@repo/utils/constants/network/network';

export function readWebPublicConfiguration() {
  return {
    authUrl: process.env.NEXT_PUBLIC_AUTH_URL,
    betterAuthUrl: process.env.NEXT_PUBLIC_BETTER_AUTH_URL,
    webUrl: process.env.NEXT_PUBLIC_WEB_URL ?? 'http://localhost:3001',
  };
}

export function resolvePublicBackendUrl() {
  const environment = readWebPublicConfiguration();
  return (
    environment.authUrl ?? environment.betterAuthUrl ?? `http://localhost:${DEFAULT_BACKEND_PORT}`
  );
}
