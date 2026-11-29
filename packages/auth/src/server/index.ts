export { auth } from './auth';

export async function getSessionFromHeaders(headers: Headers): Promise<unknown> {
  const { auth } = await import('./auth');

  return await auth.api.getSession({ headers });
}
