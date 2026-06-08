'use client';

import { authClient } from '@repo/auth/client';
import { useAuthStatus, useAuthStore, useAuthUser } from '@repo/state-management';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback } from 'react';

const orangeButtonClassName =
  'inline-flex h-8 items-center justify-center rounded-lg bg-[#ff4b0a] px-3.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-[#e64205]';

const textButtonClassName =
  'inline-flex h-8 items-center justify-center rounded-lg px-2.5 text-sm font-medium text-[#222] transition-colors hover:text-[#ff4b0a]';

export const NavbarActions = () => {
  const router = useRouter();
  const status = useAuthStatus();
  const user = useAuthUser();
  const clearAuthState = useAuthStore((state) => state.clearAuthState);

  const handleSignOut = useCallback(() => {
    void (async () => {
      await authClient.signOut();
      clearAuthState();
      router.push('/login');
      router.refresh();
    })();
  }, [clearAuthState, router]);

  if (status === 'authenticated') {
    return (
      <>
        {user ? (
          <span className="hidden max-w-40 truncate text-sm text-[#6f6f6f] sm:inline">
            {user.name || user.email}
          </span>
        ) : null}
        <button className={orangeButtonClassName} onClick={handleSignOut} type="button">
          Sign out
        </button>
      </>
    );
  }

  return (
    <>
      <Link className={textButtonClassName} href="/login">
        Login
      </Link>
      <Link className={orangeButtonClassName} href="/signup">
        Sign up
      </Link>
    </>
  );
};
