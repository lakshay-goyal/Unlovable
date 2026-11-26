import Image from 'next/image';

import type { CSSProperties, ReactNode } from 'react';

export type AccentTone = 'coral' | 'sky' | 'sun' | 'sage' | 'lilac' | 'blush';

/** Soft tinted chip classes per accent (full strings so Tailwind can see them). */
export const toneChipClassNames: Record<AccentTone, string> = {
  coral: 'bg-coral-soft text-coral-deep',
  sky: 'bg-sky-soft text-sky-deep',
  sun: 'bg-sun-soft text-ink',
  sage: 'bg-sage-soft text-sage-deep',
  lilac: 'bg-lilac-soft text-lilac-deep',
  blush: 'bg-blush-soft text-ink',
};

/** Solid accent dot classes per accent. */
export const toneDotClassNames: Record<AccentTone, string> = {
  coral: 'bg-coral',
  sky: 'bg-sky',
  sun: 'bg-sun',
  sage: 'bg-sage',
  lilac: 'bg-lilac',
  blush: 'bg-blush',
};

export const landingContainerClassName = 'relative mx-auto w-full max-w-[1180px] px-4 sm:px-6';

interface SectionIntroProps {
  eyebrow: string;
  title: ReactNode;
  description?: ReactNode;
  tone?: AccentTone;
  align?: 'center' | 'left';
  headingId?: string;
}

export const SectionIntro = ({
  eyebrow,
  title,
  description,
  tone = 'coral',
  align = 'center',
  headingId,
}: SectionIntroProps) => (
  <div className={align === 'center' ? 'mx-auto max-w-[720px] text-center' : 'max-w-[640px]'}>
    <p
      className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold tracking-wide ${toneChipClassNames[tone]}`}
    >
      <span aria-hidden="true" className={`size-1.5 rounded-full ${toneDotClassNames[tone]}`} />
      {eyebrow}
    </p>
    <h2
      className="font-display text-ink mt-5 text-[40px] leading-[1.02] tracking-[-0.01em] sm:text-[58px]"
      id={headingId}
    >
      {title}
    </h2>
    {description != null ? (
      <p className="text-ink-soft mt-4 text-[16px] leading-7 sm:text-[17px]">{description}</p>
    ) : null}
  </div>
);

interface DoodleProps {
  src: string;
  className: string;
  size?: number;
  rotate?: number;
}

/** Decorative floating illustration. Hidden from assistive tech; position via className. */
export const Doodle = ({ src, className, size = 56, rotate = 0 }: DoodleProps) => (
  <Image
    alt=""
    aria-hidden="true"
    className={`pointer-events-none absolute select-none ${className}`}
    height={size}
    src={src}
    style={{ '--float-rotate': `${String(rotate)}deg` } as CSSProperties}
    width={size}
  />
);

/** Three soft traffic-light dots for mini browser chrome. */
export const BrowserDots = () => (
  <span aria-hidden="true" className="flex shrink-0 items-center gap-1.5">
    <span className="bg-coral/70 size-2.5 rounded-full" />
    <span className="bg-sun size-2.5 rounded-full" />
    <span className="bg-sage size-2.5 rounded-full" />
  </span>
);
