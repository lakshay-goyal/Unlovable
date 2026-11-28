import { expoClient } from '@better-auth/expo/client';
import { createAuthClient } from 'better-auth/react';

import type { CreateExpoAuthClientOptions } from '@repo/types/auth/client/expo';

// Return type intentionally inferred: plugin-provided methods (e.g.
// getCookie from expoClient) only exist on the inferred client type.
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type, @typescript-eslint/explicit-module-boundary-types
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
