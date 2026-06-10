import {
  ArrowRightIcon,
  BlocksIcon,
  ChevronDownIcon,
  FlameIcon,
  GlobeIcon,
  HammerIcon,
  ListChecksIcon,
} from 'lucide-react';

import { unlovableLandingConfig } from '../config/unlovable-landing-config';
import { cn } from '../lib/utils';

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

const { colors, hero } = unlovableLandingConfig;

export const UnlovableLandingPage = ({
  actions,
  announcementAction,
  belowHeroContent,
  heroSearchPanel,
}: UnlovableLandingPageProps) => (
    <main
      className="relative min-h-screen overflow-hidden"
      style={{
        backgroundColor: colors.page,
        color: colors.ink,
        fontFamily: unlovableLandingConfig.type.fontFamily,
      }}
    >
      <LandingGrid />
      <div className="relative z-10 mx-auto w-full max-w-[1110px] px-4">
        <AnnouncementBar action={announcementAction} />
        <UnlovableNavbar actions={actions} />
      </div>
      <HeroSection searchPanel={heroSearchPanel} />
      {belowHeroContent}
    </main>
  )

export const UnlovableNavbar = ({ actions, className }: UnlovableNavbarProps) => (
    <header
      className={cn(
        'relative z-20 mx-auto flex h-[112px] w-full max-w-[1088px] items-center justify-between px-[48px] max-md:h-20 max-md:px-2',
        className
      )}
    >
      <a href="/" className="flex items-center gap-2 text-xl font-semibold">
        <FlameIcon
          className="size-6 fill-[var(--unlovable-orange)] text-[var(--unlovable-orange)]"
          aria-hidden="true"
          style={{ '--unlovable-orange': colors.orange } as CSSProperties}
        />
        <span>{unlovableLandingConfig.brand.name}</span>
      </a>

      <nav
        className="hidden items-center gap-[29px] text-[14px] font-medium text-[#222] lg:flex"
        aria-label="Primary"
      >
        {unlovableLandingConfig.navItems.map((item) => (
          <a
            href="#"
            key={item.label}
            className="flex items-center gap-1.5 whitespace-nowrap transition-colors hover:text-[#ff4b0a]"
          >
            {item.label}
            {item.hasMenu === true ? (
              <ChevronDownIcon className="size-3.5 text-[#8b8b8b]" />
            ) : null}
          </a>
        ))}
      </nav>

      <div className="flex items-center gap-4 max-md:gap-2">{actions}</div>
    </header>
  )

const AnnouncementBar = ({ action }: { action?: ReactNode }) => (
    <div
      className="mx-auto mt-3 flex h-10 w-full max-w-[1088px] items-center justify-center rounded-lg px-4 text-center text-sm text-white"
      style={{ backgroundColor: colors.orange }}
    >
      <span className="truncate">
        {unlovableLandingConfig.announcement.text}{' '}
        {action ?? (
          <a
            href={unlovableLandingConfig.announcement.linkHref}
            className="underline underline-offset-2"
          >
            {unlovableLandingConfig.announcement.linkLabel}
          </a>
        )}
      </span>
    </div>
  )

const HeroSection = ({ searchPanel }: { searchPanel?: ReactNode }) => (
    <section className="relative z-10 mx-auto w-full max-w-[1110px] px-4 pt-[154px] pb-10 text-center max-md:pt-24">
      <DecorativeLayer />
      <div className="relative z-20 mx-auto flex max-w-[760px] flex-col items-center">
        <HeroBadge />
        <h1 className="mt-5 text-[42px] leading-[1.04] font-semibold tracking-normal text-[#2b2b2b] sm:text-[61px]">
          <span className="block">{hero.titleLineOne}</span>
          <span className="block text-[#ff4b0a]">{hero.titleLineTwo}</span>
        </h1>
        <p className="mt-5 text-[16px] leading-[1.45] text-[#252525]">
          <span className="block">{hero.descriptionLineOne}</span>
          <span className="block">
            {hero.descriptionLineTwo}{' '}
            <span className="rounded-md bg-[#eeeeec] px-1.5 py-0.5">
              {hero.descriptionHighlight}
            </span>
          </span>
        </p>
        {searchPanel ?? <SearchPanel />}
      </div>
      <BrowserPreview />
    </section>
  )

const HeroBadge = () => (
    <div className="inline-flex h-[27px] items-center gap-2 rounded-full border border-[#dededc] bg-[#f5f5f3] py-1 pr-1 pl-3 text-[13px] text-[#242424] shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
      <span>{hero.badge}</span>
      <span className="flex size-5 items-center justify-center rounded-full bg-[#202020] text-white">
        <ChevronDownIcon className="size-3 rotate-[-90deg]" />
      </span>
    </div>
  )

