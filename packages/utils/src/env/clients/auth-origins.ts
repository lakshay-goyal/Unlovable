import { DEFAULT_WEB_DEV_ORIGINS, DEFAULT_EXPO_DEV_ORIGINS } from '@repo/utils/constants';

function splitOrigins(value: string | undefined): string[] {
  return (
    value
      ?.split(',')
      .map((origin) => origin.trim())
      .filter(Boolean) ?? []
  );
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

function getEnvOrigin(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }

  try {
    return new URL(value).origin;
  } catch {
    return undefined;
  }
}

export function getTrustedOrigins(
  environment: Record<string, string | undefined> = process.env
): string[] {
  const configuredOrigins = splitOrigins(environment.BETTER_AUTH_TRUSTED_ORIGINS);
  const expoScheme = environment.EXPO_PUBLIC_AUTH_SCHEME ?? environment.EXPO_AUTH_SCHEME;
  const expoOrigin = expoScheme ? `${expoScheme}://` : undefined;
  const authOrigin = getEnvOrigin(environment.BETTER_AUTH_URL);
  const webOrigin = getEnvOrigin(environment.NEXT_PUBLIC_WEB_URL);
  const publicAuthOrigin =
    getEnvOrigin(environment.EXPO_PUBLIC_AUTH_URL) ??
    getEnvOrigin(environment.NEXT_PUBLIC_AUTH_URL) ??
    getEnvOrigin(environment.NEXT_PUBLIC_BETTER_AUTH_URL);

  return unique([
    ...configuredOrigins,
    ...(authOrigin ? [authOrigin] : []),
    ...(webOrigin ? [webOrigin] : []),
    ...(publicAuthOrigin ? [publicAuthOrigin] : []),
    ...(expoOrigin ? [expoOrigin] : []),
    ...(environment.NODE_ENV === 'production'
      ? []
      : [...DEFAULT_WEB_DEV_ORIGINS, ...DEFAULT_EXPO_DEV_ORIGINS]),
  ]);
}
