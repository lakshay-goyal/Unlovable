import { useEffect } from 'react';
import { AppState } from 'react-native';

import { useAuthStore } from '@repo/state-management';

import { authClient } from './auth-client';

const unreachableAuthMessage = 'Unable to reach auth server.';

/**
 * Revalidates the session in the background. The current snapshot stays in place while
 * the check runs, so a signed-in user is never flipped to `pending` on app foreground,
 * and a failed check (network, server error) never signs them out.
 */
export async function refreshAuthSnapshot() {
  const { setAuthSnapshot, setAuthError } = useAuthStore.getState();

  try {
    const result = await authClient.getSession();

    if (result.error) {
      setAuthError(result.error.message ?? unreachableAuthMessage);
      return;
    }

    setAuthSnapshot({ data: result.data ?? null, isPending: false });
  } catch (error) {
    setAuthError(error instanceof Error ? error.message : unreachableAuthMessage);
  }
}

export function AuthStateSync() {
  useEffect(() => {
    void refreshAuthSnapshot();

    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void refreshAuthSnapshot();
      }
    });

    return () => subscription.remove();
  }, []);

  return null;
}
