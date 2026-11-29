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

export type AuthStatus = 'pending' | 'authenticated' | 'unauthenticated';

export type AuthSnapshot = {
  data: AuthSessionData;
  isPending: boolean;
  errorMessage?: string | null;
};

export type AuthState = {
  status: AuthStatus;
  user: AuthUser | null;
  session: AuthSession | null;
  errorMessage: string | null;
  setAuthSnapshot: (snapshot: AuthSnapshot) => void;
  /** Records a failed session check without signing out a user the store already knows. */
  setAuthError: (errorMessage: string) => void;
  clearAuthState: () => void;
};
