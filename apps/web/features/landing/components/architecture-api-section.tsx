'use client';

import Link from 'next/link';

const architectureCards = [
  {
    tag: 'Legacy',
    tagClassName: 'bg-red-50 text-red-700 border-red-100',
    title: 'Single-process generation',
    points: [
      'Prompt and build handled in one service',
      'Blocking requests with limited visibility',
      'Hard to scale concurrent builds',
    ],
    diagram: ['Web', 'Backend', 'Database'],
  },
  {
    tag: 'Current',
    tagClassName: 'bg-emerald-50 text-emerald-700 border-emerald-100',
    title: 'Distributed build pipeline',
    points: [
      'Redis queues for plan and code jobs',
      'Dedicated orchestrators with live streams',
      'Isolated E2B sandboxes for previews',
    ],
    diagram: ['Web', 'Backend', 'Redis', 'Workers', 'E2B'],
  },
] as const;

const infrastructureCards = [
  {
    index: '01',
    title: 'Plan generation',
    description: 'Prompt intelligence, validation, and structured plan output through dedicated AI workers.',
  },
  {
    index: '02',
    title: 'Code generation',
    description: 'Approved plans are transformed into project artifacts and sandbox previews.',
  },
  {
    index: '03',
    title: 'Realtime streaming',
    description: 'WebSocket orchestrators expose queue progress without blocking the API layer.',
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
      <p className="mt-4 text-[16px] leading-[1.5] text-[#6f6f6f]">
        Unlovable separates planning, generation, and preview into services you can observe,
        queue, and scale independently.
      </p>
    </div>

    <div className="mt-12 grid gap-5 lg:grid-cols-2">
      {architectureCards.map((card) => (
        <article
          className="rounded-[18px] border border-[#e6e6e4] bg-white p-6 shadow-[0_22px_55px_rgba(36,36,36,0.06)]"
          key={card.title}
        >
          <span
            className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${card.tagClassName}`}
          >
            {card.tag}
          </span>
          <h3 className="mt-4 text-xl font-semibold text-[#2b2b2b]">{card.title}</h3>
          <div className="mt-5 rounded-[14px] border border-[#eeeeec] bg-[#fafaf9] p-4">
            <div className="flex flex-wrap items-center gap-2">
              {card.diagram.map((node, index) => (
                <div className="flex items-center gap-2" key={node}>
                  <span className="rounded-md border border-[#e2e2df] bg-white px-3 py-2 text-xs font-medium text-[#252525]">
                    {node}
                  </span>
                  {index < card.diagram.length - 1 ? (
                    <span className="text-xs text-[#c8c8c6]">→</span>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
          <ul className="mt-5 space-y-2 text-sm leading-6 text-[#6f6f6f]">
            {card.points.map((point) => (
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
