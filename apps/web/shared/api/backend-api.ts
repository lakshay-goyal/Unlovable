export function getBackendBaseURL() {
  return (
    process.env.NEXT_PUBLIC_AUTH_URL ??
    process.env.NEXT_PUBLIC_BETTER_AUTH_URL ??
    'http://localhost:3002'
  );
}

export async function fetchBackend(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);

  return fetch(new URL(path, getBackendBaseURL()), {
    ...init,
    credentials: 'include',
    cache: 'no-store',
    headers,
  });
}
