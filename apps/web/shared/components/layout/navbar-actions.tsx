'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback } from 'react';

import { authClient } from '@repo/auth/client';
import { useAuthStatus, useAuthStore, useAuthUser } from '@repo/client-state';
import { Skeleton } from '@repo/ui-web/components/primitives/skeleton';

const coralPillClassName =
  'inline-flex h-9 items-center justify-center rounded-full bg-coral px-4 text-sm font-medium whitespace-nowrap text-white shadow-[0_6px_16px_-6px_var(--color-coral)] transition-all outline-none hover:-translate-y-px hover:bg-coral-deep focus-visible:shadow-glow';

const ghostPillClassName =
  'inline-flex h-9 items-center justify-center rounded-full px-3.5 text-sm font-medium whitespace-nowrap text-ink-soft transition-colors outline-none hover:bg-cream-deep hover:text-ink focus-visible:shadow-glow';

export const NavbarActions = () => {
  const router = useRouter();
  const status = useAuthStatus();
  const user = useAuthUser();
  const clearAuthState = useAuthStore((state) => state.clearAuthState);

  const handleSignOut = useCallback(() => {
    void (async () => {
      try {
        await authClient.signOut();
      } finally {
        // Clear local state even when the server call fails, so the UI never shows a
        // signed-in user after they asked to sign out.
        clearAuthState();
        router.push('/login');
        router.refresh();
      }
    })();
  }, [clearAuthState, router]);

  if (status === 'pending') {
    return (
      <span aria-busy="true" className="flex items-center gap-2" role="status">
        <span className="sr-only">Loading account…</span>
        <Skeleton aria-hidden="true" className="bg-cream-deep h-9 w-16 rounded-full" />
        <Skeleton aria-hidden="true" className="bg-cream-deep h-9 w-20 rounded-full" />
      </span>
    );
  }

  if (status === 'authenticated') {
    const displayName = user ? user.name || user.email : '';
    const initial = displayName.trim().charAt(0).toUpperCase() || 'U';

    return (
      <>
        {user ? (
          <span className="flex items-center gap-2" title={displayName}>
            <span
              aria-hidden="true"
              className="bg-lilac-soft text-lilac-deep ring-paper flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold ring-2"
            >
              {initial}
            </span>
            <span className="text-ink hidden max-w-36 truncate text-sm font-medium sm:inline">
              {displayName}
            </span>
          </span>
        ) : null}
        <button className={ghostPillClassName} onClick={handleSignOut} type="button">
          Sign out
        </button>
      </>
    );
  }

  return (
    <>
      <Link className={`${ghostPillClassName} max-sm:px-2.5`} href="/login">
        Login
      </Link>
      <Link className={`${coralPillClassName} max-sm:px-3.5`} href="/signup">
        Sign up
      </Link>
    </>
  );
};
