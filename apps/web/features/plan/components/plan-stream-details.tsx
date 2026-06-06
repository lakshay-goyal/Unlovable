"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { HammerIcon } from "lucide-react";

import { Button } from "@repo/ui-web/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@repo/ui-web/components/card";
import { Badge } from "@repo/ui-web/components/badge";

import { fetchBackend } from "@/shared/api/backend-api";
import type {
  GeneratedPlan,
  GeneratedPlanSection,
  CodeGenerationResponse,
  PlanResponse,
  PromptPlan,
  QueryMeaning,
  QueryValidationResult,
} from "../types/plan";
import {
  formatPlanDate,
  getBuildModeLabel,
  getTechStackLabel,
} from "../utils/plan-formatters";

type PlanStreamEvent =
  | {
      type: "queued" | "heartbeat";
      jobId: string;
      planId: string;
      message?: string;
      createdAt: string;
    }
  | {
      type: "claimed";
      jobId: string;
      planId: string;
      workerId: string;
      message: string;
      createdAt: string;
    }
  | {
      type: "query_validation";
      jobId: string;
      planId: string;
      workerId: string;
      validation: QueryValidationResult;
      createdAt: string;
    }
  | {
      type: "query_meaning";
      jobId: string;
      planId: string;
      workerId: string;
      meaning: QueryMeaning;
      createdAt: string;
    }
  | {
      type: "query_meaning_delta";
      jobId: string;
      planId: string;
      workerId: string;
      delta: string;
      createdAt: string;
    }
  | {
      type: "chunk";
      jobId: string;
      planId: string;
      workerId: string;
      chunkIndex: number;
      content: GeneratedPlanSection;
      createdAt: string;
    }
  | {
      type: "completed";
      jobId: string;
      planId: string;
      workerId: string;
      plan: GeneratedPlan;
      createdAt: string;
    }
  | {
      type: "error";
      jobId: string;
      planId: string;
      workerId?: string;
      message: string;
      createdAt: string;
    };

type StoredStream = {
  url?: string;
  token?: string;
  expiresAt?: string;
};

function logPlanClient(stage: string, fields: Record<string, unknown> = {}) {
  console.info("[plan-generation]", {
    stage,
    timestamp: new Date().toISOString(),
    ...fields,
  });
}

function getStoredStream(jobId: string) {
  try {
    const value = sessionStorage.getItem(`plan-stream:${jobId}`);

    return value ? (JSON.parse(value) as StoredStream) : null;
  } catch {
    return null;
  }
}

function getStatusLabel(status?: string) {
  switch (status) {
    case "queued":
      return "Queued";
    case "running":
      return "Generating";
    case "completed":
      return "Completed";
    case "failed":
      return "Failed";
    case "assigned":
      return "Assigned";
    default:
      return "Saved";
  }
}

