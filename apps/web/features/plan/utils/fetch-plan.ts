import type { PlanResponse, StreamMetadata } from '@repo/types';

import { fetchBackend } from '@/shared/api/backend-api';

interface FetchPlanResult {
  response: Response;
  plan: PlanResponse['data']['plan'] | null;
  stream: StreamMetadata | null;
}

export async function fetchPlanByPath(path: string, cookie: string): Promise<FetchPlanResult> {
  const response = await fetchBackend(path, {
    headers: {
      cookie,
    },
  });

  const payload = (await response.json().catch(() => null)) as PlanResponse | null;
  const plan = payload?.data ? (payload.data.plan ?? null) : null;
  const stream = payload?.data ? (payload.data.stream ?? null) : null;

  return {
    response,
    plan,
    stream,
  };
}
