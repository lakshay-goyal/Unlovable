import { resolvePublicBackendUrl } from '@repo/utils/env/clients/web-public';
import { resolveWebServerBackendUrl } from '@repo/utils/env/clients/web-server';

function getBackendBaseURL(): string {
  return typeof window === 'undefined' ? resolveWebServerBackendUrl() : resolvePublicBackendUrl();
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
