import { expoClient } from '@better-auth/expo/client';
import { createAuthClient } from 'better-auth/react';

type ExpoClientOptions = Parameters<typeof expoClient>[0];

export interface CreateExpoAuthClientOptions {
  baseURL: string;
  scheme: string;
  storagePrefix?: string;
  storage: ExpoClientOptions['storage'];
}

export function createExpoAuthClient({
  baseURL,
  scheme,
  storage,
  storagePrefix = scheme,
}: CreateExpoAuthClientOptions): ReturnType<typeof createAuthClient> {
  return createAuthClient({
    baseURL,
    disableDefaultFetchPlugins: true,
    plugins: [
      expoClient({
        scheme,
        storage,
        storagePrefix,
      }),
    ],
  });
}
