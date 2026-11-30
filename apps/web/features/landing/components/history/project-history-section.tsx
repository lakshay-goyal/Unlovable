'use client';

import { ArrowRightIcon } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

import {
  formatPlanDate,
  getBuildModeLabel,
  getPlanStatusShortLabel,
  getTechStackLabel,
} from '@repo/generation-display-formatters';
import { Skeleton } from '@repo/ui-web/components/primitives/skeleton';

import { landingContainerClassName, SectionIntro } from '../landing-decor';

import type { PlansResponse, PromptPlanWithCodeGeneration } from '@repo/shared-types';

import { fetchBackend } from '@/shared/api/backend-api';

export const ProjectHistorySection = () => {
  const [projects, setProjects] = useState<PromptPlanWithCodeGeneration[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadProjects = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);

    let response: Response;
    try {
      response = await fetchBackend('/api/plans');
    } catch {
      setErrorMessage('Unable to reach the server. Please try again.');
      setProjects([]);
      setIsLoading(false);
      return;
    }

    const payload = (await response.json().catch(() => {
      return {};
    })) as Partial<PlansResponse>;

    if (!response.ok) {
      setErrorMessage(payload.message ?? 'Unable to load your projects.');
      setProjects([]);
      setIsLoading(false);
      return;
    }

    setProjects(payload.data?.plans ?? []);
    setIsLoading(false);
  }, []);

  const handleRetryClick = useCallback(() => {
    void loadProjects();
  }, [loadProjects]);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  return (
    <section
      aria-labelledby="projects-heading"
      className="relative scroll-mt-24 py-16 sm:py-20"
      id="projects"
    >
      <div className={landingContainerClassName}>
        <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <SectionIntro
            align="left"
            description="Every prompt you have saved, planned, or built in Unlovable."
            eyebrow="Your workspace"
            headingId="projects-heading"
            title={
              <>
                Project <em className="italic">history</em>
              </>
            }
            tone="sage"
          />
          {!isLoading && !errorMessage && projects.length > 0 ? (
            <p className="bg-paper text-ink-soft shadow-soft ring-line shrink-0 rounded-full px-4 py-2 text-sm font-medium ring-1">
              {projects.length} {projects.length === 1 ? 'project' : 'projects'}
            </p>
          ) : null}
        </div>

        <div className="mt-10">
          {isLoading ? (
            <div
              aria-busy="true"
              className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3"
              role="status"
            >
              <span className="sr-only">Loading your projects…</span>
              {Array.from({ length: 3 }).map((_, index) => (
                <Skeleton
                  aria-hidden="true"
                  className="bg-cream-deep shadow-soft ring-line h-[260px] rounded-[28px] ring-1"
                  key={index}
                />
              ))}
            </div>
          ) : null}

          {!isLoading && errorMessage ? (
            <div className="bg-coral-soft/70 ring-coral/20 rounded-[28px] p-8 text-center ring-1">
              <p className="text-coral-deep font-medium">{errorMessage}</p>
              <button
                className="bg-paper text-ink shadow-soft hover:bg-cream focus-visible:shadow-glow mt-4 inline-flex h-10 items-center rounded-full px-5 text-sm font-semibold transition-colors focus-visible:outline-none"
                onClick={handleRetryClick}
                type="button"
              >
                Try again
              </button>
            </div>
          ) : null}

          {!isLoading && !errorMessage && projects.length === 0 ? (
            <div className="bg-sage-soft relative overflow-hidden rounded-[32px] p-10 text-center ring-1 ring-white/70">
              <Image
                alt=""
                aria-hidden="true"
                className="animate-float mx-auto"
                height={88}
                src="/illustrations/mascot-blob.svg"
                width={88}
              />
              <h3 className="font-display text-ink mt-4 text-[32px] leading-none">
                No projects yet
              </h3>
              <p className="text-ink-soft mt-3 text-[15px] leading-6">
                Submit a prompt above to create your first plan or build.
              </p>
            </div>
          ) : null}

          {!isLoading && !errorMessage && projects.length > 0 ? (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {projects.map((project, index) => (
                <ProjectCard index={index} key={project.id} project={project} />
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
};

const projectTints = [
  { surface: 'bg-coral-soft', ink: 'text-coral-deep', doodle: '/illustrations/mascot-sun.svg' },
  { surface: 'bg-sky-soft', ink: 'text-sky-deep', doodle: '/illustrations/mascot-star.svg' },
  { surface: 'bg-lilac-soft', ink: 'text-lilac-deep', doodle: '/illustrations/mascot-blob.svg' },
  { surface: 'bg-sage-soft', ink: 'text-sage-deep', doodle: '/illustrations/daisy.svg' },
  { surface: 'bg-sun-soft', ink: 'text-ink', doodle: '/illustrations/sparkle.svg' },
  { surface: 'bg-blush-soft', ink: 'text-ink', doodle: '/illustrations/tulip.svg' },
] as const;

const statusPillClassNames: Partial<Record<string, string>> = {
  completed: 'bg-sage-soft text-sage-deep',
  failed: 'bg-coral-soft text-coral-deep',
  running: 'bg-sun-soft text-ink',
  assigned: 'bg-sun-soft text-ink',
  queued: 'bg-sun-soft text-ink',
};

const getStatusPillClassName = (status?: string | null) =>
  statusPillClassNames[status ?? ''] ?? 'bg-cream-deep text-ink-soft';

const ProjectCard = ({
  project,
  index,
}: {
  project: PromptPlanWithCodeGeneration;
  index: number;
}) => {
  const title = project.generatedPlan?.title.trim() || project.prompt;
  const href = getProjectHref(project);
  const tint = projectTints[index % projectTints.length] ?? projectTints[0];
  const isBuilt = Boolean(project.latestCodeGeneration?.artifactReady);

  return (
    <Link
      className="group bg-paper shadow-soft ring-line hover:shadow-lift focus-visible:shadow-glow focus-visible:ring-coral flex flex-col rounded-[28px] p-2 text-left ring-1 transition duration-300 hover:-translate-y-1 focus-visible:outline-none motion-reduce:transition-none motion-reduce:hover:transform-none"
      href={href}
    >
      <div
        className={`relative flex h-[112px] items-end overflow-hidden rounded-[22px] px-4 pb-3 ${tint.surface}`}
      >
        <span
          aria-hidden="true"
          className={`font-display text-[64px] leading-[0.8] opacity-80 ${tint.ink}`}
        >
          {title.trim().charAt(0).toUpperCase() || 'U'}
        </span>
        <Image
          alt=""
          aria-hidden="true"
          className="absolute top-3 right-4 size-14 transition-transform duration-300 group-hover:-rotate-6"
          height={56}
          src={tint.doodle}
          width={56}
        />
        <span
          className={`absolute bottom-3 left-[68px] rounded-full px-2.5 py-1 text-[11px] font-semibold ${getStatusPillClassName(project.status)}`}
        >
          {getPlanStatusShortLabel(project.status)}
        </span>
      </div>

      <div className="flex flex-1 flex-col px-3 pt-4 pb-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-ink truncate text-[17px] font-semibold">{title}</p>
            {project.generatedPlan?.title ? (
              <p className="text-ink-soft mt-1 line-clamp-2 text-sm leading-5">{project.prompt}</p>
            ) : null}
          </div>
          <span className="bg-cream-deep text-ink-soft group-hover:bg-coral mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full transition-colors group-hover:text-white">
            <ArrowRightIcon aria-hidden="true" className="size-4" />
          </span>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="bg-cream-deep text-ink rounded-full px-2.5 py-1 text-xs font-medium">
            {getTechStackLabel(project.techStack)}
          </span>
          <span className="bg-cream-deep text-ink rounded-full px-2.5 py-1 text-xs font-medium">
            {getBuildModeLabel(project.mode)}
          </span>
        </div>

        <div className="text-ink-faint mt-auto flex items-center justify-between gap-2 pt-4 text-xs font-medium">
          <span>{formatPlanDate(project.createdAt)}</span>
          <span className={isBuilt ? 'text-coral-deep' : undefined}>
            {isBuilt ? 'Replay build' : 'Open plan'}
          </span>
        </div>
      </div>
    </Link>
  );
};

function getProjectHref(project: PromptPlanWithCodeGeneration) {
  const codegen = project.latestCodeGeneration;

  if (codegen?.artifactReady) {
    const params = new URLSearchParams({
      id: codegen.id,
      replay: '1',
    });

    if (project.jobId) {
      params.set('jobId', project.jobId);
    }

    return `/playground?${params.toString()}`;
  }

  if (project.jobId) {
    return `/plan?id=${encodeURIComponent(project.id)}&jobId=${encodeURIComponent(project.jobId)}`;
  }

  return `/plan?id=${encodeURIComponent(project.id)}`;
}
