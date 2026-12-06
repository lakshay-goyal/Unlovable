'use client';

import {
  ArrowUpIcon,
  AtomIcon,
  HammerIcon,
  LayersIcon,
  ListChecksIcon,
  LoaderCircleIcon,
  SmartphoneIcon,
  SparklesIcon,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef } from 'react';

import { useAuthStatus, usePromptDraftStore } from '@repo/client-state';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectItemText,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@repo/ui-web/components/primitives/select';
import { unlovableLandingConfig } from '@repo/ui-web/config/unlovable-landing-config';
import { buildModeLabels, techStackLabels } from '@repo/utils/constants';

import type { BuildMode, TechStack } from '@repo/shared-types';
import type { CreatePlanResponse } from '@repo/shared-types/web/features/landing/components/hero/hero-prompt-form';

import { fetchBackend } from '@/shared/api/backend-api';
import { writePlanStreamSession } from '@/shared/stream/plan-stream-session';

const { hero } = unlovableLandingConfig;

const chipToneClassNames = [
  { dot: 'bg-sun', hover: 'hover:border-sun/60 hover:bg-sun-soft' },
  { dot: 'bg-lilac', hover: 'hover:border-lilac/50 hover:bg-lilac-soft' },
  { dot: 'bg-sage', hover: 'hover:border-sage/50 hover:bg-sage-soft' },
  { dot: 'bg-sky', hover: 'hover:border-sky/50 hover:bg-sky-soft' },
] as const;

const techStackOptions: Record<
  TechStack,
  { description: string; Icon: typeof LayersIcon; tileClassName: string }
> = {
  nextjs: {
    description: 'Full-stack React with routing',
    Icon: LayersIcon,
    tileClassName: 'bg-ink text-paper',
  },
  reactjs: {
    description: 'Single-page app on Vite',
    Icon: AtomIcon,
    tileClassName: 'bg-sky-soft text-sky-deep',
  },
  'react-native': {
    description: 'Mobile app with Expo',
    Icon: SmartphoneIcon,
    tileClassName: 'bg-lilac-soft text-lilac-deep',
  },
};

const buildModeOptions: Record<
  BuildMode,
  { Icon: typeof LayersIcon; activeIconClassName: string }
