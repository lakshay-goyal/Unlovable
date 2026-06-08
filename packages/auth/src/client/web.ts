'use client';

import { createAuthClient } from 'better-auth/react';

function getBaseURL(): string {
  return (
    process.env.NEXT_PUBLIC_AUTH_URL ||
    process.env.NEXT_PUBLIC_BETTER_AUTH_URL ||
    'http://localhost:3002'
  );
}

const baseURL = getBaseURL();

export const authClient = createAuthClient({
  ...(baseURL ? { baseURL } : {}),
});

export const { signIn, signUp, signOut, useSession } = authClient;