const SearchPanel = () => (
    <div
      className="mt-10 w-[min(680px,calc(100vw-32px))] rounded-[19px] border border-[#e5e5e3] bg-white p-2 text-left shadow-[0_22px_55px_rgba(36,36,36,0.12)]"
      style={{ boxShadow: colors.shadow }}
    >
      <div className="flex h-[64px] items-center gap-3 border-b border-[#eeeeec] px-3">
        <GlobeIcon className="size-4 text-[#b8b8b8]" aria-hidden="true" />
        <span className="text-[16px] text-[#a0a0a0]">{hero.inputPlaceholder}</span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 pt-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <div className="relative min-w-[142px] flex-1 sm:flex-none">
            <select
              aria-label="Tech stack"
              className="h-9 w-full appearance-none rounded-[10px] border-0 bg-[#f1f1ef] py-0 pr-8 pl-9 text-sm font-medium text-[#252525] transition-colors outline-none hover:bg-[#ebebe8] focus-visible:ring-2 focus-visible:ring-[#ff4b0a]/25"
              defaultValue="reactjs"
              id="landing-tech-stack"
            >
              {unlovableLandingConfig.techStacks.map((stack) => (
                <option key={stack.value} value={stack.value}>
                  {stack.label}
                </option>
              ))}
            </select>
            <BlocksIcon
              className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-[#ff4b0a]"
              aria-hidden="true"
            />
            <ChevronDownIcon
              className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-[#898989]"
              aria-hidden="true"
            />
          </div>
          <div className="flex h-9 items-center rounded-[10px] bg-[#f1f1ef] p-0.5 text-sm text-[#898989]">
            {unlovableLandingConfig.buildModes.map((mode) => (
              <label
                className="group/build-mode cursor-pointer"
                key={mode}
                htmlFor={`landing-build-mode-${mode.toLowerCase()}`}
              >
                <input
                  className="peer sr-only"
                  defaultChecked={mode === 'Plan'}
                  id={`landing-build-mode-${mode.toLowerCase()}`}
                  name="landing-build-mode"
                  type="radio"
                  value={mode.toLowerCase()}
                />
                <span className="flex h-8 items-center gap-2 rounded-lg px-3 font-medium transition-colors peer-checked:bg-white peer-checked:text-[#252525] peer-checked:shadow-sm">
                  {mode === 'Plan' ? (
                    <ListChecksIcon className="size-3.5 text-[#ff4b0a]" />
                  ) : (
                    <HammerIcon className="size-3.5" />
                  )}
                  <span>{mode}</span>
                </span>
              </label>
            ))}
          </div>
        </div>
        <button
          aria-label="Submit URL"
          className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-[#ff4b0a] text-white shadow-sm transition-colors hover:bg-[#e64205]"
          type="button"
        >
          <ArrowRightIcon className="size-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  )

const BrowserPreview = () => (
    <div
      aria-hidden="true"
      className="pointer-events-none relative z-10 mx-auto mt-14 w-[min(1064px,calc(100vw-48px))] overflow-hidden rounded-[18px] border border-[#e7e7e5] bg-white shadow-[0_22px_55px_rgba(36,36,36,0.08)]"
    >
      <div className="flex h-[42px] items-center border-b border-[#ececea] bg-[#fafaf9] px-4">
        <div className="flex gap-2">
          <span className="size-2.5 rounded-full border border-[#dddddb] bg-[#f5f5f3]" />
          <span className="size-2.5 rounded-full border border-[#dddddb] bg-[#f5f5f3]" />
          <span className="size-2.5 rounded-full border border-[#dddddb] bg-[#f5f5f3]" />
        </div>
        <div className="mx-auto hidden h-7 w-[min(420px,42vw)] rounded-full border border-[#e9e9e7] bg-white sm:block" />
      </div>
      <div className="border-b border-[#eeeeec] bg-white px-6 py-5 sm:px-8">
        <div className="flex items-center gap-3">
          <span className="size-7 rounded-full border border-[#e2e2df] bg-[#f7f7f6]" />
          <span className="h-3 w-20 rounded-full bg-[#eeeeec]" />
          <span className="hidden rounded-md bg-[#eeeeec] px-2 py-1 font-mono text-[11px] text-[#8b8b8b] sm:inline">
            {unlovableLandingConfig.browserPreview.labelLeft}
          </span>
          <span className="hidden rounded-md bg-[#eeeeec] px-2 py-1 font-mono text-[11px] text-[#8b8b8b] md:inline">
            {unlovableLandingConfig.browserPreview.labelCenter}
          </span>
          <span className="ml-auto hidden h-7 w-20 rounded-full border border-[#e2e2df] md:block" />
          <span className="hidden rounded-md bg-[#eeeeec] px-2 py-1 font-mono text-[11px] text-[#8b8b8b] md:inline">
            {unlovableLandingConfig.browserPreview.labelRight}
          </span>
        </div>
      </div>
      <div className="grid bg-[#fcfcfb] sm:grid-cols-2">
        <div className="space-y-4 border-[#eeeeec] p-6 sm:border-r sm:p-8">
          <div className="h-8 w-3/5 max-w-[220px] rounded-lg bg-[#eeeeec]" />
          <div className="space-y-2">
            <div className="h-2 w-full max-w-[320px] rounded-full bg-[#f1f1ef]" />
            <div className="h-2 w-4/5 max-w-[280px] rounded-full bg-[#f1f1ef]" />
            <div className="h-2 w-2/3 max-w-[220px] rounded-full bg-[#f1f1ef]" />
          </div>
          <div className="flex gap-3 pt-2">
            <span className="h-8 w-24 rounded-full bg-[#ff4b0a]/15" />
            <span className="h-8 w-24 rounded-full border border-[#e5e5e3] bg-white" />
          </div>
        </div>
        <div className="border-t border-[#eeeeec] p-6 sm:border-t-0 sm:p-8">
          <div className="mb-4 flex items-center justify-between">
            <span className="font-mono text-[11px] text-[#a4a4a4]">
              {unlovableLandingConfig.browserPreview.jsonTitle}
            </span>
            <div className="flex gap-1.5">
              <span className="size-2 rounded-full bg-[#eeeeec]" />
              <span className="size-2 rounded-full bg-[#eeeeec]" />
              <span className="size-2 rounded-full bg-[#eeeeec]" />
            </div>
          </div>
          <div className="space-y-2.5 rounded-[14px] border border-[#eeeeec] bg-white p-4 font-mono text-[12px] leading-6 text-[#c8c8c6]">
            <div>
              <span className="text-[#ff4b0a]">plan</span>
              <span>{' · title · sections · summary'}</span>
            </div>
            <div>
              <span className="text-[#ff4b0a]">code</span>
              <span>{' · files · actions · preview'}</span>
            </div>
            <div>
              <span className="text-[#ff4b0a]">stream</span>
              <span>{' · queued · running · completed'}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )

const LandingGrid = () => (
    <div
      className="pointer-events-none absolute inset-0"
      style={{
        backgroundImage:
          'linear-gradient(to right, rgba(226,226,224,0.9) 1px, transparent 1px), linear-gradient(to bottom, rgba(226,226,224,0.9) 1px, transparent 1px)',
        backgroundPosition: 'center top',
        backgroundSize: '101px 101px',
      }}
    >
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(247,247,246,0)_0,rgba(247,247,246,0)_34%,rgba(247,247,246,0.78)_62%,rgba(247,247,246,1)_86%)]" />
      <div className="absolute inset-x-0 top-0 h-[164px] bg-[#f7f7f6]" />
    </div>
  )

const DecorativeLayer = () => (
    <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
      <span className="absolute top-[16px] left-[16px] font-mono text-xs text-[#dddddb]">
        [ 200 OK ]
      </span>
      <span className="absolute top-[16px] right-[17px] font-mono text-xs text-[#dddddb]">
        [ SCRAPE ]
      </span>
      <span className="absolute bottom-[22px] left-[18px] font-mono text-xs text-[#dddddb]">
        [ .JSON ]
      </span>
      <span className="absolute right-[18px] bottom-[22px] font-mono text-xs text-[#dddddb]">
        [ .MD ]
      </span>
      <OrangeCompass className="top-[77px] left-[181px]" />
      <OrangeCompass className="top-[77px] right-[181px]" />
      <PixelCluster className="top-[324px] left-[125px]" />
      <PixelCluster className="top-[318px] right-[137px]" />
      <AsciiTexture className="top-[314px] left-[210px]" />
      <AsciiTexture className="top-[314px] right-[210px]" />
    </div>
  )

const OrangeCompass = ({ className }: { className?: string }) => (
    <span
      className={cn(
        'absolute flex size-11 items-center justify-center rounded-full border border-[#e4e4e2]',
        className
      )}
    >
      <span className="absolute h-px w-8 bg-[#eeeeec]" />
      <span className="absolute h-8 w-px bg-[#eeeeec]" />
      <span className="size-3 rotate-45 bg-[#ff4b0a] [clip-path:polygon(50%_0,62%_38%,100%_50%,62%_62%,50%_100%,38%_62%,0_50%,38%_38%)]" />
    </span>
  )

const PixelCluster = ({ className }: { className?: string }) => (
    <span className={cn('absolute grid grid-cols-4 gap-2 opacity-60', className)}>
      {Array.from({ length: 16 }).map((_, index) => (
        <span
          className={cn('size-3 bg-[#dfdfdd]', [1, 4, 6, 11, 13].includes(index) && 'opacity-0')}
          key={index}
        />
      ))}
    </span>
  )

const AsciiTexture = ({ className }: { className?: string }) => (
    <pre
      className={cn(
        'absolute text-left font-mono text-[9px] leading-[1.1] text-[#cececb] opacity-65',
        className
      )}
    >{`...  .    .  ..
..::---++xx--
(X+++-X+--
(XX++XX+--
(XX++X++---
-X++XX++---
+XX+XX++--`}
    </pre>
  )
