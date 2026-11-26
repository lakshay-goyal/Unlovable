'use client';

import { buildModeLabels, defaultPromptDraft, techStackLabels } from '@repo/config';
import { useAuthStatus } from '@repo/state-management';
import { unlovableLandingConfig } from '@repo/ui-web/config/unlovable-landing-config';
import {
  ArrowUpIcon,
  BlocksIcon,
  ChevronDownIcon,
  HammerIcon,
  ListChecksIcon,
  LoaderCircleIcon,
  SparklesIcon,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { BuildMode, LandingDraft, TechStack } from '@repo/types';

import {
  clearStoredLandingDraft,
  readStoredLandingDraft,
  writeStoredLandingDraft,
} from '../utils/landing-draft-storage';

import { fetchBackend } from '@/shared/api/backend-api';

const { hero } = unlovableLandingConfig;

const chipToneClassNames = [
  'hover:bg-sun-soft hover:text-ink',
  'hover:bg-lilac-soft hover:text-lilac-deep',
  'hover:bg-sage-soft hover:text-sage-deep',
  'hover:bg-sky-soft hover:text-sky-deep',
] as const;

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
  const promptRef = useRef<HTMLTextAreaElement>(null);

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
    (event: React.ChangeEvent<HTMLInputElement>) => {
      updateDraft({ mode: event.target.value as BuildMode });
    },
    [updateDraft]
  );

  const handleExamplePromptClick = useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) => {
      const prompt = event.currentTarget.dataset.prompt ?? '';
      updateDraft({ prompt });
      setErrorMessage(null);

      const textarea = promptRef.current;

      if (textarea) {
        textarea.focus();
        requestAnimationFrame(() => {
          textarea.setSelectionRange(prompt.length, prompt.length);
        });
      }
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
    <div className="mt-10 flex w-[min(880px,calc(100vw-32px))] flex-col items-center">
      <form
        className="glass shadow-lift w-full max-w-[720px] rounded-[24px] p-2 text-left transition-shadow duration-300 focus-within:shadow-[var(--shadow-glow),var(--shadow-lift)]"
        onSubmit={handleFormSubmit}
      >
        <div className="bg-paper/80 rounded-[18px] px-4 pt-4 pb-2 sm:px-5">
          <label className="sr-only" htmlFor="landing-prompt">
            Prompt
          </label>
          <textarea
            className="text-ink placeholder:text-ink-faint block min-h-[96px] w-full resize-none bg-transparent text-[17px] leading-7 outline-none sm:min-h-[112px]"
            id="landing-prompt"
            name="prompt"
            onChange={handlePromptChange}
            placeholder={hero.inputPlaceholder}
            ref={promptRef}
            rows={3}
            value={draft.prompt}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 px-1.5 pt-2 pb-0.5">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <div className="relative min-w-[148px] flex-1 sm:flex-none">
              <select
                aria-label="Tech stack"
                className="border-line bg-paper text-ink hover:bg-cream-deep focus-visible:shadow-glow h-10 w-full cursor-pointer appearance-none rounded-full border py-0 pr-9 pl-9 text-sm font-medium transition-colors outline-none"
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
                className="text-lilac-deep pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2"
                aria-hidden="true"
              />
              <ChevronDownIcon
                className="text-ink-faint pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2"
                aria-hidden="true"
              />
            </div>
            <fieldset className="border-line bg-cream-deep/70 flex h-10 items-center rounded-full border p-1">
              <legend className="sr-only">Build mode</legend>
              {Object.entries(buildModeLabels).map(([value, label]) => {
                const isActive = draft.mode === value;

                return (
                  <label
                    className="cursor-pointer"
                    htmlFor={`landing-build-mode-${value}`}
                    key={value}
                  >
                    <input
                      checked={isActive}
                      className="peer sr-only"
                      id={`landing-build-mode-${value}`}
                      name="mode"
                      onChange={handleModeChange}
                      type="radio"
                      value={value}
                    />
                    <span
                      className={
                        isActive
                          ? 'bg-paper text-ink shadow-soft peer-focus-visible:shadow-glow flex h-8 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium transition-all'
                          : 'text-ink-soft hover:text-ink peer-focus-visible:shadow-glow flex h-8 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium transition-all'
                      }
                    >
                      {value === 'plan' ? (
                        <ListChecksIcon
                          className={isActive ? 'text-sage-deep size-4' : 'size-4'}
                          aria-hidden="true"
                        />
                      ) : (
                        <HammerIcon
                          className={isActive ? 'text-coral size-4' : 'size-4'}
                          aria-hidden="true"
                        />
                      )}
                      {label}
                    </span>
                  </label>
                );
              })}
            </fieldset>
          </div>
          <button
            aria-label="Create plan"
            className="bg-coral hover:bg-coral-deep focus-visible:shadow-glow flex size-11 shrink-0 items-center justify-center rounded-full text-white shadow-[0_8px_20px_-6px_var(--color-coral)] transition-all outline-none hover:-translate-y-0.5 active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0"
            disabled={isSubmitting}
            type="submit"
          >
            {isSubmitting ? (
              <LoaderCircleIcon className="size-5 animate-spin" aria-hidden="true" />
            ) : (
              <ArrowUpIcon className="size-5" aria-hidden="true" strokeWidth={2.5} />
            )}
          </button>
        </div>
        {errorMessage ? (
          <p
            className="bg-coral-soft text-ink mx-1.5 mt-2 mb-0.5 rounded-2xl px-3.5 py-2 text-sm font-medium"
            aria-live="polite"
          >
            {errorMessage}
          </p>
        ) : null}
      </form>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
        <span className="bg-paper/60 text-ink-soft inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[13px] font-medium backdrop-blur-md">
          <SparklesIcon className="text-coral size-3.5" aria-hidden="true" />
          {hero.examplePromptsLabel}
        </span>
        {hero.examplePrompts.map((example, index) => (
          <button
            className={`bg-paper/80 text-ink shadow-soft focus-visible:shadow-glow rounded-full border border-white/70 px-3.5 py-1.5 text-[13px] font-medium backdrop-blur-md transition-all outline-none hover:-translate-y-0.5 ${chipToneClassNames[index % chipToneClassNames.length]}`}
            key={example.label}
            data-prompt={example.prompt}
            onClick={handleExamplePromptClick}
            type="button"
          >
            {example.label}
          </button>
        ))}
      </div>
    </div>
  );
};
