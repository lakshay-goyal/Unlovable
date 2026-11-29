import { beforeEach, describe, expect, test } from 'bun:test';

import type { AuthSessionData } from '@repo/types/state-management/auth-store';

import { useAuthStore } from '@repo/state-management/src/auth-store.ts';

const signedIn: AuthSessionData = {
  user: { id: 'u1', name: 'Ada', email: 'ada@example.com', emailVerified: true },
  session: { id: 's1', userId: 'u1', token: 't', expiresAt: '2026-12-31T00:00:00.000Z' },
};

beforeEach(() => {
  useAuthStore.setState({ status: 'pending', user: null, session: null, errorMessage: null });
});

describe('setAuthSnapshot', () => {
  test('a session makes the user authenticated', () => {
    useAuthStore.getState().setAuthSnapshot({ data: signedIn, isPending: false });

    const state = useAuthStore.getState();
    expect(state.status).toBe('authenticated');
    expect(state.user?.id).toBe('u1');
  });

  test('no session makes the user unauthenticated', () => {
    useAuthStore.getState().setAuthSnapshot({ data: null, isPending: false });

    expect(useAuthStore.getState().status).toBe('unauthenticated');
  });

  test('an identical snapshot does not notify subscribers', () => {
    useAuthStore.getState().setAuthSnapshot({ data: signedIn, isPending: false });
    let calls = 0;
    const unsubscribe = useAuthStore.subscribe(() => {
      calls += 1;
    });

    useAuthStore.getState().setAuthSnapshot({ data: signedIn, isPending: false });
    unsubscribe();

    expect(calls).toBe(0);
  });
});

describe('setAuthError', () => {
  test('keeps a signed-in user signed in when a session check fails', () => {
    useAuthStore.getState().setAuthSnapshot({ data: signedIn, isPending: false });

    useAuthStore.getState().setAuthError('Unable to reach auth server.');

    const state = useAuthStore.getState();
    expect(state.status).toBe('authenticated');
    expect(state.user?.id).toBe('u1');
    expect(state.errorMessage).toBe('Unable to reach auth server.');
  });

  test('settles a pending first check as unauthenticated', () => {
    useAuthStore.getState().setAuthError('offline');

    const state = useAuthStore.getState();
    expect(state.status).toBe('unauthenticated');
    expect(state.errorMessage).toBe('offline');
  });

  test('the same error twice does not notify subscribers', () => {
    useAuthStore.getState().setAuthError('offline');
    let calls = 0;
    const unsubscribe = useAuthStore.subscribe(() => {
      calls += 1;
    });

    useAuthStore.getState().setAuthError('offline');
    unsubscribe();

    expect(calls).toBe(0);
  });

  test('a later successful snapshot clears the error', () => {
    useAuthStore.getState().setAuthError('offline');

    useAuthStore.getState().setAuthSnapshot({ data: signedIn, isPending: false });

    expect(useAuthStore.getState().errorMessage).toBeNull();
  });
});

describe('clearAuthState', () => {
  test('signs the user out locally', () => {
    useAuthStore.getState().setAuthSnapshot({ data: signedIn, isPending: false });

    useAuthStore.getState().clearAuthState();

    const state = useAuthStore.getState();
    expect(state.status).toBe('unauthenticated');
    expect(state.user).toBeNull();
    expect(state.session).toBeNull();
  });
});
