"use client";

import { type FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRightIcon,
  BlocksIcon,
  ChevronDownIcon,
  GlobeIcon,
  HammerIcon,
  ListChecksIcon,
} from "lucide-react";

import { unlovableLandingConfig } from "@repo/ui-web/config/unlovable-landing-config";
import { useAuthStatus } from "@repo/state-management";

import {
  buildModeLabels,
  defaultLandingDraft,
  techStackLabels,
  type BuildMode,
  type LandingDraft,
  type TechStack,
} from "../types/landing-draft";
import {
  clearStoredLandingDraft,
  readStoredLandingDraft,
  writeStoredLandingDraft,
} from "../utils/landing-draft-storage";
import { fetchBackend } from "@/shared/api/backend-api";

const { colors, hero } = unlovableLandingConfig;

type CreatePlanResponse = {
  success?: boolean;
  data?: {
    plan?: {
      id?: string;
    };
    jobId?: string;
    planId?: string;
    stream?: {
      url?: string;
      token?: string;
      expiresAt?: string;
    };
  };
  error?: string;
  message?: string;
};

function logPlanClient(stage: string, fields: Record<string, unknown> = {}) {
  console.info("[plan-generation]", {
    stage,
    timestamp: new Date().toISOString(),
    ...fields,
  });
}

