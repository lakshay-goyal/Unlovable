'use client';

import { buildModeLabels, defaultPromptDraft, techStackLabels } from '@repo/config';
import { useAuthStatus } from '@repo/state-management';
import { unlovableLandingConfig } from '@repo/ui-web/config/unlovable-landing-config';
import {
  ArrowRightIcon,
  BlocksIcon,
  ChevronDownIcon,
  GlobeIcon,
  HammerIcon,
  ListChecksIcon,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

import type { BuildMode, LandingDraft, TechStack } from '@repo/types';

import {
  clearStoredLandingDraft,
  readStoredLandingDraft,
  writeStoredLandingDraft,
} from '../utils/landing-draft-storage';

import { fetchBackend } from '@/shared/api/backend-api';

const { colors, hero } = unlovableLandingConfig;

interface CreatePlanResponse {
  success?: boolean;
  data?: {
    plan?: {
      id?: string;
    };
    codeGeneration?: {
      id?: string;
      jobId?: string | null;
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
}

function logPlanClient(stage: string, fields: Record<string, unknown> = {}) {
  console.info('[plan-generation]', {
    stage,
    timestamp: new Date().toISOString(),
    ...fields,
  });
}

export const HeroPromptForm = () => {
  const router = useRouter();
  const authStatus = useAuthStatus();
  const [draft, setDraft] = useState<LandingDraft>(defaultPromptDraft);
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

  const updateDraft = useCallback((nextDraft: Partial<LandingDraft>) => {
    setDraft((currentDraft) => {
      return {
        ...currentDraft,
        ...nextDraft,
      };
    });
  }, []);

  const handlePromptChange = useCallback(
    (event: React.ChangeEvent<HTMLTextAreaElement>) => {
      updateDraft({ prompt: event.target.value });
    },
    [updateDraft]
  );

  const handleTechStackChange = useCallback(
    (event: React.ChangeEvent<HTMLSelectElement>) => {
      updateDraft({ techStack: event.target.value as TechStack });
    },
    [updateDraft]
  );

  const handleModeChange = useCallback(
    (event: React.ChangeEvent<HTMLSelectElement>) => {
      updateDraft({ mode: event.target.value as BuildMode });
    },
    [updateDraft]
  );

  const handleSubmit = useCallback(
    async (event: React.SyntheticEvent<HTMLFormElement>) => {
      event.preventDefault();
      setErrorMessage(null);
      logPlanClient('web.submit.start');

      const nextDraft = {
        ...draft,
        prompt: draft.prompt.trim(),
      };

      if (!nextDraft.prompt) {
        logPlanClient('web.submit.validation_failed', {
          reason: 'empty_prompt',
        });
        setErrorMessage('Enter what you want to build.');
        return;
      }

      writeStoredLandingDraft(nextDraft);

      if (authStatus === 'pending') {
        logPlanClient('web.submit.auth_pending');
        setErrorMessage('Checking your session. Try again in a moment.');
        return;
      }

      if (authStatus !== 'authenticated') {
        logPlanClient('web.submit.unauthenticated');
        router.push('/signup');
        return;
      }

      setIsSubmitting(true);
      logPlanClient('web.submit.request', {
        techStack: nextDraft.techStack,
        mode: nextDraft.mode,
      });

      const response = await fetchBackend('/api/plans', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(nextDraft),
      });
      const payload = (await response.json().catch(() => {
        return {};
      })) as CreatePlanResponse;

      setIsSubmitting(false);
      logPlanClient('web.submit.response', {
        status: response.status,
        ok: response.ok,
        jobId: payload.data?.jobId,
        planId: payload.data?.plan?.id ?? payload.data?.planId,
      });

      if (response.status === 401) {
        logPlanClient('web.submit.unauthorized_response');
        router.push('/signup');
        return;
      }

      // Build mode skips plan generation on the backend and queues code
      // generation directly, so jump straight to the playground codegen stream.
      if (nextDraft.mode === 'build') {
        const codeGenId = payload.data?.codeGeneration?.id;
        const buildJobId = payload.data?.jobId ?? payload.data?.codeGeneration?.jobId ?? null;
        const buildStream = payload.data?.stream;

        if (!response.ok || !codeGenId) {
          logPlanClient('web.submit.failed', {
            status: response.status,
            error: payload.error ?? payload.message ?? 'Missing code generation id',
          });
          setErrorMessage(payload.error ?? payload.message ?? 'Unable to start code generation.');
          return;
        }

        if (buildJobId && buildStream?.url) {
          sessionStorage.setItem(
            `codegen-stream:${buildJobId}`,
            JSON.stringify({
              url: buildStream.url,
              token: buildStream.token,
              expiresAt: buildStream.expiresAt,
            })
          );
        }

        clearStoredLandingDraft();
        logPlanClient('web.submit.navigate.build', { jobId: buildJobId, codeGenId });

        const playgroundUrl = new URL('/playground', window.location.origin);
        playgroundUrl.searchParams.set('id', codeGenId);

        if (buildJobId) {
          playgroundUrl.searchParams.set('jobId', buildJobId);
        }

        // Forward tech stack so the playground SSR renders the matching starter
        // template immediately (the codegen record is still empty at this point).
        playgroundUrl.searchParams.set('stack', nextDraft.techStack);

        router.push(`${playgroundUrl.pathname}${playgroundUrl.search}`);
        return;
      }

      const planId = payload.data?.plan?.id;
      const jobId = payload.data?.jobId;
      const stream = payload.data?.stream;

      if (!response.ok || !planId) {
        logPlanClient('web.submit.failed', {
          status: response.status,
          error: payload.error ?? payload.message ?? 'Missing plan id',
        });
        setErrorMessage(payload.error ?? payload.message ?? 'Unable to create your plan.');
        return;
      }

      if (jobId && stream?.url) {
        logPlanClient('web.stream.store', {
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
          })
        );
      }

      clearStoredLandingDraft();
      logPlanClient('web.submit.navigate', {
        jobId,
        planId,
      });
      const planUrl = new URL('/plan', window.location.origin);
      planUrl.searchParams.set('id', planId);

      if (jobId) {
        planUrl.searchParams.set('jobId', jobId);
      }

      router.push(`${planUrl.pathname}${planUrl.search}`);
    },
    [authStatus, draft, router]
  );

  const handleFormSubmit = useCallback(
    (event: React.SyntheticEvent<HTMLFormElement>): void => {
      void handleSubmit(event);
    },
    [handleSubmit]
  );

  return (
    <form
      className="mt-10 w-[min(680px,calc(100vw-32px))] rounded-[19px] border border-[#e5e5e3] bg-white p-2 text-left shadow-[0_22px_55px_rgba(36,36,36,0.12)]"
      onSubmit={handleFormSubmit}
      style={{ boxShadow: colors.shadow }}
    >
      <div className="flex min-h-[74px] items-start gap-3 border-b border-[#eeeeec] px-3 py-3">
        <GlobeIcon className="mt-1 size-4 shrink-0 text-[#b8b8b8]" aria-hidden="true" />
        <label className="sr-only" htmlFor="landing-prompt">
          Prompt
        </label>
        <textarea
          className="min-h-12 flex-1 resize-none bg-transparent text-[16px] leading-6 text-[#252525] outline-none placeholder:text-[#a0a0a0]"
          id="landing-prompt"
          name="prompt"
          onChange={handlePromptChange}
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
              className="h-9 w-full appearance-none rounded-[10px] border-0 bg-[#f1f1ef] py-0 pr-8 pl-9 text-sm font-medium text-[#252525] transition-colors outline-none hover:bg-[#ebebe8] focus-visible:ring-2 focus-visible:ring-[#ff4b0a]/25"
              id="landing-tech-stack"
              name="techStack"
              onChange={handleTechStackChange}
              value={draft.techStack}
            >
              {Object.entries(techStackLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <BlocksIcon
              className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-[#ff4b0a]"
              aria-hidden="true"
            />
            <ChevronDownIcon
              className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-[#898989]"
              aria-hidden="true"
            />
          </div>
          <label className="sr-only" htmlFor="landing-build-mode">
            Build mode
          </label>
          <div className="relative min-w-[118px]">
            <select
              className="h-9 w-full appearance-none rounded-[10px] border-0 bg-[#f1f1ef] py-0 pr-8 pl-9 text-sm font-medium text-[#252525] transition-colors outline-none hover:bg-[#ebebe8] focus-visible:ring-2 focus-visible:ring-[#ff4b0a]/25"
              id="landing-build-mode"
              name="mode"
              onChange={handleModeChange}
              value={draft.mode}
            >
              {Object.entries(buildModeLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            {draft.mode === 'plan' ? (
              <ListChecksIcon
                className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-[#ff4b0a]"
                aria-hidden="true"
              />
            ) : (
              <HammerIcon
                className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-[#ff4b0a]"
                aria-hidden="true"
              />
            )}
            <ChevronDownIcon
              className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-[#898989]"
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
        <p className="px-3 pt-2 pb-1 text-sm text-red-600" aria-live="polite">
          {errorMessage}
        </p>
      ) : null}
    </form>
  );
};
