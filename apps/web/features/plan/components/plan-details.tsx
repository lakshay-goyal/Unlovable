import Link from "next/link";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@repo/ui-web/components/card";

import type { PromptPlan } from "../types/plan";
import {
  formatPlanDate,
  getBuildModeLabel,
  getTechStackLabel,
} from "../utils/plan-formatters";

export function PlanDetails({ plan }: { plan: PromptPlan | null }) {
  if (!plan) {
    return (
      <Card className="rounded-lg bg-white">
        <CardHeader>
          <CardTitle>No saved request found</CardTitle>
          <CardDescription>
            Start from the landing page to create a plan.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Link
            className="inline-flex h-9 items-center rounded-lg bg-[#ff4b0a] px-4 text-sm font-medium text-white hover:bg-[#e64205]"
            href="/"
          >
            Go to landing page
          </Link>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
      <Card className="rounded-lg bg-white">
        <CardHeader>
          <CardTitle>Prompt</CardTitle>
          <CardDescription>
            Saved {formatPlanDate(plan.createdAt)}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="whitespace-pre-wrap text-base leading-7">
            {plan.prompt}
          </p>
        </CardContent>
      </Card>

      <Card className="rounded-lg bg-white">
        <CardHeader>
          <CardTitle>Selections</CardTitle>
          <CardDescription>Stored with this request</CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4">
            <div>
              <dt className="text-xs font-medium uppercase text-[#898989]">
                Tech stack
              </dt>
              <dd className="mt-1 text-base font-medium">
                {getTechStackLabel(plan.techStack)}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase text-[#898989]">
                Mode
              </dt>
              <dd className="mt-1 text-base font-medium">
                {getBuildModeLabel(plan.mode)}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase text-[#898989]">
                Request ID
              </dt>
              <dd className="mt-1 break-all font-mono text-xs">{plan.id}</dd>
            </div>
          </dl>
        </CardContent>
      </Card>
    </div>
  );
}
