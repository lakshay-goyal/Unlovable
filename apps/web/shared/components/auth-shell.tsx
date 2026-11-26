import { ArrowLeftIcon, FlameIcon, SparklesIcon } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';

interface AuthShellProps {
  /** Painterly scene shown crisp in the left panel and blurred behind the card. */
  sceneSrc: string;
  /** Small floating character on top of the scene. */
  mascotSrc: string;
  /** Short text inside the glass chip over the scene. */
  caption: string;
  /** Small sans line above the headline, e.g. "Log in to". */
  eyebrow: string;
  /** Serif headline; may contain an <em> for the italic accent word. */
  title: React.ReactNode;
  subtitle?: string;
  children: React.ReactNode;
}

export const AuthShell = ({
  sceneSrc,
  mascotSrc,
  caption,
  eyebrow,
  title,
  subtitle,
  children,
}: AuthShellProps) => (
  <main className="bg-cream text-ink relative isolate flex min-h-svh items-center justify-center overflow-x-hidden px-4 py-6 sm:px-6 sm:py-10">
    {/* Blurred copy of the scene as the full-page backdrop */}
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      <Image
        alt=""
        className="scale-125 object-cover opacity-90 blur-2xl saturate-[1.15]"
        fill
        sizes="100vw"
        src={sceneSrc}
      />
      <div className="bg-cream/45 absolute inset-0" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_35%,var(--color-cream)_100%)] opacity-60" />
      <div className="bg-grain absolute inset-0" />
    </div>

    <div className="bg-paper shadow-lift relative grid w-full max-w-[1040px] overflow-hidden rounded-[28px] border border-white/70 sm:rounded-[32px] md:grid-cols-[0.85fr_1fr] lg:grid-cols-[1fr_1.08fr]">
      {/* Scene panel: short banner on mobile, tall painting on md+ */}
      <div className="p-2.5 pb-0 sm:p-3 sm:pb-0 md:p-3.5 md:pr-0">
        <div className="bg-cream-deep relative h-36 overflow-hidden rounded-[22px] sm:h-48 sm:rounded-[24px] md:h-full md:min-h-[600px]">
          <Image
            alt=""
            aria-hidden="true"
            className="object-cover"
            fill
            priority
            sizes="(min-width: 768px) 500px, 100vw"
            src={sceneSrc}
          />
          <div
            aria-hidden="true"
            className="from-ink/15 absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t to-transparent"
          />
          <Image
            alt=""
            aria-hidden="true"
            height={112}
            width={112}
            className="animate-float absolute top-3 right-4 size-16 drop-shadow-[0_10px_18px_rgb(43_36_32/0.18)] sm:size-20 md:top-8 md:right-8 md:size-28"
            src={mascotSrc}
          />
          <p className="glass text-ink absolute bottom-3 left-3 inline-flex max-w-[calc(100%-1.5rem)] items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium sm:bottom-4 sm:left-4 md:bottom-6 md:left-6 md:px-3.5 md:text-[13px]">
            <SparklesIcon aria-hidden="true" className="text-coral size-3.5 shrink-0" />
            <span className="truncate">{caption}</span>
          </p>
        </div>
      </div>

      {/* Form panel */}
      <div className="flex min-w-0 flex-col px-5 pt-5 pb-6 sm:px-10 sm:pt-8 sm:pb-8 md:px-10 md:py-8 lg:px-14">
        <Link
          className="text-ink-soft hover:text-ink focus-visible:shadow-glow -ml-2 inline-flex w-fit items-center gap-1.5 rounded-full px-2 py-1 text-sm transition-colors outline-none"
          href="/"
        >
          <ArrowLeftIcon aria-hidden="true" className="size-4" />
          Back to home
        </Link>

        <div className="mt-5 md:mt-6">
          <p className="text-ink-soft text-sm font-medium sm:text-[15px]">{eyebrow}</p>
          <h1 className="font-display text-ink mt-1 text-[2.4rem] leading-[1.02] tracking-[-0.01em] text-balance sm:text-5xl md:text-[3.25rem]">
            {title}
          </h1>
          {subtitle ? (
            <p className="text-ink-soft mt-3 max-w-sm text-[15px] leading-relaxed">{subtitle}</p>
          ) : null}
        </div>

        <div className="mt-6">{children}</div>

        <div className="mt-auto pt-7 md:pt-8">
          <Link
            aria-label="Unlovable home"
            className="focus-visible:shadow-glow flex w-fit items-center gap-3 rounded-2xl outline-none"
            href="/"
          >
            <span className="flex items-center gap-1.5">
              <FlameIcon aria-hidden="true" className="fill-coral text-coral size-6" />
              <span className="font-display text-ink text-[1.65rem] leading-none">Unlovable</span>
            </span>
            <span className="border-line text-ink-faint border-l pl-3 text-[11px] leading-tight">
              Plant an idea.
              <br />
              Ship a real app.
            </span>
          </Link>
        </div>
      </div>
    </div>
  </main>
);
