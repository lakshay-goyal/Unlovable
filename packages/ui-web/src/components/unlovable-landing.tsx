import { ArrowRightIcon, FlameIcon, Flower2Icon, MenuIcon, XIcon } from 'lucide-react';

import { unlovableLandingConfig } from '../config/unlovable-landing-config';
import { cn } from '../lib/utils';

import { UnlovableFooter } from './unlovable-footer';

import type { CSSProperties, ReactNode } from 'react';

interface UnlovableNavbarProps {
  actions?: ReactNode;
  className?: string;
}

type UnlovableLandingPageProps = UnlovableNavbarProps & {
  announcementAction?: ReactNode;
  belowHeroContent?: ReactNode;
  heroSearchPanel?: ReactNode;
};

const { brand, hero, navItems } = unlovableLandingConfig;

export const UnlovableLandingPage = ({
  actions,
  announcementAction,
  belowHeroContent,
  heroSearchPanel,
}: UnlovableLandingPageProps) => (
  <main
    id="top"
    className="bg-cream text-ink selection:bg-coral-soft relative min-h-screen overflow-x-clip"
  >
    <UnlovableNavbar actions={actions} />
    <HeroSection announcementAction={announcementAction} searchPanel={heroSearchPanel} />
    <div className="relative">{belowHeroContent}</div>
    <UnlovableFooter />
    <div aria-hidden="true" className="bg-grain pointer-events-none fixed inset-0 z-[70]" />
  </main>
);

/* -------------------------------------------------------------------------- */
/* Navbar                                                                      */
/* -------------------------------------------------------------------------- */

export const UnlovableNavbar = ({ actions, className }: UnlovableNavbarProps) => (
  <header className={cn('sticky top-0 z-50 w-full px-3 pt-3 sm:px-4', className)}>
    <div className="bg-paper/85 shadow-soft relative mx-auto flex h-14 w-full max-w-[1080px] items-center justify-between gap-3 rounded-full border border-white/80 pr-2 pl-2.5 backdrop-blur-xl backdrop-saturate-150 sm:pl-3">
      <UnlovableLogo />

      <nav
        aria-label="Primary"
        className="absolute left-1/2 hidden -translate-x-1/2 items-center gap-1 lg:flex"
      >
        {navItems.map((item) => (
          <a
            className="text-ink-soft hover:bg-cream-deep/70 hover:text-ink focus-visible:shadow-glow rounded-full px-3.5 py-2 text-sm font-medium whitespace-nowrap transition-colors outline-none"
            href={item.href ?? '#'}
            key={item.label}
          >
            {item.label}
          </a>
        ))}
      </nav>

      <div className="flex items-center gap-1.5 sm:gap-2">
        {actions}
        <MobileNav />
      </div>
    </div>
  </header>
);

export const UnlovableLogo = ({ className }: { className?: string }) => (
  <a
    aria-label={`${brand.name} home`}
    className={cn(
      'group/logo focus-visible:shadow-glow flex items-center gap-2 rounded-full pr-2 outline-none',
      className
    )}
    href="/"
  >
    <span className="bg-coral flex size-9 -rotate-6 items-center justify-center rounded-[12px] text-white shadow-[inset_0_-2px_0_rgb(0_0_0/0.12)] transition-transform duration-300 group-hover/logo:rotate-6">
      <FlameIcon aria-hidden="true" className="fill-sun size-5 text-white" />
    </span>
    <span className="font-display text-ink text-[26px] leading-none tracking-tight">
      {brand.name}
    </span>
  </a>
);

const MobileNav = () => (
  <details className="group/menu relative lg:hidden">
    <summary
      aria-label="Toggle navigation menu"
      className="text-ink-soft hover:bg-cream-deep hover:text-ink focus-visible:shadow-glow flex size-9 cursor-pointer list-none items-center justify-center rounded-full transition-colors outline-none [&::-webkit-details-marker]:hidden"
    >
      <MenuIcon aria-hidden="true" className="size-5 group-open/menu:hidden" />
      <XIcon aria-hidden="true" className="hidden size-5 group-open/menu:block" />
    </summary>
    <nav
      aria-label="Mobile"
      className="border-line bg-paper shadow-lift absolute top-[calc(100%+14px)] right-0 flex w-56 flex-col gap-0.5 rounded-[22px] border p-2"
    >
      {navItems.map((item) => (
        <a
          className="text-ink-soft hover:bg-cream-deep hover:text-ink focus-visible:shadow-glow rounded-2xl px-3.5 py-2.5 text-[15px] font-medium transition-colors outline-none"
          href={item.href ?? '#'}
          key={item.label}
        >
          {item.label}
        </a>
      ))}
    </nav>
  </details>
);

/* -------------------------------------------------------------------------- */
/* Hero                                                                        */
/* -------------------------------------------------------------------------- */

