import * as SecureStore from 'expo-secure-store';

import { createExpoAuthClient } from '@repo/auth/expo';
import { readMobileConfiguration } from '@repo/utils/env/clients/public-client';

import { resolveBackendBaseURL } from '@/shared/network/backend-url';

export const authBaseURL = resolveBackendBaseURL();
export const authScheme = readMobileConfiguration({
  EXPO_PUBLIC_AUTH_SCHEME: process.env.EXPO_PUBLIC_AUTH_SCHEME,
}).authScheme;

export const authClient = createExpoAuthClient({
  baseURL: authBaseURL,
  scheme: authScheme,
  storage: SecureStore,
});
