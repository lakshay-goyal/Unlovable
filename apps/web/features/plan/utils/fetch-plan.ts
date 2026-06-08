import { fetchBackend } from '@/shared/api/backend-api';

import type { PlanResponse } from '@repo/types';

export async function fetchPlanByPath(path: string, cookie: string) {
  const response = await fetchBackend(path, {
    headers: {
      cookie,
    },
  });

  const payload = (await response
    .json()
    .catch(() => null)) as PlanResponse | null;

  return {
    response,
    plan: payload?.data?.plan ?? null,
  };
}
