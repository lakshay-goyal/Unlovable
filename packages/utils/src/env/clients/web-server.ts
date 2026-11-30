import { resolvePublicBackendUrl } from '@repo/utils/env/clients/web-public';

export function resolveWebServerBackendUrl() {
  return process.env.BACKEND_INTERNAL_URL ?? process.env.AUTH_URL ?? resolvePublicBackendUrl();
}
