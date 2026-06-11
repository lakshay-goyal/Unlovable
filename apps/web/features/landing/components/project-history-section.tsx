'use client';

import {
  formatPlanDate,
  getBuildModeLabel,
  getPlanStatusShortLabel,
  getTechStackLabel,
} from '@repo/product-formatters';
import { ArrowRightIcon } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

import type { PlansResponse, PromptPlanWithCodeGeneration } from '@repo/types';

import { fetchBackend } from '@/shared/api/backend-api';

export const ProjectHistorySection = () => {
  const [projects, setProjects] = useState<PromptPlanWithCodeGeneration[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadProjects = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);

    const response = await fetchBackend('/api/plans');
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
    <section className="relative z-10 mx-auto w-full max-w-[1110px] px-4 pt-8 pb-24">
      <div className="mx-auto max-w-[760px] text-center">
        <p className="text-sm font-medium text-[#ff4b0a]">Your workspace</p>
        <h2 className="mt-3 text-[32px] font-semibold tracking-normal text-[#2b2b2b] sm:text-[42px]">
          Project history
        </h2>
        <p className="mt-4 text-[16px] leading-[1.5] text-[#6f6f6f]">
          Every prompt you have saved, planned, or built in Unlovable.
        </p>
      </div>

      <div className="mt-12">
        {isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {Array.from({ length: 4 }).map((_, index) => (
              <div
                className="h-[132px] animate-pulse rounded-[18px] border border-[#e6e6e4] bg-white/70"
                key={index}
              />
            ))}
          </div>
        ) : null}

        {!isLoading && errorMessage ? (
          <div className="rounded-[18px] border border-red-200 bg-red-50 p-6 text-center">
            <p className="font-medium text-red-700">{errorMessage}</p>
            <button
              className="mt-4 rounded-[10px] border border-[#e6e6e4] bg-white px-4 py-2 text-sm font-medium text-[#252525] transition-colors hover:bg-[#f7f7f6]"
              onClick={handleRetryClick}
              type="button"
            >
              Try again
            </button>
          </div>
        ) : null}

        {!isLoading && !errorMessage && projects.length === 0 ? (
          <div className="rounded-[18px] border border-[#e6e6e4] bg-white p-8 text-center shadow-[0_22px_55px_rgba(36,36,36,0.06)]">
            <h3 className="text-xl font-semibold text-[#2b2b2b]">No projects yet</h3>
            <p className="mt-2 text-[15px] leading-6 text-[#6f6f6f]">
              Submit a prompt above to create your first plan or build.
            </p>
          </div>
        ) : null}

        {!isLoading && !errorMessage && projects.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {projects.map((project) => (
              <ProjectCard key={project.id} project={project} />
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
};

const ProjectCard = ({ project }: { project: PromptPlanWithCodeGeneration }) => {
  const title = project.generatedPlan?.title.trim() || project.prompt;
  const href = getProjectHref(project);

  return (
    <Link
      className="group flex flex-col rounded-[18px] border border-[#e6e6e4] bg-white p-5 text-left shadow-[0_22px_55px_rgba(36,36,36,0.06)] transition-colors hover:border-[#d8d8d5]"
      href={href}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[17px] font-semibold text-[#2b2b2b]">{title}</p>
          {project.generatedPlan?.title ? (
            <p className="mt-1 truncate text-sm text-[#6f6f6f]">{project.prompt}</p>
          ) : null}
        </div>
        <ArrowRightIcon
          aria-hidden="true"
          className="mt-1 size-4 shrink-0 text-[#a4a4a4] transition-transform group-hover:translate-x-0.5 group-hover:text-[#ff4b0a]"
        />
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-[#f1f1ef] px-2.5 py-1 text-xs font-medium text-[#252525]">
          {getTechStackLabel(project.techStack)}
        </span>
        <span className="rounded-full bg-[#f1f1ef] px-2.5 py-1 text-xs font-medium text-[#252525]">
          {getBuildModeLabel(project.mode)}
        </span>
        <span className="rounded-full border border-[#eeeeec] px-2.5 py-1 text-xs font-medium text-[#6f6f6f]">
          {getPlanStatusShortLabel(project.status)}
        </span>
      </div>

      <p className="mt-4 text-xs font-medium text-[#a4a4a4]">{formatPlanDate(project.createdAt)}</p>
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
