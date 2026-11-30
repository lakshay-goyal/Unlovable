'use client';

import { ExternalLinkIcon } from 'lucide-react';
import Image from 'next/image';
import { useCallback, useState } from 'react';

import { ApiReferenceSection } from '../api-reference/api-reference-section';
import { Doodle, landingContainerClassName, SectionIntro } from '../landing-decor';

const architectureVersions = [
  {
    tag: 'V1',
    tagClassName: 'bg-coral-soft text-coral-deep',
    activeTabClassName: 'bg-coral text-white shadow-soft',
    dotClassName: 'bg-coral',
    title: 'Self-hosted Kubernetes sandboxing',
    imageSrc: '/architecture/UnlovableV1Architecture.webp',
    imageWidth: 2400,
    imageHeight: 1280,
    imageAlt:
      'Unlovable V1 architecture diagram showing frontend, backend, plan generation LLM, and a Kubernetes sandbox cluster with load balancer, Nginx, sandboxes, LLM pods, and S3 storage.',
    summary:
      'Built from scratch with a custom Kubernetes sandbox layer, load-balanced Nginx routing, LLM pods, S3 storage, and live WebSocket streaming into each sandbox.',
    points: [
      'Plan-generation LLM plus in-cluster LLM pods for XML code output',
      'Load balancer and Nginx route work into isolated sandboxes',
      'Kubernetes sandboxes handle parsing, codebase assembly, and previews',
      'S3 bucket stores completed artifacts for later replay',
      'Frontend WebSocket connection streams live sandbox progress',
    ],
  },
  {
    tag: 'V2',
    tagClassName: 'bg-sky-soft text-sky-deep',
    activeTabClassName: 'bg-sky-deep text-white shadow-soft',
    dotClassName: 'bg-sky',
    title: 'Dual pipelines with E2B previews',
    imageSrc: '/architecture/UnlovableV2Architecture.webp',
    imageWidth: 2400,
    imageHeight: 1405,
    imageAlt:
      'Unlovable V2 architecture diagram showing frontend, backend, Redis, database, and separate plan generation and code generation pipelines with orchestrators, workers, LLMs, and frontend WebSocket streams.',
    summary:
      'Current repo architecture with separate plan and code generation pipelines, Redis-backed orchestrators, worker pools, E2B previews, and WebSocket streaming to the frontend.',
    points: [
      'Plan pipeline: queue, orchestrator, workers, and plan LLM',
      'Code pipeline: queue, orchestrator, workers, and codegen LLM',
      'E2B replaces the self-managed Kubernetes sandbox layer',
      'WebSockets stream queue, XML, and sandbox status updates',
      'Completed XML artifacts persist to S3 for project history replay',
    ],
  },
] as const;

type ArchitectureTag = (typeof architectureVersions)[number]['tag'];

const infrastructureCards = [
  {
    index: '01',
    title: 'Plan generation',
    description:
      'Prompt validation, query intelligence, and structured plan output through dedicated AI workers and a plan orchestrator.',
    badgeClassName: 'bg-coral text-white',
    cardClassName: 'bg-coral-soft/60',
  },
  {
    index: '02',
    title: 'Code generation',
    description:
      'Approved plans become Bolt XML artifacts, parsed files, S3-backed history, and E2B sandbox previews through a second worker pipeline.',
    badgeClassName: 'bg-sky-deep text-white',
    cardClassName: 'bg-sky-soft/70',
  },
  {
    index: '03',
    title: 'Realtime streaming',
    description:
      'WebSocket orchestrators expose queue progress, XML chunks, and sandbox status without blocking the API layer.',
    badgeClassName: 'bg-sage-deep text-white',
    cardClassName: 'bg-sage-soft/70',
  },
] as const;

const VersionTab = ({
  version,
  isActive,
  onSelect,
}: {
  version: (typeof architectureVersions)[number];
  isActive: boolean;
  onSelect: (tag: ArchitectureTag) => void;
}) => {
  const handleClick = useCallback(() => {
    onSelect(version.tag);
  }, [onSelect, version.tag]);

  return (
    <button
      aria-controls={`architecture-panel-${version.tag}`}
      aria-selected={isActive}
      className={`focus-visible:shadow-glow inline-flex h-10 items-center gap-2 rounded-full px-5 text-sm font-semibold transition-colors focus-visible:outline-none ${
        isActive ? version.activeTabClassName : 'text-ink-soft hover:bg-cream-deep hover:text-ink'
      }`}
      id={`architecture-tab-${version.tag}`}
      onClick={handleClick}
      role="tab"
      type="button"
    >
      {version.tag}
      <span className="hidden font-normal opacity-80 sm:inline">
        · {version.tag === 'V1' ? 'Kubernetes' : 'Current, E2B'}
      </span>
    </button>
  );
};

