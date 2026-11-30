import Constants from 'expo-constants';

import { readMobileConfiguration } from '@repo/utils/env/clients/public-client';

export function getHostFromExpo() {
  const hostUri =
    Constants.expoConfig?.hostUri ??
    Constants.manifest2?.extra?.expoClient?.hostUri ??
    Constants.linkingUri?.replace(/^[^:]+:\/\//, '');

  return hostUri?.split(':')[0];
}

export function resolveBackendBaseURL() {
  const configuration = readMobileConfiguration({
    EXPO_PUBLIC_AUTH_URL: process.env.EXPO_PUBLIC_AUTH_URL,
    EXPO_PUBLIC_BACKEND_PORT: process.env.EXPO_PUBLIC_BACKEND_PORT,
  });
  if (configuration.authUrl) {
    return configuration.authUrl;
  }

  const host = getHostFromExpo();
  const port = configuration.backendPort;

  if (host && host !== 'localhost' && host !== '127.0.0.1') {
    return `http://${host}:${port}`;
  }

  return `http://localhost:${port}`;
}
