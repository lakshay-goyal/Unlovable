import { expoClient } from '@better-auth/expo/client';
import { createAuthClient } from 'better-auth/react';

import type { CreateExpoAuthClientOptions } from '@repo/shared-types/auth/client/expo';

// Return type intentionally inferred: plugin-provided methods (e.g.
// getCookie from expoClient) only exist on the inferred client type.

export function createExpoAuthClient({
  baseURL,
  scheme,
  storage,
  storagePrefix = scheme,
}: CreateExpoAuthClientOptions) {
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
