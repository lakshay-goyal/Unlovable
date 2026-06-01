import { BackendApiClient } from '@repo/api-client';

import { authBaseURL, authClient } from '@/features/auth/auth-client';

export const mobileApiClient = new BackendApiClient({
  baseURL: authBaseURL,
  getAuthCookie: () => authClient.getCookie(),
});
