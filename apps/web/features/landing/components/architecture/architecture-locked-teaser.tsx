import { LockKeyholeIcon } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';

import {
  Doodle,
  landingContainerClassName,
  toneChipClassNames,
  toneDotClassNames,
} from '../landing-decor';

const lockedPerks = [
  { label: 'V1 vs V2 architecture diagrams', tone: 'coral' },
  { label: 'Pipeline & infrastructure breakdown', tone: 'sky' },
  { label: 'Full OpenAPI developer reference', tone: 'sage' },
] as const;

export const ArchitectureLockedTeaser = () => (
  <section
    aria-labelledby="architecture-teaser-heading"
    className="relative scroll-mt-24 py-20 sm:py-24"
    id="architecture"
  >
    <Doodle
      className="animate-float top-10 right-[7%] hidden lg:block"
      rotate={10}
      size={40}
      src="/illustrations/sparkle.svg"
    />
    {/* Nav/footer links to #api-reference land here while the reference is members-only. */}
    <span aria-hidden="true" className="absolute top-0 scroll-mt-24" id="api-reference" />

    <div className={landingContainerClassName}>
      <div className="bg-paper shadow-lift ring-line grid overflow-hidden rounded-[36px] ring-1 lg:grid-cols-[1fr_1.15fr]">
        <div className="flex flex-col justify-center p-8 sm:p-12">
          <p
            className={`inline-flex w-fit items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold tracking-wide ${toneChipClassNames.lilac}`}
          >
            <LockKeyholeIcon aria-hidden="true" className="size-3.5" />
            Under the hood
          </p>
          <h2
            className="font-display text-ink mt-5 text-[38px] leading-[1.02] sm:text-[50px]"
            id="architecture-teaser-heading"
          >
            Sign in to explore the live <em className="italic">architecture</em>
          </h2>
          <p className="text-ink-soft mt-4 text-[16px] leading-7">
            Unlovable runs on dual plan and code pipelines, Redis-backed orchestrators, worker pools
            and E2B sandboxes. Members get the full tour.
          </p>

          <ul className="mt-6 space-y-2.5">
            {lockedPerks.map((perk) => (
              <li className="text-ink flex items-center gap-3 text-[15px]" key={perk.label}>
                <span
                  aria-hidden="true"
                  className={`size-2.5 shrink-0 rounded-full ${toneDotClassNames[perk.tone]}`}
                />
                {perk.label}
              </li>
            ))}
          </ul>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              className="bg-coral shadow-soft hover:bg-coral-deep focus-visible:shadow-glow inline-flex h-11 items-center justify-center rounded-full px-6 text-sm font-semibold text-white transition-colors focus-visible:outline-none"
              href="/signup"
            >
              Sign up free
            </Link>
            <Link
              className="bg-cream-deep text-ink hover:bg-line focus-visible:shadow-glow inline-flex h-11 items-center justify-center rounded-full px-6 text-sm font-semibold transition-colors focus-visible:outline-none"
              href="/login"
            >
              Log in
            </Link>
          </div>
        </div>

        <div className="bg-ink relative m-3 min-h-[280px] overflow-hidden rounded-[28px] sm:min-h-[360px] lg:ml-0">
          <Image
            alt=""
            aria-hidden="true"
            className="absolute inset-0 h-full w-full scale-110 object-cover opacity-85 blur-[3px]"
            height={1405}
            src="/architecture/UnlovableV2Architecture.webp"
            width={2400}
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[radial-gradient(55%_55%_at_50%_50%,transparent,rgb(43_36_32/0.7))]"
          />
          <div className="absolute inset-0 flex items-center justify-center p-6">
            <div className="glass shadow-lift flex flex-col items-center gap-3 rounded-[24px] px-7 py-6 text-center">
              <span className="bg-coral-soft text-coral-deep flex size-12 items-center justify-center rounded-full">
                <LockKeyholeIcon aria-hidden="true" className="size-5" />
              </span>
              <p className="font-display text-ink text-[24px] leading-tight">Members-only peek</p>
              <p className="text-ink-soft max-w-[220px] text-xs leading-5">
                Log in to see the full-resolution diagrams and API reference.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
);
