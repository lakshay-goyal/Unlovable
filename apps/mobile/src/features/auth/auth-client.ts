import * as SecureStore from 'expo-secure-store';

import { createExpoAuthClient } from '@repo/auth/expo';

import { resolveBackendBaseURL } from '@/shared/network/backend-url';

export const authBaseURL = resolveBackendBaseURL();
export const authScheme = process.env.EXPO_PUBLIC_AUTH_SCHEME ?? 'unlovable';

export const authClient = createExpoAuthClient({
  baseURL: authBaseURL,
  scheme: authScheme,
  storage: SecureStore,
});