> = {
  plan: { Icon: ListChecksIcon, activeIconClassName: 'text-sage-deep' },
  build: { Icon: HammerIcon, activeIconClassName: 'text-coral' },
};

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
    (value: string) => {
      setTechStack(value as TechStack);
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

  const hasPrompt = prompt.trim().length > 0;
  const selectedStack = techStackOptions[techStack];

  return (
    <div className="mt-10 flex w-[min(880px,calc(100vw-32px))] flex-col items-center">
      <form
        className="glass shadow-lift focus-within:border-coral/30 w-full max-w-[720px] rounded-[18px] bg-[rgb(255_253_249/0.86)] text-left transition-[box-shadow,border-color] duration-300 focus-within:shadow-[var(--shadow-glow),var(--shadow-lift)]"
        onSubmit={handleFormSubmit}
      >
        <label className="sr-only" htmlFor="landing-prompt">
          Prompt
        </label>
        <textarea
          className="text-ink placeholder:text-ink-faint block min-h-[104px] w-full resize-none bg-transparent px-5 pt-4.5 pb-2 text-[16px] leading-7 outline-none sm:min-h-[116px] sm:text-[17px]"
          id="landing-prompt"
          name="prompt"
          onChange={handlePromptChange}
          placeholder={hero.inputPlaceholder}
          ref={promptRef}
          rows={3}
          value={prompt}
        />
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 pt-1 pb-3">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <Select name="techStack" onValueChange={handleTechStackChange} value={techStack}>
              <SelectTrigger
                aria-label="Tech stack"
                className="min-w-[148px]"
                id="landing-tech-stack"
              >
                <span
                  aria-hidden="true"
                  className={`flex size-6 items-center justify-center rounded-[7px] ${selectedStack.tileClassName}`}
                >
                  <selectedStack.Icon className="size-3.5" />
                </span>
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="start" className="w-[260px]">
                <SelectGroup>
                  <SelectLabel>Tech stack</SelectLabel>
                  {(Object.keys(techStackLabels) as TechStack[]).map((value) => {
                    const { Icon, description, tileClassName } = techStackOptions[value];

                    return (
                      <SelectItem key={value} value={value}>
                        <span
                          className={`flex size-6 shrink-0 items-center justify-center rounded-[7px] ${tileClassName}`}
                        >
                          <Icon className="size-3.5" aria-hidden="true" />
                        </span>
                        <span className="flex min-w-0 flex-col">
                          <SelectItemText>{techStackLabels[value]}</SelectItemText>
                          <span className="text-ink-faint text-xs">{description}</span>
                        </span>
                      </SelectItem>
                    );
                  })}
                </SelectGroup>
              </SelectContent>
            </Select>
            <fieldset className="bg-cream-deep/80 relative grid h-9 grid-cols-2 rounded-[10px] p-[3px]">
              <legend className="sr-only">Build mode</legend>
              <span
                aria-hidden="true"
                className={`bg-paper pointer-events-none absolute inset-y-[3px] left-[3px] w-[calc(50%-3px)] rounded-[7px] shadow-[0_1px_2px_rgb(43_36_32/0.08),0_2px_6px_-2px_rgb(43_36_32/0.12)] transition-transform duration-300 ease-[cubic-bezier(0.34,1.4,0.64,1)] ${mode === 'build' ? 'translate-x-full' : 'translate-x-0'}`}
              />
              {(Object.keys(buildModeLabels) as BuildMode[]).map((value) => {
                const isActive = mode === value;
                const { Icon, activeIconClassName } = buildModeOptions[value];

                return (
                  <label
                    className="relative cursor-pointer"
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
                      className={`peer-focus-visible:shadow-glow flex h-full items-center justify-center gap-1.5 rounded-[7px] px-3.5 text-sm font-medium transition-colors duration-200 ${isActive ? 'text-ink' : 'text-ink-soft hover:text-ink'}`}
                    >
                      <Icon
                        className={`size-4 transition-colors duration-200 ${isActive ? activeIconClassName : ''}`}
                        aria-hidden="true"
                      />
                      {buildModeLabels[value]}
                    </span>
                  </label>
                );
              })}
            </fieldset>
          </div>
          <button
            aria-label={mode === 'build' ? 'Start building' : 'Create plan'}
            className={`focus-visible:shadow-glow flex size-9 shrink-0 items-center justify-center rounded-[10px] transition-all duration-200 outline-none disabled:cursor-not-allowed ${
              hasPrompt || isSubmitting
                ? 'bg-coral hover:bg-coral-deep text-white shadow-[0_6px_16px_-6px_var(--color-coral)] hover:-translate-y-px active:translate-y-0'
                : 'bg-ink/[0.07] text-ink-faint hover:bg-ink/10'
            }`}
            disabled={isSubmitting}
            type="submit"
          >
            {isSubmitting ? (
              <LoaderCircleIcon className="size-4.5 animate-spin" aria-hidden="true" />
            ) : (
              <ArrowUpIcon className="size-4.5" aria-hidden="true" strokeWidth={2.5} />
            )}
          </button>
        </div>
        {errorMessage ? (
          <p
            className="bg-coral-soft text-coral-deep mx-3 mb-3 rounded-[10px] px-3.5 py-2 text-sm font-medium"
            aria-live="polite"
          >
            {errorMessage}
          </p>
        ) : null}
      </form>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-1.5">
        <span className="text-ink-soft inline-flex h-8 items-center gap-1.5 rounded-[9px] bg-[rgb(255_253_249/0.6)] px-2.5 text-[13px] font-medium backdrop-blur-md">
          <SparklesIcon className="text-coral size-3.5" aria-hidden="true" />
          {hero.examplePromptsLabel}
        </span>
        {hero.examplePrompts.map((example, index) => {
          const tone =
            chipToneClassNames[index % chipToneClassNames.length] ?? chipToneClassNames[0];

          return (
            <button
              className={`border-line/80 text-ink focus-visible:shadow-glow inline-flex h-8 items-center gap-2 rounded-[9px] border bg-[rgb(255_253_249/0.9)] px-3 text-[13px] font-medium shadow-[0_1px_2px_rgb(43_36_32/0.05)] backdrop-blur-md transition-colors duration-200 outline-none ${tone.hover}`}
              key={example.label}
              data-prompt={example.prompt}
              onClick={handleExamplePromptClick}
              type="button"
            >
              <span className={`size-1.5 rounded-full ${tone.dot}`} aria-hidden="true" />
              {example.label}
            </button>
          );
        })}
      </div>
    </div>
  );
};
