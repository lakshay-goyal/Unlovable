const DEFAULT_WEB_DEV_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:3001',
  'http://127.0.0.1:3000',
  'http://127.0.0.1:3001',
];

const DEFAULT_EXPO_DEV_ORIGINS = [
  'exp://',
  'exp://**',
  'exp://192.168.*.*:*/**',
  'exp://10.*.*.*:*/**',
  'exp://172.16.*.*:*/**',
];

function splitOrigins(value: string | undefined) {
  return (
    value
      ?.split(',')
      .map((origin) => origin.trim())
      .filter(Boolean) ?? []
  );
}

function unique(values: string[]) {
  return [...new Set(values)];
}

function getEnvOrigin(value: string | undefined) {
  if (!value) {
    return undefined;
  }

  try {
    return new URL(value).origin;
  } catch {
    return undefined;
  }
}

export function getTrustedOrigins() {
  const configuredOrigins = splitOrigins(
    process.env.BETTER_AUTH_TRUSTED_ORIGINS
  );
  const expoScheme =
    process.env.EXPO_PUBLIC_AUTH_SCHEME ?? process.env.EXPO_AUTH_SCHEME;
  const expoOrigin = expoScheme ? `${expoScheme}://` : undefined;
  const authOrigin = getEnvOrigin(process.env.BETTER_AUTH_URL);
  const webOrigin = getEnvOrigin(process.env.NEXT_PUBLIC_WEB_URL);
  const publicAuthOrigin =
    getEnvOrigin(process.env.EXPO_PUBLIC_AUTH_URL) ??
    getEnvOrigin(process.env.NEXT_PUBLIC_AUTH_URL) ??
    getEnvOrigin(process.env.NEXT_PUBLIC_BETTER_AUTH_URL);

  return unique([
    ...configuredOrigins,
    ...(authOrigin ? [authOrigin] : []),
    ...(webOrigin ? [webOrigin] : []),
    ...(publicAuthOrigin ? [publicAuthOrigin] : []),
    ...(expoOrigin ? [expoOrigin] : []),
    ...(process.env.NODE_ENV === 'production'
      ? []
      : [...DEFAULT_WEB_DEV_ORIGINS, ...DEFAULT_EXPO_DEV_ORIGINS]),
  ]);
}