const HeroSection = ({
  announcementAction,
  searchPanel,
}: {
  announcementAction?: ReactNode;
  searchPanel?: ReactNode;
}) => (
  <section
    aria-labelledby="hero-title"
    className="relative isolate -mt-[68px] flex min-h-[92svh] flex-col items-center justify-center overflow-hidden px-4 pt-[132px] pb-32 text-center sm:pb-40"
  >
    <HeroBackdrop />
    <HeroDecor />

    <div className="relative z-10 mx-auto flex w-full max-w-[820px] flex-col items-center">
      {announcementAction ?? <HeroBadge />}
      <h1
        className="font-display text-ink mt-6 text-[52px] leading-[0.95] tracking-[-0.01em] text-balance sm:text-[72px] lg:text-[88px]"
        id="hero-title"
      >
        {hero.titleLead}{' '}
        <em className="text-coral relative inline-block italic">
          {hero.titleEmphasis}
          <svg
            aria-hidden="true"
            className="text-sun absolute -bottom-1 left-0 h-3 w-full sm:-bottom-2 sm:h-4"
            fill="none"
            preserveAspectRatio="none"
            viewBox="0 0 200 16"
          >
            <path
              d="M3 11C40 4 80 3 118 6s58 5 79 1"
              stroke="currentColor"
              strokeLinecap="round"
              strokeWidth="5"
            />
          </svg>
        </em>
        {hero.titleTail}
      </h1>
      <p className="text-ink-soft mt-6 max-w-[560px] text-[17px] leading-relaxed text-pretty sm:text-lg">
        {hero.subtitle}
      </p>
      {searchPanel}
    </div>
  </section>
);

const HeroBadge = () => (
  <a
    className="glass group/badge text-ink shadow-soft hover:shadow-lift focus-visible:shadow-glow inline-flex h-9 items-center gap-2 rounded-full py-1 pr-1.5 pl-2 text-[13px] font-medium transition-shadow outline-none"
    href={unlovableLandingConfig.announcement.linkHref}
  >
    <span className="bg-sun-soft text-coral flex size-6 items-center justify-center rounded-full">
      <Flower2Icon aria-hidden="true" className="size-3.5" />
    </span>
    <span>{hero.badge}</span>
    <span className="bg-coral-soft text-coral-deep flex size-6 items-center justify-center rounded-full transition-transform group-hover/badge:translate-x-0.5">
      <ArrowRightIcon aria-hidden="true" className="size-3.5" />
    </span>
  </a>
);

const HeroBackdrop = () => (
  <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
    <div className="absolute inset-0 bg-[linear-gradient(to_bottom,var(--color-sky-soft),var(--color-cream))]" />
    <img
      alt=""
      className="absolute inset-0 size-full object-cover object-bottom"
      decoding="async"
      src="/illustrations/hero-meadow.svg"
    />
    <img
      alt=""
      className="animate-drift absolute top-[4%] left-[-15%] w-[130%] max-w-none opacity-90 [animation-direction:alternate]"
      src="/illustrations/clouds-layer.svg"
    />
    <img
      alt=""
      className="animate-drift absolute top-[22%] left-[-5%] hidden w-[70%] max-w-none opacity-60 [animation-direction:alternate-reverse] [animation-duration:95s] md:block"
      src="/illustrations/clouds-layer.svg"
    />
    {/* Soft cream halo behind the copy so the headline stays readable over the sky. */}
    <div className="absolute inset-x-0 top-[12%] mx-auto h-[70%] max-w-[980px] bg-[radial-gradient(closest-side,color-mix(in_srgb,var(--color-cream)_78%,transparent),color-mix(in_srgb,var(--color-cream)_35%,transparent)_55%,transparent)]" />
    {/* Blend the meadow into the cream page so the next section continues seamlessly. */}
    <div className="to-cream absolute inset-x-0 bottom-0 h-28 bg-gradient-to-b from-transparent" />
  </div>
);

interface DecorItem {
  src: string;
  className: string;
  rotate: string;
}

const heroDecor: DecorItem[] = [
  {
    src: '/illustrations/daisy.svg',
    className: 'top-[20%] left-[6%] w-20 animate-float xl:left-[10%]',
    rotate: '-8deg',
  },
  {
    src: '/illustrations/sparkle.svg',
    className: 'top-[36%] left-[16%] w-10 animate-float-slow',
    rotate: '0deg',
  },
  {
    src: '/illustrations/tulip.svg',
    className: 'top-[24%] right-[7%] w-20 animate-float-slow xl:right-[11%]',
    rotate: '10deg',
  },
  {
    src: '/illustrations/sparkle.svg',
    className: 'top-[46%] right-[15%] w-8 animate-float [animation-delay:-3s]',
    rotate: '15deg',
  },
  {
    src: '/illustrations/daisy.svg',
    className: 'bottom-[22%] left-[11%] w-14 animate-float [animation-delay:-2s]',
    rotate: '12deg',
  },
];

const HeroDecor = () => (
  <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-[5] hidden lg:block">
    {heroDecor.map((item) => (
      <img
        alt=""
        className={cn(
          'absolute h-auto drop-shadow-[0_8px_14px_rgb(43_36_32/0.12)]',
          item.className
        )}
        key={item.className}
        src={item.src}
        style={{ '--float-rotate': item.rotate } as CSSProperties}
      />
    ))}
  </div>
);
