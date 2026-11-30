import { DEFAULT_BACKEND_PORT, DEFAULT_AUTH_SCHEME } from '@repo/utils/constants/network/network';

export function resolveBackendApiBaseUrl(environment: {
  NEXT_PUBLIC_AUTH_URL?: string;
  NEXT_PUBLIC_BETTER_AUTH_URL?: string;
  EXPO_PUBLIC_AUTH_URL?: string;
}) {
  return (
    environment.NEXT_PUBLIC_AUTH_URL ??
    environment.NEXT_PUBLIC_BETTER_AUTH_URL ??
    environment.EXPO_PUBLIC_AUTH_URL ??
    `http://localhost:${DEFAULT_BACKEND_PORT}`
  );
}

export function readMobileConfiguration(environment: {
  EXPO_PUBLIC_AUTH_URL?: string;
  EXPO_PUBLIC_BACKEND_PORT?: string;
  EXPO_PUBLIC_AUTH_SCHEME?: string;
}) {
  return {
    authUrl: environment.EXPO_PUBLIC_AUTH_URL,
    backendPort: environment.EXPO_PUBLIC_BACKEND_PORT ?? DEFAULT_BACKEND_PORT,
    authScheme: environment.EXPO_PUBLIC_AUTH_SCHEME ?? DEFAULT_AUTH_SCHEME,
  };
}
