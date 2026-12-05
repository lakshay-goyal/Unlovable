import { WEB_SERVER_BACKEND_FETCH_TIMEOUT_MS } from '@repo/utils/constants/network/timeouts';

import type { PlanResponse } from '@repo/shared-types';
import type { FetchPlanResult } from '@repo/shared-types/web/features/plan/utils/fetch-plan';

import { fetchBackend } from '@/shared/api/backend-api';

export async function fetchPlanByPath(path: string, cookie: string): Promise<FetchPlanResult> {
  const response = await fetchBackend(path, {
    headers: {
      cookie,
    },
    signal: AbortSignal.timeout(WEB_SERVER_BACKEND_FETCH_TIMEOUT_MS),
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
