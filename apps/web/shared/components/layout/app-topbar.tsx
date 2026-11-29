import { ChevronRightIcon, FlameIcon, Loader2Icon } from 'lucide-react';
import Link from 'next/link';

import { cn } from '@repo/ui-web/lib/utils';

import type { StatusTone } from '@repo/shared-types/web/shared/components/layout/app-topbar';
import type { ReactNode } from 'react';

const toneClassNames: Record<StatusTone, { pill: string; dot: string }> = {
  sun: { pill: 'border-sun/40 bg-sun-soft text-ink', dot: 'bg-sun' },
  sky: { pill: 'border-sky/35 bg-sky-soft text-sky-deep', dot: 'bg-sky' },
  sage: { pill: 'border-sage/35 bg-sage-soft text-sage-deep', dot: 'bg-sage' },
  blush: { pill: 'border-blush/40 bg-blush-soft text-coral-deep', dot: 'bg-blush' },
  lilac: { pill: 'border-lilac/35 bg-lilac-soft text-lilac-deep', dot: 'bg-lilac' },
  neutral: { pill: 'border-line bg-cream-deep text-ink-soft', dot: 'bg-ink-faint' },
};

/** Maps a job status (plan or code generation) to an accent tone. */
export function getJobStatusTone(status?: string | null): StatusTone {
  switch (status) {
    case 'queued':
      return 'sun';
    case 'assigned':
    case 'running':
      return 'sky';
    case 'completed':
      return 'sage';
    case 'failed':
      return 'blush';
    case undefined:
    case null:
    default:
      return 'neutral';
  }
}

/** Small rounded status pill with a colored dot (or spinner while busy). */
export const StatusPill = ({
  tone,
  label,
  busy = false,
  className,
}: {
  tone: StatusTone;
  label: string;
  busy?: boolean;
  className?: string;
}) => (
  <span
    className={cn(
      'inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium whitespace-nowrap',
      toneClassNames[tone].pill,
      className
    )}
  >
    {busy ? (
      <Loader2Icon className="size-3.5 animate-spin" aria-hidden="true" />
    ) : (
      <span className={cn('size-1.5 rounded-full', toneClassNames[tone].dot)} aria-hidden="true" />
    )}
    {label}
  </span>
);

/** Shared class names for pill buttons in the app top bar. */
export const topbarPillClassName =
  'inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full border border-line bg-paper px-3.5 text-sm font-medium text-ink shadow-[0_1px_2px_rgb(43_36_32/0.05)] transition-colors hover:border-coral/30 hover:bg-coral-soft/60 focus-visible:shadow-glow focus-visible:outline-none';

export const topbarPrimaryPillClassName =
  'inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full bg-coral px-4 text-sm font-medium text-white shadow-soft transition-colors hover:bg-coral-deep focus-visible:shadow-glow focus-visible:outline-none';

/**
 * Slim frosted top bar for the builder pages: brand mark, breadcrumb, a status
 * pill and right-aligned actions.
 */
export const AppTopbar = ({
  section,
  title,
  status,
  actions,
  className,
}: {
  section: string;
  title?: string | null;
  status?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) => (
  <header
    className={cn(
      'glass shadow-soft relative z-30 flex h-14 w-full shrink-0 items-center gap-3 rounded-full px-2 pr-2.5 sm:pr-3',
      className
    )}
  >
    <Link
      aria-label="Unlovable home"
      className="group focus-visible:shadow-glow flex shrink-0 items-center gap-2 rounded-full py-1 pr-2 pl-1 focus-visible:outline-none"
      href="/"
    >
      <span className="bg-coral shadow-soft flex size-9 items-center justify-center rounded-[14px] text-white transition-transform group-hover:-rotate-6">
        <FlameIcon className="size-[18px] fill-white" aria-hidden="true" />
      </span>
      <span className="font-display text-ink hidden text-xl leading-none sm:inline">Unlovable</span>
    </Link>

    <nav aria-label="Breadcrumb" className="flex min-w-0 flex-1 items-center">
      <ol className="text-ink-faint flex min-w-0 items-center gap-1.5 text-sm">
        <li className="hidden items-center sm:flex" aria-hidden="true">
          <ChevronRightIcon className="text-line size-4" />
        </li>
        <li className="hidden shrink-0 sm:block">{section}</li>
        {title ? (
          <>
            <li className="hidden items-center sm:flex" aria-hidden="true">
              <ChevronRightIcon className="text-line size-4" />
            </li>
            <li aria-current="page" className="text-ink min-w-0 truncate font-medium">
              {title}
            </li>
          </>
        ) : null}
      </ol>
      {status !== undefined ? <div className="ml-3 hidden shrink-0 md:block">{status}</div> : null}
    </nav>

    {actions !== undefined ? (
      <div className="flex shrink-0 items-center gap-2">{actions}</div>
    ) : null}
  </header>
);

/**
 * Fixed decorative backdrop for builder pages: a very soft pastel landscape
 * wash plus paper grain. Purely decorative.
 */
export const BuilderBackdrop = () => (
  <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
    <div className="absolute inset-0 bg-[url(/illustrations/builder-bg.svg)] bg-cover bg-bottom opacity-60" />
    <div className="from-cream/70 to-cream/30 absolute inset-0 bg-gradient-to-b via-transparent" />
    <div className="bg-grain absolute inset-0" />
  </div>
);

/**
 * Decorative lilac blob mascot. Rendered as a CSS background so a missing
 * asset never shows a broken-image glyph. Size it with `size-*` classes.
 */
export const Mascot = ({ className }: { className?: string }) => (
  <span
    aria-hidden="true"
    className={cn(
      'block bg-[url(/illustrations/mascot-blob.svg)] bg-contain bg-center bg-no-repeat',
      className
    )}
  />
);
