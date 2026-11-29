import Constants from 'expo-constants';

import { DEFAULT_BACKEND_PORT } from '@repo/service-integrations';

export function getHostFromExpo() {
  const hostUri =
    Constants.expoConfig?.hostUri ??
    Constants.manifest2?.extra?.expoClient?.hostUri ??
    Constants.linkingUri?.replace(/^[^:]+:\/\//, '');

  return hostUri?.split(':')[0];
}

export function resolveBackendBaseURL() {
  if (process.env.EXPO_PUBLIC_AUTH_URL) {
    return process.env.EXPO_PUBLIC_AUTH_URL;
  }

  const host = getHostFromExpo();
  const port = process.env.EXPO_PUBLIC_BACKEND_PORT ?? DEFAULT_BACKEND_PORT;

  if (host && host !== 'localhost' && host !== '127.0.0.1') {
    return `http://${host}:${port}`;
  }

  return `http://localhost:${port}`;
}
