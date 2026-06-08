export function getAuthCallbackURL(path = '/'): string {
  const webURL = process.env.NEXT_PUBLIC_WEB_URL ?? 'http://localhost:3001';

  return new URL(path, webURL).toString();
}
