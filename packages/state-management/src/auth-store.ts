import { create } from "zustand";
import { subscribeWithSelector } from "zustand/middleware";

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image?: string | null;
};

export type AuthSession = {
  id: string;
  userId: string;
  token: string;
  expiresAt: Date | string;
};

export type AuthSessionData = {
  user: AuthUser;
  session: AuthSession;
} | null;

export type AuthStatus = "pending" | "authenticated" | "unauthenticated";

type AuthSnapshot = {
  data: AuthSessionData;
  isPending: boolean;
  errorMessage?: string | null;
};

type AuthState = {
  status: AuthStatus;
  user: AuthUser | null;
  session: AuthSession | null;
  errorMessage: string | null;
  setAuthSnapshot: (snapshot: AuthSnapshot) => void;
  clearAuthState: () => void;
};

function getStatus(data: AuthSessionData, isPending: boolean): AuthStatus {
  if (isPending) {
    return "pending";
  }

  return data ? "authenticated" : "unauthenticated";
}

export const useAuthStore = create<AuthState>()(
  subscribeWithSelector((set, get) => ({
    status: "pending",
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
    clearAuthState: () => {
      const current = get();

      if (
        current.status === "unauthenticated" &&
        current.user === null &&
        current.session === null &&
        current.errorMessage === null
      ) {
        return;
      }

      set({
        status: "unauthenticated",
        user: null,
        session: null,
        errorMessage: null,
      });
    },
  })),
);

export const useAuthStatus = () => useAuthStore((state) => state.status);
export const useAuthUser = () => useAuthStore((state) => state.user);
export const useAuthSession = () => useAuthStore((state) => state.session);
export const useAuthError = () => useAuthStore((state) => state.errorMessage);
