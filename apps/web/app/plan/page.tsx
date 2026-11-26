import { headers } from 'next/headers';

import { PlanStreamDetails } from '@/features/plan/components/plan-stream-details';
import { fetchPlanByPath } from '@/features/plan/utils/fetch-plan';
import { BuilderBackdrop } from '@/shared/components/layout/app-topbar';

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
    <main className="bg-cream text-ink relative isolate min-h-svh px-3 pt-3 pb-40 sm:px-4 sm:pb-32">
      <BuilderBackdrop />
      <PlanStreamDetails initialPlan={plan} initialStream={stream} jobId={jobId ?? null} />
    </main>
  );
};

export default PlanPage;