export function PlanStreamDetails({
  initialPlan,
  jobId,
}: {
  initialPlan: PromptPlan | null;
  jobId: string | null;
}) {
  const router = useRouter();
  const [plan, setPlan] = useState(initialPlan);
  const [status, setStatus] = useState(initialPlan?.status ?? "saved");
  const [workerId, setWorkerId] = useState(initialPlan?.workerId ?? null);
  const [queryValidation, setQueryValidation] =
    useState<QueryValidationResult | null>(
      initialPlan?.queryValidation ?? null,
    );
  const [queryMeaning, setQueryMeaning] = useState<QueryMeaning | null>(
    initialPlan?.queryMeaning ?? null,
  );
  const [streamedEnhancedPrompt, setStreamedEnhancedPrompt] = useState(
    initialPlan?.queryMeaning?.enhancedPrompt ?? "",
  );
  const [sections, setSections] = useState<GeneratedPlanSection[]>(
    initialPlan?.generatedPlan?.sections ?? [],
  );
  const [generatedPlan, setGeneratedPlan] = useState<GeneratedPlan | null>(
    initialPlan?.generatedPlan ?? null,
  );
  const [streamError, setStreamError] = useState<string | null>(
    initialPlan?.errorMessage ?? null,
  );
  const [isApproving, setIsApproving] = useState(false);
  const [approvalError, setApprovalError] = useState<string | null>(null);

  const effectiveJobId = jobId ?? plan?.jobId ?? null;
  const isLive = useMemo(
    () => Boolean(effectiveJobId && !["completed", "failed"].includes(status)),
    [effectiveJobId, status],
  );

  useEffect(() => {
    if (!effectiveJobId || !plan?.id || status === "completed" || status === "failed") {
      logPlanClient("web.stream.skip", {
        jobId: effectiveJobId,
        planId: plan?.id,
        status,
      });
      return;
    }

    const storedStream = getStoredStream(effectiveJobId);

    if (!storedStream?.url) {
      logPlanClient("web.stream.missing_session", {
        jobId: effectiveJobId,
        planId: plan.id,
      });
      return;
    }

    logPlanClient("web.stream.connect", {
      jobId: effectiveJobId,
      planId: plan.id,
      expiresAt: storedStream.expiresAt,
    });
    const socket = new WebSocket(storedStream.url);
    let intentionalClose = false;

    socket.onopen = () => {
      logPlanClient("web.stream.open", {
        jobId: effectiveJobId,
        planId: plan.id,
      });
      setStreamError(null);
    };

    socket.onmessage = (message) => {
      const event = JSON.parse(message.data as string) as PlanStreamEvent;
      logPlanClient("web.stream.event", {
        jobId: event.jobId,
        planId: event.planId,
        eventType: event.type,
      });

      if (event.type === "heartbeat") {
        return;
      }

      if (event.type === "queued") {
        setStatus("queued");
        return;
      }

      if (event.type === "claimed") {
        setStatus("running");
        setWorkerId(event.workerId);
        return;
      }

      if (event.type === "query_validation") {
        setStatus("running");
        setWorkerId(event.workerId);
        setQueryValidation(event.validation);
        setStreamedEnhancedPrompt("");
        return;
      }

      if (event.type === "query_meaning_delta") {
        setStatus("running");
        setWorkerId(event.workerId);
        setStreamedEnhancedPrompt((currentPrompt) => currentPrompt + event.delta);
        return;
      }

      if (event.type === "query_meaning") {
        setStatus("running");
        setWorkerId(event.workerId);
        setQueryMeaning(event.meaning);
        setStreamedEnhancedPrompt((currentPrompt) =>
          currentPrompt || event.meaning.enhancedPrompt,
        );
        return;
      }

      if (event.type === "chunk") {
        setStreamError(null);
        setStatus("running");
        setWorkerId(event.workerId);
        setSections((currentSections) => {
          const nextSections = [...currentSections];
          nextSections[event.chunkIndex] = event.content;

          return nextSections.filter(Boolean);
        });
        return;
      }

      if (event.type === "completed") {
        intentionalClose = true;
        setStatus("completed");
        setWorkerId(event.workerId);
        setGeneratedPlan(event.plan);
        setSections(event.plan.sections);
        setStreamError(null);
        sessionStorage.removeItem(`plan-stream:${effectiveJobId}`);
        logPlanClient("web.stream.completed", {
          jobId: event.jobId,
          planId: event.planId,
          workerId: event.workerId,
        });
        void refreshPlan(plan.id);
        socket.close();
        return;
      }

      if (event.type === "error") {
        intentionalClose = true;
        setStatus("failed");
        setStreamError(event.message);
        sessionStorage.removeItem(`plan-stream:${effectiveJobId}`);
        logPlanClient("web.stream.error_event", {
          jobId: event.jobId,
          planId: event.planId,
          workerId: event.workerId,
          error: event.message,
        });
        socket.close();
      }
    };

    socket.onerror = () => {
      if (intentionalClose) {
        logPlanClient("web.stream.socket_error.ignored", {
          jobId: effectiveJobId,
          planId: plan.id,
        });
        return;
      }

      logPlanClient("web.stream.socket_error", {
        jobId: effectiveJobId,
        planId: plan.id,
      });
      setStreamError("Live stream disconnected. Refresh to load saved progress.");
    };

    socket.onclose = (event) => {
      logPlanClient("web.stream.close", {
        jobId: effectiveJobId,
        planId: plan.id,
        code: event.code,
        reason: event.reason,
        intentionalClose,
      });
    };

    return () => {
      intentionalClose = true;
      logPlanClient("web.stream.cleanup", {
        jobId: effectiveJobId,
        planId: plan.id,
      });
      socket.close();
    };
  }, [effectiveJobId, plan?.id, status]);

  async function refreshPlan(planId: string) {
    logPlanClient("web.plan.refresh.start", {
      planId,
    });
    const response = await fetchBackend(`/api/plans/${encodeURIComponent(planId)}`);
    const payload = (await response.json().catch(() => null)) as PlanResponse | null;

    if (payload?.data?.plan) {
      logPlanClient("web.plan.refresh.success", {
        planId,
        status: payload.data.plan.status,
      });
      setPlan(payload.data.plan);
      setStatus(payload.data.plan.status ?? "completed");
      setQueryValidation(payload.data.plan.queryValidation ?? null);
      setQueryMeaning(payload.data.plan.queryMeaning ?? null);
      setStreamedEnhancedPrompt(
        payload.data.plan.queryMeaning?.enhancedPrompt ?? "",
      );
    } else {
      logPlanClient("web.plan.refresh.empty", {
        planId,
        status: response.status,
      });
    }
  }

  async function approvePlan() {
    if (!plan?.id) {
      return;
    }

    setIsApproving(true);
    setApprovalError(null);

    const response = await fetchBackend(
      `/api/plans/${encodeURIComponent(plan.id)}/approve`,
      {
        method: "POST",
      },
    );
    const payload = (await response
      .json()
      .catch(() => null)) as CodeGenerationResponse | null;

    setIsApproving(false);

    if (response.status === 401) {
      router.push("/signup");
      return;
    }

    const codeGeneration = payload?.data?.codeGeneration;

    if (!response.ok || !codeGeneration?.id) {
      setApprovalError(
        payload?.message ?? "Unable to start code generation.",
      );
      return;
    }

    const approvalJobId = payload?.data?.jobId ?? codeGeneration.jobId ?? null;
    const stream = payload?.data?.stream;

    if (approvalJobId && stream?.url) {
      sessionStorage.setItem(
        `codegen-stream:${approvalJobId}`,
        JSON.stringify({
          url: stream.url,
          token: stream.token,
          expiresAt: stream.expiresAt,
        }),
      );
    }

    const playgroundUrl = new URL("/playground", window.location.origin);
    playgroundUrl.searchParams.set("id", codeGeneration.id);

    if (approvalJobId) {
      playgroundUrl.searchParams.set("jobId", approvalJobId);
    }

    router.push(`${playgroundUrl.pathname}${playgroundUrl.search}`);
  }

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
      <div className="grid gap-4">
        <Card className="rounded-lg bg-white">
          <CardHeader className="flex-row items-start justify-between gap-4">
            <div>
              <CardTitle>Prompt</CardTitle>
              <CardDescription>
                Saved {formatPlanDate(plan.createdAt)}
              </CardDescription>
            </div>
            <Badge variant={status === "failed" ? "destructive" : "secondary"}>
              {getStatusLabel(status)}
            </Badge>
          </CardHeader>
          <CardContent>
            <p className="whitespace-pre-wrap text-base leading-7">
              {plan.prompt}
            </p>
          </CardContent>
        </Card>

        <Card className="rounded-lg bg-white">
          <CardHeader>
            <CardTitle>{generatedPlan?.title ?? "Generated plan"}</CardTitle>
            <CardDescription>
              {generatedPlan?.summary ??
                (isLive
                  ? "Streaming the plan as the worker generates it."
                  : "The generated plan will appear here.")}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {queryValidation ? (
              <section className="rounded-lg border border-[#eeeeec] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-semibold">Query validation</h2>
                  <Badge variant="secondary">
                    {queryValidation.isValid ? "Valid" : "Invalid"}
                  </Badge>
                </div>
                <p className="mt-3 text-sm leading-6 text-[#5f5f5a]">
                  {queryValidation.reason}
                </p>
                <p className="mt-2 text-xs text-[#898989]">
                  Confidence {Math.round(queryValidation.confidence * 100)}%
                </p>
              </section>
            ) : isLive ? (
              <div className="rounded-lg border border-dashed border-[#d8d8d4] p-4 text-sm text-[#6f6f68]">
                Validating the query...
              </div>
            ) : null}

            {queryMeaning || streamedEnhancedPrompt ? (
              <section className="rounded-lg border border-[#eeeeec] p-4">
                <h2 className="text-base font-semibold">Query meaning</h2>
                {queryMeaning ? (
                  <p className="mt-3 text-sm leading-6 text-[#5f5f5a]">
                    {queryMeaning.conciseSummary}
                  </p>
                ) : null}
                <div className="mt-4 rounded-lg border border-[#eeeeec] bg-[#fafafa] p-3">
                  <p className="text-sm font-medium text-[#272724]">
                    Enhanced prompt
                  </p>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[#5f5f5a]">
                    {streamedEnhancedPrompt ||
                      queryMeaning?.enhancedPrompt}
                  </p>
                </div>
                {queryMeaning ? (
                  <dl className="mt-4 grid gap-3 text-sm">
                    <div>
                      <dt className="font-medium text-[#272724]">Intent</dt>
                      <dd className="mt-1 text-[#5f5f5a]">
                        {queryMeaning.intent}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-medium text-[#272724]">
                        Requested outcome
                      </dt>
                      <dd className="mt-1 text-[#5f5f5a]">
                        {queryMeaning.requestedOutcome}
                      </dd>
                    </div>
                  </dl>
                ) : null}
              </section>
            ) : queryValidation?.isValid && isLive ? (
              <div className="rounded-lg border border-dashed border-[#d8d8d4] p-4 text-sm text-[#6f6f68]">
                Extracting query meaning...
              </div>
            ) : null}

            {sections.length > 0 ? (
              sections.map((section) => (
                <section className="rounded-lg border border-[#eeeeec] p-4" key={section.title}>
                  <h2 className="text-base font-semibold">{section.title}</h2>
                  <ul className="mt-3 grid list-disc gap-2 pl-5 text-sm leading-6 text-[#5f5f5a]">
                    {section.items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </section>
              ))
            ) : (
              <div className="rounded-lg border border-dashed border-[#d8d8d4] p-6 text-sm text-[#6f6f68]">
                {isLive
                  ? "Waiting for query processing to finish..."
                  : "No generated plan sections were produced for this request."}
              </div>
            )}

            {streamError ? (
              <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
                {streamError}
              </p>
            ) : null}
          </CardContent>
        </Card>
      </div>

        <Card className="h-fit rounded-lg bg-white">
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
            {effectiveJobId ? (
              <div>
                <dt className="text-xs font-medium uppercase text-[#898989]">
                  Job ID
                </dt>
                <dd className="mt-1 break-all font-mono text-xs">
                  {effectiveJobId}
                </dd>
              </div>
            ) : null}
            {workerId ? (
              <div>
                <dt className="text-xs font-medium uppercase text-[#898989]">
                  Worker
                </dt>
                <dd className="mt-1 break-all font-mono text-xs">
                  {workerId}
                </dd>
              </div>
            ) : null}
          </dl>
          {status === "completed" && queryValidation?.isValid !== false ? (
            <div className="mt-6 grid gap-2">
              <Button
                className="bg-[#ff4b0a] text-white hover:bg-[#e64205]"
                disabled={isApproving}
                onClick={approvePlan}
                type="button"
              >
                <HammerIcon className="size-4" aria-hidden="true" />
                {isApproving ? "Starting..." : "Approve and build"}
              </Button>
              {approvalError ? (
                <p className="text-sm font-medium text-red-600">
                  {approvalError}
                </p>
              ) : null}
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
