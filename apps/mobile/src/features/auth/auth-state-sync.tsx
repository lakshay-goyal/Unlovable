import { useAuthStore } from '@repo/state-management';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { authClient } from './auth-client';

export async function refreshAuthSnapshot() {
  const setAuthSnapshot = useAuthStore.getState().setAuthSnapshot;

  setAuthSnapshot({
    data: null,
    errorMessage: null,
    isPending: true,
  });

  try {
    const result = await authClient.getSession();

    setAuthSnapshot({
      data: result.data ?? null,
      errorMessage: result.error?.message ?? null,
      isPending: false,
    });
  } catch (error) {
    setAuthSnapshot({
      data: null,
      errorMessage:
        error instanceof Error ? error.message : 'Unable to reach auth server.',
      isPending: false,
    });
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
