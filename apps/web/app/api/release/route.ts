export const dynamic = 'force-dynamic';

export function GET(): Response {
  const release = process.env.UNLOVABLE_RELEASE_SHA;

  return new Response(release ?? 'Release unavailable', {
    status: release ? 200 : 503,
    headers: {
      'Cache-Control': 'no-store, max-age=0',
      'Content-Type': 'text/plain; charset=utf-8',
    },
  });
}
