import type { expoClient } from '@better-auth/expo/client';

export type ExpoClientOptions = Parameters<typeof expoClient>[0];

export interface CreateExpoAuthClientOptions {
  baseURL: string;
  scheme: string;
  storagePrefix?: string;
  storage: ExpoClientOptions['storage'];
}
