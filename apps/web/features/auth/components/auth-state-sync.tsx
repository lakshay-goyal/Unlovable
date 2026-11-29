'use client';

import { useEffect } from 'react';

import { authClient } from '@repo/auth/client';
import { useAuthStore } from '@repo/state-management';

export const AuthStateSync = () => {
  const { data, error, isPending } = authClient.useSession();
  const setAuthSnapshot = useAuthStore((state) => state.setAuthSnapshot);

  useEffect(() => {
    setAuthSnapshot({
      data: data ?? null,
      errorMessage: error?.message ?? null,
      isPending,
    });
  }, [data, error?.message, isPending, setAuthSnapshot]);

  return null;
};
