"use client";

import { createAuthClient } from "better-auth/react";

function getBaseURL() {
  return process.env.NEXT_PUBLIC_AUTH_URL || undefined;
}

const baseURL = getBaseURL();

export const authClient = createAuthClient({
  ...(baseURL ? { baseURL } : {}),
});

export const { signIn, signUp, signOut, useSession } = authClient;
