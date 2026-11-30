'use client';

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
import { useCallback, useEffect, useRef } from 'react';

import { useAuthStatus, usePromptDraftStore } from '@repo/client-state';
import { unlovableLandingConfig } from '@repo/ui-web/config/unlovable-landing-config';
import { buildModeLabels, techStackLabels } from '@repo/utils/constants';

import type { BuildMode, TechStack } from '@repo/shared-types';
import type { CreatePlanResponse } from '@repo/shared-types/web/features/landing/components/hero/hero-prompt-form';

import { fetchBackend } from '@/shared/api/backend-api';
import { writePlanStreamSession } from '@/shared/stream/plan-stream-session';

const { hero } = unlovableLandingConfig;

const chipToneClassNames = [
  'hover:bg-sun-soft hover:text-ink',
  'hover:bg-lilac-soft hover:text-lilac-deep',
  'hover:bg-sage-soft hover:text-sage-deep',
  'hover:bg-sky-soft hover:text-sky-deep',
] as const;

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
  const prompt = usePromptDraftStore((state) => state.prompt);
  const techStack = usePromptDraftStore((state) => state.techStack);
  const mode = usePromptDraftStore((state) => state.mode);
  const isSubmitting = usePromptDraftStore((state) => state.isSubmitting);
  const errorMessage = usePromptDraftStore((state) => state.errorMessage);
  const setPrompt = usePromptDraftStore((state) => state.setPrompt);
  const setTechStack = usePromptDraftStore((state) => state.setTechStack);
  const setMode = usePromptDraftStore((state) => state.setMode);
  const setSubmitting = usePromptDraftStore((state) => state.setSubmitting);
  const setErrorMessage = usePromptDraftStore((state) => state.setErrorMessage);
  const resetDraft = usePromptDraftStore((state) => state.resetDraft);
  const promptRef = useRef<HTMLTextAreaElement>(null);

  // The store skips hydration so SSR and the first client render match; restore the
  // saved draft once mounted. A stale error from an earlier visit is not restored.
  useEffect(() => {
    usePromptDraftStore.getState().setErrorMessage(null);
    void usePromptDraftStore.persist.rehydrate();
  }, []);

  const handlePromptChange = useCallback(
    (event: React.ChangeEvent<HTMLTextAreaElement>) => {
      setPrompt(event.target.value);
    },
    [setPrompt]
  );

  const handleTechStackChange = useCallback(
    (event: React.ChangeEvent<HTMLSelectElement>) => {
      setTechStack(event.target.value as TechStack);
    },
    [setTechStack]
  );

  const handleModeChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      setMode(event.target.value as BuildMode);
    },
    [setMode]
  );

  const handleExamplePromptClick = useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) => {
      const examplePrompt = event.currentTarget.dataset.prompt ?? '';
      setPrompt(examplePrompt);
      setErrorMessage(null);

      const textarea = promptRef.current;

      if (textarea) {
        textarea.focus();
        requestAnimationFrame(() => {
          textarea.setSelectionRange(examplePrompt.length, examplePrompt.length);
        });
      }
    },
    [setErrorMessage, setPrompt]
  );

  const handleSubmit = useCallback(
    async (event: React.SyntheticEvent<HTMLFormElement>) => {
      event.preventDefault();
      setErrorMessage(null);
      logPlanClient('web.submit.start');

      if (isSubmitting) {
        return;
      }

      const nextDraft = {
        prompt: prompt.trim(),
        techStack,
        mode,
      };

      if (!nextDraft.prompt) {
        logPlanClient('web.submit.validation_failed', {
          reason: 'empty_prompt',
        });
        setErrorMessage('Enter what you want to build.');
        return;
      }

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

      setSubmitting(true);
      logPlanClient('web.submit.request', {
        techStack: nextDraft.techStack,
        mode: nextDraft.mode,
      });

      let response: Response;
      let payload: CreatePlanResponse;

      try {
        response = await fetchBackend('/api/plans', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(nextDraft),
        });
        payload = (await response.json().catch(() => {
          return {};
        })) as CreatePlanResponse;
      } catch (error) {
        logPlanClient('web.submit.network_error', {
          error: error instanceof Error ? error.message : String(error),
        });
        setErrorMessage('Unable to reach the server. Check your connection and try again.');
        return;
      } finally {
        setSubmitting(false);
      }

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

        if (!response.ok || !codeGenId) {
          logPlanClient('web.submit.failed', {
            status: response.status,
            error: payload.error ?? payload.message ?? 'Missing code generation id',
          });
          setErrorMessage(payload.error ?? payload.message ?? 'Unable to start code generation.');
          return;
        }

        resetDraft();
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
        writePlanStreamSession(jobId, stream);
      }

      resetDraft();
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
    [
      authStatus,
      isSubmitting,
      mode,
      prompt,
      resetDraft,
      router,
      setErrorMessage,
      setSubmitting,
      techStack,
    ]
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
            value={prompt}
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
                value={techStack}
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
                const isActive = mode === value;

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
