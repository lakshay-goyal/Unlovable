import { headers } from 'next/headers';

import { PlanStreamDetails } from '@/features/plan/components/plan-stream-details';
import { fetchPlanByPath } from '@/features/plan/utils/fetch-plan';

export const dynamic = 'force-dynamic';

interface PlanPageProps {
  searchParams: Promise<{
    id?: string;
    jobId?: string;
  }>;
}

const PlanPage = async ({ searchParams }: PlanPageProps) => {
  const requestHeaders = await headers();
  const { id, jobId } = await searchParams;
  const path = id ? `/api/plans/${encodeURIComponent(id)}` : '/api/plans/latest';
  // The session cookie is set on the API origin (cross-site, Partitioned), so a
  // server render on the web origin can never see it — any SSR auth gate here
  // would always 401 and wrongly redirect an authenticated user. Render the
  // shell unconditionally; PlanStreamDetails fetches the (backend-protected)
  // plan client-side with credentials, and prompt submission is already gated
  // client-side via useAuthStatus.
  const { plan, stream } = await fetchPlanByPath(path, requestHeaders.get('cookie') ?? '');

  return (
    <main className="min-h-svh bg-[#f7f7f6] px-4 py-10 text-[#252525]">
      <div className="mx-auto flex w-full max-w-[960px] flex-col gap-6">
        <div>
          <p className="text-sm font-medium text-[#ff4b0a]">Plan</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-normal">Your saved build request</h1>
        </div>

        <PlanStreamDetails initialPlan={plan} initialStream={stream} jobId={jobId ?? null} />
      </div>
    </main>
  );
};

export default PlanPage;
