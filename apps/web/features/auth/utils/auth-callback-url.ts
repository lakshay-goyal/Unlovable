import { readWebPublicConfiguration } from '@repo/utils/env/web-public';

export function getAuthCallbackURL(path = '/'): string {
  const webURL = readWebPublicConfiguration().webUrl;

  return new URL(path, webURL).toString();
}
