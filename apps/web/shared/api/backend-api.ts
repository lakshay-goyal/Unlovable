function getBackendBaseURL(): string {
  if (typeof window === 'undefined') {
    return (
      process.env.BACKEND_INTERNAL_URL ??
      process.env.AUTH_URL ??
      process.env.NEXT_PUBLIC_AUTH_URL ??
      process.env.NEXT_PUBLIC_BETTER_AUTH_URL ??
      'http://localhost:3002'
    );
  }

  return (
    process.env.NEXT_PUBLIC_AUTH_URL ??
    process.env.NEXT_PUBLIC_BETTER_AUTH_URL ??
    'http://localhost:3002'
  );
}

export function getBackendUrl(path: string): string {
  return new URL(path, getBackendBaseURL()).toString();
}

export async function fetchBackend(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);

  return await fetch(new URL(path, getBackendBaseURL()), {
    ...init,
    credentials: 'include',
    cache: 'no-store',
    headers,
  });
}
