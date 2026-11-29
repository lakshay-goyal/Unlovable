import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';

import type {
  AuthSessionData,
  AuthState,
  AuthStatus,
} from '@repo/shared-types/client-state/auth-store';

function getStatus(data: AuthSessionData, isPending: boolean): AuthStatus {
  if (isPending) {
    return 'pending';
  }

  return data ? 'authenticated' : 'unauthenticated';
}

export const useAuthStore = create<AuthState>()(
  subscribeWithSelector((set, get) => ({
    status: 'pending',
    user: null,
    session: null,
    errorMessage: null,
    setAuthSnapshot: ({ data, isPending, errorMessage = null }) => {
      const status = getStatus(data, isPending);
      const user = data?.user ?? null;
      const session = data?.session ?? null;
      const current = get();

      if (
        current.status === status &&
        current.user === user &&
        current.session === session &&
        current.errorMessage === errorMessage
      ) {
        return;
      }

      set({
        status,
        user,
        session,
        errorMessage,
      });
    },
    setAuthError: (errorMessage) => {
      const current = get();
      // A failed session check (network, 5xx) says nothing about the session itself:
      // keep a known user signed in and only settle a still-pending check.
      const status = current.status === 'pending' ? 'unauthenticated' : current.status;

      if (current.status === status && current.errorMessage === errorMessage) {
        return;
      }

      set({ status, errorMessage });
    },
    clearAuthState: () => {
      const current = get();

      if (
        current.status === 'unauthenticated' &&
        current.user === null &&
        current.session === null &&
        current.errorMessage === null
      ) {
        return;
      }

      set({
        status: 'unauthenticated',
        user: null,
        session: null,
        errorMessage: null,
      });
    },
  }))
);

export const useAuthStatus = () => useAuthStore((state) => state.status);
export const useAuthUser = () => useAuthStore((state) => state.user);
export const useAuthSession = () => useAuthStore((state) => state.session);
export const useAuthError = () => useAuthStore((state) => state.errorMessage);