export const ArchitectureApiSection = () => {
  const [activeTag, setActiveTag] = useState<ArchitectureTag>('V2');

  const handleTabSelect = useCallback((tag: ArchitectureTag) => {
    setActiveTag(tag);
  }, []);

  return (
    <section
      aria-labelledby="architecture-heading"
      className="relative scroll-mt-24 py-20 sm:py-28"
      id="architecture"
    >
      <div aria-hidden="true" className="bg-aurora absolute inset-x-0 top-0 h-[520px] opacity-70" />
      <Doodle
        className="animate-float top-24 left-[5%] hidden lg:block"
        rotate={-12}
        size={42}
        src="/illustrations/sparkle.svg"
      />

      <div className={landingContainerClassName}>
        <SectionIntro
          description="Compare the original self-hosted sandbox platform with the current dual-pipeline architecture used in this repository."
          eyebrow="Platform overview"
          headingId="architecture-heading"
          title={
            <>
              Application <em className="italic">architecture</em>
            </>
          }
          tone="sky"
        />

        <div className="mt-10 flex justify-center">
          <div
            aria-label="Architecture version"
            className="bg-paper shadow-soft ring-line inline-flex gap-1 rounded-full p-1 ring-1"
            role="tablist"
          >
            {architectureVersions.map((version) => (
              <VersionTab
                isActive={activeTag === version.tag}
                key={version.tag}
                onSelect={handleTabSelect}
                version={version}
              />
            ))}
          </div>
        </div>

        {architectureVersions.map((version) => (
          <article
            aria-labelledby={`architecture-tab-${version.tag}`}
            className="bg-paper shadow-lift ring-line mt-8 grid gap-6 rounded-[32px] p-3 ring-1 data-[hidden=true]:hidden lg:grid-cols-[1.6fr_1fr] lg:p-4"
            data-hidden={activeTag !== version.tag}
            id={`architecture-panel-${version.tag}`}
            key={version.tag}
            role="tabpanel"
          >
            <a
              aria-label={`Open the ${version.tag} architecture diagram at full size in a new tab`}
              className="group bg-ink focus-visible:shadow-glow relative block overflow-hidden rounded-[24px] p-3 focus-visible:outline-none sm:p-5"
              href={version.imageSrc}
              rel="noreferrer"
              target="_blank"
            >
              <Image
                alt={version.imageAlt}
                className="h-auto w-full rounded-[14px] transition-transform duration-500 group-hover:scale-[1.015] motion-reduce:transition-none"
                height={version.imageHeight}
                priority={version.tag === 'V2'}
                src={version.imageSrc}
                width={version.imageWidth}
              />
              <span className="glass text-ink shadow-soft absolute right-4 bottom-4 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold opacity-90 transition-opacity group-hover:opacity-100">
                <ExternalLinkIcon aria-hidden="true" className="size-3.5" />
                Open full size
              </span>
            </a>

            <div className="flex flex-col px-3 pt-1 pb-4 lg:py-4 lg:pr-4">
              <span
                className={`inline-flex w-fit rounded-full px-3 py-1 text-xs font-semibold ${version.tagClassName}`}
              >
                {version.tag}
              </span>
              <h3 className="font-display text-ink mt-4 text-[30px] leading-[1.05] sm:text-[34px]">
                {version.title}
              </h3>
              <p className="text-ink-soft mt-3 text-[15px] leading-6">{version.summary}</p>

              <ul className="text-ink-soft mt-5 space-y-2.5 text-sm leading-6">
                {version.points.map((point) => (
                  <li className="flex gap-3" key={point}>
                    <span
                      aria-hidden="true"
                      className={`mt-2 size-2 shrink-0 rounded-full ${version.dotClassName}`}
                    />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>
          </article>
        ))}

        <div className="mt-20">
          <div className="mx-auto max-w-[720px] text-center">
            <h3 className="font-display text-ink text-[34px] leading-[1.05] sm:text-[44px]">
              Platform <em className="italic">infrastructure</em>
            </h3>
            <p className="text-ink-soft mt-3 text-[15px] leading-6">
              Each stage in the pipeline has a dedicated responsibility and clear handoff points.
            </p>
          </div>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {infrastructureCards.map((card) => (
              <article
                className={`rounded-[28px] p-6 ring-1 ring-white/70 ${card.cardClassName}`}
                key={card.index}
              >
                <span
                  className={`shadow-soft inline-flex size-10 items-center justify-center rounded-full font-mono text-xs font-semibold ${card.badgeClassName}`}
                >
                  {card.index}
                </span>
                <h4 className="font-display text-ink mt-5 text-[26px] leading-none">
                  {card.title}
                </h4>
                <p className="text-ink-soft mt-3 text-sm leading-6">{card.description}</p>
              </article>
            ))}
          </div>
        </div>

        <ApiReferenceSection />
      </div>
    </section>
  );
};