export function HeroPromptForm() {
  const router = useRouter();
  const authStatus = useAuthStatus();
  const [draft, setDraft] = useState<LandingDraft>(defaultLandingDraft);
  const [hasRestoredDraft, setHasRestoredDraft] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    setDraft(readStoredLandingDraft());
    setHasRestoredDraft(true);
  }, []);

  useEffect(() => {
    if (!hasRestoredDraft) {
      return;
    }

    writeStoredLandingDraft(draft);
  }, [draft, hasRestoredDraft]);

  function updateDraft(nextDraft: Partial<LandingDraft>) {
    setDraft((currentDraft) => ({
      ...currentDraft,
      ...nextDraft,
    }));
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    logPlanClient("web.submit.start");

    const nextDraft = {
      ...draft,
      prompt: draft.prompt.trim(),
    };

    if (!nextDraft.prompt) {
      logPlanClient("web.submit.validation_failed", {
        reason: "empty_prompt",
      });
      setErrorMessage("Enter what you want to build.");
      return;
    }

    writeStoredLandingDraft(nextDraft);

    if (authStatus === "pending") {
      logPlanClient("web.submit.auth_pending");
      setErrorMessage("Checking your session. Try again in a moment.");
      return;
    }

    if (authStatus !== "authenticated") {
      logPlanClient("web.submit.unauthenticated");
      router.push("/signup");
      return;
    }

    setIsSubmitting(true);
    logPlanClient("web.submit.request", {
      techStack: nextDraft.techStack,
      mode: nextDraft.mode,
    });

    const response = await fetchBackend("/api/plans", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(nextDraft),
    });
    const payload = (await response
      .json()
      .catch(() => ({}))) as CreatePlanResponse;

    setIsSubmitting(false);
    logPlanClient("web.submit.response", {
      status: response.status,
      ok: response.ok,
      jobId: payload.data?.jobId,
      planId: payload.data?.plan?.id ?? payload.data?.planId,
    });

    if (response.status === 401) {
      logPlanClient("web.submit.unauthorized_response");
      router.push("/signup");
      return;
    }

    const planId = payload.data?.plan?.id;
    const jobId = payload.data?.jobId;
    const stream = payload.data?.stream;

    if (!response.ok || !planId) {
      logPlanClient("web.submit.failed", {
        status: response.status,
        error: payload.error ?? payload.message ?? "Missing plan id",
      });
      setErrorMessage(
        payload.error ?? payload.message ?? "Unable to create your plan.",
      );
      return;
    }

    if (jobId && stream?.url) {
      logPlanClient("web.stream.store", {
        jobId,
        planId,
        expiresAt: stream.expiresAt,
      });
      sessionStorage.setItem(
        `plan-stream:${jobId}`,
        JSON.stringify({
          url: stream.url,
          token: stream.token,
          expiresAt: stream.expiresAt,
        }),
      );
    }

    clearStoredLandingDraft();
    logPlanClient("web.submit.navigate", {
      jobId,
      planId,
    });
    const planUrl = new URL("/plan", window.location.origin);
    planUrl.searchParams.set("id", planId);

    if (jobId) {
      planUrl.searchParams.set("jobId", jobId);
    }

    router.push(`${planUrl.pathname}${planUrl.search}`);
  }

  return (
    <form
      className="mt-10 w-[min(680px,calc(100vw-32px))] rounded-[19px] border border-[#e5e5e3] bg-white p-2 text-left shadow-[0_22px_55px_rgba(36,36,36,0.12)]"
      onSubmit={onSubmit}
      style={{ boxShadow: colors.shadow }}
    >
      <div className="flex min-h-[74px] items-start gap-3 border-b border-[#eeeeec] px-3 py-3">
        <GlobeIcon
          className="mt-1 size-4 shrink-0 text-[#b8b8b8]"
          aria-hidden="true"
        />
        <label className="sr-only" htmlFor="landing-prompt">
          Prompt
        </label>
        <textarea
          className="min-h-12 flex-1 resize-none bg-transparent text-[16px] leading-6 text-[#252525] outline-none placeholder:text-[#a0a0a0]"
          id="landing-prompt"
          name="prompt"
          onChange={(event) => updateDraft({ prompt: event.target.value })}
          placeholder={hero.inputPlaceholder}
          rows={2}
          value={draft.prompt}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 pt-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <div className="relative min-w-[142px] flex-1 sm:flex-none">
            <select
              aria-label="Tech stack"
              className="h-9 w-full appearance-none rounded-[10px] border-0 bg-[#f1f1ef] py-0 pl-9 pr-8 text-sm font-medium text-[#252525] outline-none transition-colors hover:bg-[#ebebe8] focus-visible:ring-2 focus-visible:ring-[#ff4b0a]/25"
              id="landing-tech-stack"
              name="techStack"
              onChange={(event) =>
                updateDraft({ techStack: event.target.value as TechStack })
              }
              value={draft.techStack}
            >
              {Object.entries(techStackLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <BlocksIcon
              className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-[#ff4b0a]"
              aria-hidden="true"
            />
            <ChevronDownIcon
              className="pointer-events-none absolute right-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[#898989]"
              aria-hidden="true"
            />
          </div>
          <label className="sr-only" htmlFor="landing-build-mode">
            Build mode
          </label>
          <div className="relative min-w-[118px]">
            <select
              className="h-9 w-full appearance-none rounded-[10px] border-0 bg-[#f1f1ef] py-0 pl-9 pr-8 text-sm font-medium text-[#252525] outline-none transition-colors hover:bg-[#ebebe8] focus-visible:ring-2 focus-visible:ring-[#ff4b0a]/25"
              id="landing-build-mode"
              name="mode"
              onChange={(event) =>
                updateDraft({ mode: event.target.value as BuildMode })
              }
              value={draft.mode}
            >
              {Object.entries(buildModeLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            {draft.mode === "plan" ? (
              <ListChecksIcon
                className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-[#ff4b0a]"
                aria-hidden="true"
              />
            ) : (
              <HammerIcon
                className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-[#ff4b0a]"
                aria-hidden="true"
              />
            )}
            <ChevronDownIcon
              className="pointer-events-none absolute right-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[#898989]"
              aria-hidden="true"
            />
          </div>
        </div>
        <button
          aria-label="Create plan"
          className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-[#ff4b0a] text-white shadow-sm transition-colors hover:bg-[#e64205] disabled:cursor-not-allowed disabled:opacity-60"
          disabled={isSubmitting}
          type="submit"
        >
          <ArrowRightIcon className="size-5" aria-hidden="true" />
        </button>
      </div>
      {errorMessage ? (
        <p className="px-3 pb-1 pt-2 text-sm text-red-600" aria-live="polite">
          {errorMessage}
        </p>
      ) : null}
    </form>
  );
}
