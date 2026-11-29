// Settings for the tests that need a real Redis. The only place in this package that reads env:
// `@repo/service-integrations` depends on `@repo/durable-job-runtime`, so this package cannot import its config.
const DEFAULT_TEST_REDIS_URL = 'redis://localhost:6379';

function readTestRedisUrl(raw: string | undefined): string {
  const value = raw?.trim() || DEFAULT_TEST_REDIS_URL;
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('REDIS_URL is not a valid URL.');
  }
  if (parsed.protocol !== 'redis:' && parsed.protocol !== 'rediss:') {
    throw new Error('REDIS_URL must start with redis:// or rediss://.');
  }
  return value;
}

export const testRedisUrl = readTestRedisUrl(process.env.REDIS_URL);
