import type { PlanResponse } from '@repo/types';

import { fetchBackend } from '@/shared/api/backend-api';

interface FetchPlanResult {
  response: Response;
  plan: PlanResponse['data']['plan'] | null;
}

export async function fetchPlanByPath(path: string, cookie: string): Promise<FetchPlanResult> {
  const response = await fetchBackend(path, {
    headers: {
      cookie,
    },
  });

  const payload = (await response.json().catch(() => null)) as PlanResponse | null;

  return {
    response,
    plan: payload?.data.plan ?? null,
  };
}
