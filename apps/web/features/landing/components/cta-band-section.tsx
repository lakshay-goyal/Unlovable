'use client';

import { ArrowUpIcon } from 'lucide-react';
import Image from 'next/image';
import { useCallback } from 'react';

import { focusHeroPrompt } from './hero/hero-prompt-focus';
import { Doodle } from './landing-decor';

import type { CSSProperties } from 'react';

const glassSquares = [
  {
    className: '-top-8 -left-10 h-24 w-28 sm:top-[12%] sm:left-[4%] sm:h-36 sm:w-44',
    rotate: -8,
    delay: '0s',
  },
  {
    className: 'bottom-[10%] left-[7%] hidden h-32 w-40 sm:block',
    rotate: 5,
    delay: '-2.5s',
  },
  {
    className:
      '-right-10 -bottom-8 h-24 w-28 sm:top-[10%] sm:right-[5%] sm:bottom-auto sm:h-36 sm:w-40',
    rotate: 7,
    delay: '-4s',
  },
  {
    className: 'right-[3%] bottom-[12%] hidden h-32 w-44 sm:block',
    rotate: -5,
    delay: '-1.2s',
  },
] as const;

export const CtaBandSection = () => {
  const handleStartBuildingClick = useCallback(() => {
    focusHeroPrompt();
  }, []);

  return (
    <section aria-labelledby="cta-heading" className="relative px-4 py-16 sm:px-6 sm:py-24">
      <Doodle
        className="animate-sway top-4 left-[10%] hidden md:block"
        size={52}
        src="/illustrations/daisy.svg"
      />

      <div className="bg-sky-deep shadow-lift relative mx-auto max-w-[1180px] overflow-hidden rounded-[40px]">
        <Image
          alt=""
          aria-hidden="true"
          className="object-cover"
          fill
          sizes="(min-width: 1180px) 1180px, 100vw"
          src="/illustrations/cta-sky.svg"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(60%_60%_at_50%_45%,rgb(63_134_212/0.35),transparent_75%)]"
        />

        {glassSquares.map((square) => (
          <div
            aria-hidden="true"
            className={`animate-float absolute rounded-[22px] border border-white/50 bg-white/20 shadow-[0_20px_50px_-20px_rgb(43_36_32/0.35)] backdrop-blur-md ${square.className}`}
            key={`${square.className}-${String(square.rotate)}`}
            style={
              {
                '--float-rotate': `${String(square.rotate)}deg`,
                animationDelay: square.delay,
                transform: `rotate(${String(square.rotate)}deg)`,
              } as CSSProperties
            }
          />
        ))}

        <div className="relative z-10 mx-auto flex max-w-[680px] flex-col items-center px-6 py-24 text-center sm:py-32">
          <h2
            className="font-display text-[44px] leading-[1.02] text-white [text-shadow:0_2px_30px_rgb(43_36_32/0.2)] sm:text-[72px]"
            id="cta-heading"
          >
            Make anything you <em className="italic">imagine</em>
          </h2>
          <p className="mt-4 max-w-[460px] text-[16px] leading-7 text-white/90 [text-shadow:0_1px_12px_rgb(43_36_32/0.2)] sm:text-[17px]">
            One sentence is all it takes. Unlovable plans it, builds it and hands you a live preview
            in minutes.
          </p>
          <button
            className="bg-paper text-ink shadow-lift focus-visible:shadow-glow mt-8 inline-flex h-12 items-center gap-2 rounded-full px-6 text-[15px] font-semibold transition duration-200 hover:-translate-y-0.5 hover:bg-white focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none motion-reduce:transition-none"
            onClick={handleStartBuildingClick}
            type="button"
          >
            Start building
            <span className="bg-coral flex size-7 items-center justify-center rounded-full text-white">
              <ArrowUpIcon aria-hidden="true" className="size-4" />
            </span>
          </button>
        </div>
      </div>
    </section>
  );
};
