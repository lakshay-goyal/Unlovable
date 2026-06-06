import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { Navbar } from "@/shared/components/layout/navbar";
import { PlanStreamDetails } from "@/features/plan/components/plan-stream-details";
import { fetchPlanByPath } from "@/features/plan/utils/fetch-plan";

export const dynamic = "force-dynamic";

type PlanPageProps = {
  searchParams: Promise<{
    id?: string;
    jobId?: string;
  }>;
};

export default async function PlanPage({ searchParams }: PlanPageProps) {
  const requestHeaders = await headers();
  const { id, jobId } = await searchParams;
  const path = id
    ? `/api/plans/${encodeURIComponent(id)}`
    : "/api/plans/latest";
  const { response, plan } = await fetchPlanByPath(
    path,
    requestHeaders.get("cookie") ?? "",
  );

  if (response.status === 401) {
    redirect("/signup");
  }

  return (
    <>
      <Navbar />
      <main className="min-h-[calc(100svh-7rem)] bg-[#f7f7f6] px-4 py-10 text-[#252525]">
        <div className="mx-auto flex w-full max-w-[960px] flex-col gap-6">
          <div>
            <p className="text-sm font-medium text-[#ff4b0a]">Plan</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-normal">
              Your saved build request
            </h1>
          </div>

          <PlanStreamDetails initialPlan={plan} jobId={jobId ?? null} />
        </div>
      </main>
    </>
  );
}
