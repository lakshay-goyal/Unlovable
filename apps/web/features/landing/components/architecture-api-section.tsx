'use client';

import Image from 'next/image';
import Link from 'next/link';

const architectureVersions = [
  {
    tag: 'V1',
    tagClassName: 'bg-red-50 text-red-700 border-red-100',
    title: 'Self-hosted Kubernetes sandboxing',
    imageSrc: '/architecture/UnlovableV1Architecture.png',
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
    tagClassName: 'bg-blue-50 text-blue-700 border-blue-100',
    title: 'Dual pipelines with E2B previews',
    imageSrc: '/architecture/UnlovableV2Architecture.png',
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

const infrastructureCards = [
  {
    index: '01',
    title: 'Plan generation',
    description:
      'Prompt validation, query intelligence, and structured plan output through dedicated AI workers and a plan orchestrator.',
  },
  {
    index: '02',
    title: 'Code generation',
    description:
      'Approved plans become Bolt XML artifacts, parsed files, S3-backed history, and E2B sandbox previews through a second worker pipeline.',
  },
  {
    index: '03',
    title: 'Realtime streaming',
    description:
      'WebSocket orchestrators expose queue progress, XML chunks, and sandbox status without blocking the API layer.',
  },
] as const;

const apiGroups = [
  {
    title: 'Authentication',
    endpoints: [
      { method: 'POST', path: '/api/auth/sign-in/email' },
      { method: 'POST', path: '/api/auth/sign-up/email' },
      { method: 'GET', path: '/api/auth/get-session' },
    ],
  },
  {
    title: 'Plans',
    endpoints: [
      { method: 'POST', path: '/api/plans' },
      { method: 'GET', path: '/api/plans' },
      { method: 'GET', path: '/api/plans/:id' },
    ],
  },
  {
    title: 'Build pipeline',
    endpoints: [
      { method: 'POST', path: '/api/plans/:id/approve' },
      { method: 'GET', path: '/api/code-generations/:id' },
      { method: 'POST', path: '/api/code-generations/:id/restore-preview' },
      { method: 'GET', path: '/api/plans/latest' },
    ],
  },
  {
    title: 'Platform health',
    endpoints: [{ method: 'GET', path: '/health' }],
  },
] as const;

const docsUrl = process.env.NEXT_PUBLIC_DOCS_URL ?? 'http://localhost:3000';

export const ArchitectureApiSection = () => (
  <section className="relative z-10 mx-auto w-full max-w-[1110px] px-4 pb-24 pt-8">
    <div className="mx-auto max-w-[760px] text-center">
      <p className="text-sm font-medium text-[#ff4b0a]">Platform overview</p>
      <h2 className="mt-3 text-[32px] font-semibold tracking-normal text-[#2b2b2b] sm:text-[42px]">
        Application architecture
      </h2>
      <p className="mt-4 text-[16px] leading-normal text-[#6f6f6f]">
        Compare the original self-hosted sandbox platform with the current dual-pipeline
        architecture used in this repository.
      </p>
    </div>

    <div className="mt-12 grid gap-5 lg:grid-cols-2">
      {architectureVersions.map((version) => (
        <article
          className="flex flex-col rounded-[18px] border border-[#e6e6e4] bg-white p-6 shadow-[0_22px_55px_rgba(36,36,36,0.06)]"
          key={version.tag}
        >
          <span
            className={`inline-flex w-fit rounded-full border px-2.5 py-1 text-xs font-semibold ${version.tagClassName}`}
          >
            {version.tag}
          </span>
          <h3 className="mt-4 text-xl font-semibold text-[#2b2b2b]">{version.title}</h3>
          <p className="mt-3 text-sm leading-6 text-[#6f6f6f]">{version.summary}</p>

          <div className="mt-5 overflow-hidden rounded-[14px] border border-[#2a2a2a] bg-[#0b0b0b]">
            <Image
              alt={version.imageAlt}
              className="h-auto w-full"
              height={540}
              priority={version.tag === 'V2'}
              src={version.imageSrc}
              width={960}
            />
          </div>

          <ul className="mt-5 space-y-2 text-sm leading-6 text-[#6f6f6f]">
            {version.points.map((point) => (
              <li className="flex gap-2" key={point}>
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-[#ff4b0a]" />
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </article>
      ))}
    </div>

    <div className="mt-16">
      <div className="mx-auto max-w-[760px] text-center">
        <h3 className="text-[28px] font-semibold text-[#2b2b2b] sm:text-[34px]">
          Platform infrastructure
        </h3>
        <p className="mt-3 text-[15px] leading-6 text-[#6f6f6f]">
          Each stage in the pipeline has a dedicated responsibility and clear handoff points.
        </p>
      </div>
      <div className="mt-10 grid gap-4 md:grid-cols-3">
        {infrastructureCards.map((card) => (
          <article
            className="rounded-[18px] border border-[#e6e6e4] bg-white p-5 shadow-[0_22px_55px_rgba(36,36,36,0.06)]"
            key={card.index}
          >
            <span className="inline-flex size-8 items-center justify-center rounded-[10px] bg-[#f1f1ef] text-xs font-semibold text-[#252525]">
              {card.index}
            </span>
            <h4 className="mt-4 text-lg font-semibold text-[#2b2b2b]">{card.title}</h4>
            <p className="mt-2 text-sm leading-6 text-[#6f6f6f]">{card.description}</p>
          </article>
        ))}
      </div>
    </div>

    <div className="mt-16">
      <div className="mx-auto max-w-[760px] text-center">
        <h3 className="text-[28px] font-semibold text-[#2b2b2b] sm:text-[34px]">
          Developer API reference
        </h3>
        <p className="mt-3 text-[15px] leading-6 text-[#6f6f6f]">
          Explore the backend endpoints that power authentication, planning, and code generation.
        </p>
      </div>
      <div className="mt-10 grid gap-4 sm:grid-cols-2">
        {apiGroups.map((group) => (
          <article
            className="rounded-[18px] border border-[#e6e6e4] bg-white p-5 shadow-[0_22px_55px_rgba(36,36,36,0.06)]"
            key={group.title}
          >
            <h4 className="text-lg font-semibold text-[#2b2b2b]">{group.title}</h4>
            <ul className="mt-4 space-y-3">
              {group.endpoints.map((endpoint) => (
                <li
                  className="font-mono text-[13px] text-[#252525]"
                  key={`${endpoint.method}-${endpoint.path}`}
                >
                  <span className="mr-2 rounded-md bg-[#f1f1ef] px-2 py-1 text-[11px] font-semibold text-[#ff4b0a]">
                    {endpoint.method}
                  </span>
                  {endpoint.path}
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <a
          className="inline-flex h-11 items-center justify-center rounded-[10px] bg-[#ff4b0a] px-5 text-sm font-medium text-white transition-colors hover:bg-[#e64205]"
          href={docsUrl}
          rel="noreferrer"
          target="_blank"
        >
          Explore documentation
        </a>
        <Link
          className="inline-flex h-11 items-center justify-center rounded-[10px] border border-[#e6e6e4] bg-white px-5 text-sm font-medium text-[#252525] transition-colors hover:bg-[#f7f7f6]"
          href="/signup"
        >
          Create an account
        </Link>
      </div>
    </div>
  </section>
);
