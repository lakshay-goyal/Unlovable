import type { CSSProperties, ReactNode } from "react";
import {
  ArrowRightIcon,
  ChevronDownIcon,
  FlameIcon,
  GlobeIcon,
  Grid3X3Icon,
  SearchIcon,
  SparklesIcon,
} from "lucide-react";

import { unlovableLandingConfig } from "../config/unlovable-landing-config";
import { cn } from "../lib/utils";

type UnlovableNavbarProps = {
  actions?: ReactNode;
  className?: string;
};

type UnlovableLandingPageProps = UnlovableNavbarProps & {
  announcementAction?: ReactNode;
};

const { colors, hero } = unlovableLandingConfig;

export function UnlovableLandingPage({
  actions,
  announcementAction,
}: UnlovableLandingPageProps) {
  return (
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
      <HeroSection />
    </main>
  );
}

export function UnlovableNavbar({ actions, className }: UnlovableNavbarProps) {
  return (
    <header
      className={cn(
        "relative z-20 mx-auto flex h-[112px] w-full max-w-[1088px] items-center justify-between px-[48px] max-md:h-20 max-md:px-2",
        className,
      )}
    >
      <a href="/" className="flex items-center gap-2 text-xl font-semibold">
        <FlameIcon
          className="size-6 fill-[var(--unlovable-orange)] text-[var(--unlovable-orange)]"
          aria-hidden="true"
          style={{ "--unlovable-orange": colors.orange } as CSSProperties}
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
            {"hasMenu" in item && item.hasMenu ? (
              <ChevronDownIcon className="size-3.5 text-[#8b8b8b]" />
            ) : null}
          </a>
        ))}
      </nav>

      <div className="flex items-center gap-4 max-md:gap-2">
        <div className="hidden items-center gap-1.5 text-sm text-[#222] sm:flex">
          <GithubMark />
          <span>{unlovableLandingConfig.brand.githubStars}</span>
        </div>
        {actions}
      </div>
    </header>
  );
}

function AnnouncementBar({ action }: { action?: ReactNode }) {
  return (
    <div
      className="mx-auto mt-3 flex h-10 w-full max-w-[1088px] items-center justify-center rounded-lg px-4 text-center text-sm text-white"
      style={{ backgroundColor: colors.orange }}
    >
      <span className="truncate">
        {unlovableLandingConfig.announcement.text}{" "}
        {action ?? (
          <a href="#" className="underline underline-offset-2">
            {unlovableLandingConfig.announcement.linkLabel}
          </a>
        )}
      </span>
    </div>
  );
}

function GithubMark() {
  return (
    <svg
      aria-hidden="true"
      className="size-4 text-[#9b9b9b]"
      fill="currentColor"
      viewBox="0 0 24 24"
    >
      <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.09 3.29 9.4 7.86 10.93.58.1.79-.25.79-.56v-2.03c-3.2.7-3.88-1.36-3.88-1.36-.53-1.34-1.29-1.69-1.29-1.69-1.05-.72.08-.71.08-.71 1.16.08 1.78 1.19 1.78 1.19 1.04 1.77 2.72 1.26 3.38.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.25.45-2.28 1.19-3.08-.12-.29-.52-1.46.11-3.04 0 0 .97-.31 3.17 1.18A10.9 10.9 0 0 1 12 6.17c.98 0 1.94.13 2.85.39 2.2-1.49 3.17-1.18 3.17-1.18.63 1.58.23 2.75.11 3.04.74.8 1.19 1.83 1.19 3.08 0 4.41-2.69 5.39-5.25 5.68.41.36.78 1.06.78 2.13v3.16c0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
    </svg>
  );
}

function HeroSection() {
  return (
    <section className="relative z-10 mx-auto min-h-[calc(100svh-164px)] w-full max-w-[1110px] px-4 pt-[154px] text-center max-md:min-h-[720px] max-md:pt-24">
      <DecorativeLayer />
      <div className="relative z-20 mx-auto flex max-w-[760px] flex-col items-center">
        <HeroBadge />
        <h1 className="mt-5 text-[42px] font-semibold leading-[1.04] tracking-normal text-[#2b2b2b] sm:text-[61px]">
          <span className="block">{hero.titleLineOne}</span>
          <span className="block text-[#ff4b0a]">{hero.titleLineTwo}</span>
        </h1>
        <p className="mt-5 text-[16px] leading-[1.45] text-[#252525]">
          <span className="block">{hero.descriptionLineOne}</span>
          <span className="block">
            {hero.descriptionLineTwo}{" "}
            <span className="rounded-md bg-[#eeeeec] px-1.5 py-0.5">
              {hero.descriptionHighlight}
            </span>
          </span>
        </p>
        <SearchPanel />
      </div>
      <BrowserPreview />
    </section>
  );
}

function HeroBadge() {
  return (
    <div className="inline-flex h-[27px] items-center gap-2 rounded-full border border-[#dededc] bg-[#f5f5f3] py-1 pl-3 pr-1 text-[13px] text-[#242424] shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
      <span>{hero.badge}</span>
      <span className="flex size-5 items-center justify-center rounded-full bg-[#202020] text-white">
        <ChevronDownIcon className="size-3 rotate-[-90deg]" />
      </span>
    </div>
  );
}

function SearchPanel() {
  return (
    <div
      className="mt-10 w-[min(552px,calc(100vw-32px))] rounded-[19px] border border-[#e5e5e3] bg-white p-2 text-left shadow-[0_22px_55px_rgba(36,36,36,0.12)]"
      style={{ boxShadow: colors.shadow }}
    >
      <div className="flex h-[54px] items-center gap-3 border-b border-[#eeeeec] px-3">
        <GlobeIcon className="size-4 text-[#b8b8b8]" aria-hidden="true" />
        <span className="text-[16px] text-[#a0a0a0]">
          {hero.inputPlaceholder}
        </span>
      </div>
      <div className="flex items-center justify-between gap-3 px-1 pt-2">
        <div className="flex h-9 items-center rounded-[10px] bg-[#f1f1ef] p-0.5 text-sm text-[#898989]">
          {unlovableLandingConfig.searchModes.map((mode) => (
            <button
              className={cn(
                "flex h-8 items-center gap-2 rounded-lg px-3 transition-colors",
                mode === "Scrape" && "bg-white text-[#252525] shadow-sm",
              )}
              key={mode}
              type="button"
            >
              {mode === "Search" ? <SearchIcon className="size-3.5" /> : null}
              {mode === "Scrape" ? (
                <Grid3X3Icon className="size-3.5 text-[#ff4b0a]" />
              ) : null}
              {mode === "Map" ? <Grid3X3Icon className="size-3.5" /> : null}
              {mode === "Crawl" ? <SparklesIcon className="size-3.5" /> : null}
              <span>{mode}</span>
            </button>
          ))}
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
  );
}

function BrowserPreview() {
  return (
    <div className="pointer-events-none absolute left-1/2 top-[531px] z-10 h-[390px] w-[min(1064px,calc(100vw-48px))] -translate-x-1/2 overflow-hidden rounded-[18px] border border-[#e7e7e5] bg-white/42 text-[#bbbbbb] shadow-[0_-18px_70px_rgba(255,255,255,0.95)] backdrop-blur-[1px] max-md:top-[560px]">
      <div className="absolute inset-x-0 top-0 h-[42px] rounded-t-[18px] border-b border-[#ececea] bg-white/35">
        <div className="absolute left-4 top-4 flex gap-2">
          <span className="size-2.5 rounded-full border border-[#dddddb]" />
          <span className="size-2.5 rounded-full border border-[#dddddb]" />
          <span className="size-2.5 rounded-full border border-[#dddddb]" />
        </div>
      </div>
      <div className="absolute left-2 right-2 top-[42px] h-[328px] rounded-[14px] border border-[#e9e9e7] bg-white/25">
        <div className="flex h-[68px] items-center border-b border-[#eeeeec] px-8">
          <span className="size-6 rounded-full border border-[#dfdfdd]" />
          <span className="ml-3 h-3 w-16 rounded-full border border-[#e2e2df]" />
          <span className="ml-6 rounded-md bg-[#eeeeec] px-2 py-1 font-mono text-xs">
            {unlovableLandingConfig.browserPreview.labelLeft}
          </span>
          <span className="ml-[86px] rounded-md bg-[#eeeeec] px-2 py-1 font-mono text-xs">
            {unlovableLandingConfig.browserPreview.labelCenter}
          </span>
          <div className="ml-6 hidden gap-3 md:flex">
            <span className="h-4 w-16 rounded-full border border-[#e2e2df]" />
            <span className="h-4 w-16 rounded-full border border-[#e2e2df]" />
            <span className="h-4 w-16 rounded-full border border-[#e2e2df]" />
            <span className="h-4 w-16 rounded-full border border-[#e2e2df]" />
          </div>
          <span className="ml-auto rounded-md bg-[#eeeeec] px-2 py-1 font-mono text-xs">
            {unlovableLandingConfig.browserPreview.labelRight}
          </span>
          <span className="ml-5 hidden h-6 w-[72px] rounded-full border border-[#e2e2df] md:block" />
        </div>
        <div className="grid h-[260px] grid-cols-[1fr_0.98fr] max-md:grid-cols-1">
          <div className="relative border-r border-[#eeeeec] bg-white/15 max-md:hidden">
            <span className="absolute left-[70px] top-11 rounded-md bg-[#eeeeec] px-2 py-1 font-mono text-xs">
              H1 Title
            </span>
            <span className="absolute left-[156px] top-10 h-8 w-36 rounded-lg border border-[#e5e5e3]" />
            <span className="absolute left-[316px] top-10 h-8 w-20 rounded-lg border border-[#e5e5e3]" />
            <span className="absolute left-[156px] top-[88px] h-8 w-24 rounded-lg border border-[#e5e5e3]" />
            <span className="absolute left-[272px] top-[88px] h-8 w-44 rounded-lg border border-[#e5e5e3]" />
            <span className="absolute left-[46px] top-[137px] rounded-md bg-[#eeeeec] px-2 py-1 font-mono text-xs">
              Description
            </span>
            <span className="absolute left-[156px] top-[144px] h-2 w-32 rounded-full border border-[#e5e5e3]" />
            <span className="absolute left-[292px] top-[144px] h-2 w-16 rounded-full border border-[#e5e5e3]" />
            <span className="absolute left-[366px] top-[144px] h-2 w-8 rounded-full border border-[#e5e5e3]" />
            <span className="absolute left-[56px] top-[196px] rounded-md bg-[#eeeeec] px-2 py-1 font-mono text-xs">
              CTA Button
            </span>
            <span className="absolute left-[156px] top-[196px] h-6 w-16 rounded-full border border-[#e5e5e3]" />
          </div>
          <div className="relative bg-white/20 font-mono text-[14px] leading-[1.65]">
            <div className="flex h-[42px] items-center gap-2 border-b border-[#eeeeec] px-4">
              <span className="size-3 rounded-full border border-[#e2e2df]" />
              <span className="size-3 rounded-full border border-[#e2e2df]" />
              <span className="size-3 rounded-full border border-[#e2e2df]" />
              <span className="ml-auto text-xs">
                {unlovableLandingConfig.browserPreview.jsonTitle}
              </span>
            </div>
            <pre className="p-5 text-[#d0d0ce]">
              <code>
                {`1  [
2    {
3      "url": `}
                <span className="text-[#ff4b0a]">{`"https://example.com"`}</span>
                {`,
4      "markdown": `}
                <span className="text-[#ff4b0a]">{`"# Getting Started..."`}</span>
                {`,
5      "json": { "title": `}
                <span className="text-[#ff4b0a]">{`"Guide"`}</span>
                {`, "docs": "..." },
6      "screenshot": `}
                <span className="text-[#ff4b0a]">
                  {`"https://example.com/hero.png"`}
                </span>
                {`
7    }
8  ]`}
              </code>
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}

function LandingGrid() {
  return (
    <div
      className="pointer-events-none absolute inset-0"
      style={{
        backgroundImage:
          "linear-gradient(to right, rgba(226,226,224,0.9) 1px, transparent 1px), linear-gradient(to bottom, rgba(226,226,224,0.9) 1px, transparent 1px)",
        backgroundPosition: "center top",
        backgroundSize: "101px 101px",
      }}
    >
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(247,247,246,0)_0,rgba(247,247,246,0)_34%,rgba(247,247,246,0.78)_62%,rgba(247,247,246,1)_86%)]" />
      <div className="absolute inset-x-0 top-0 h-[164px] bg-[#f7f7f6]" />
    </div>
  );
}

function DecorativeLayer() {
  return (
    <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
      <span className="absolute left-[16px] top-[16px] font-mono text-xs text-[#dddddb]">
        [ 200 OK ]
      </span>
      <span className="absolute right-[17px] top-[16px] font-mono text-xs text-[#dddddb]">
        [ SCRAPE ]
      </span>
      <span className="absolute bottom-[22px] left-[18px] font-mono text-xs text-[#dddddb]">
        [ .JSON ]
      </span>
      <span className="absolute bottom-[22px] right-[18px] font-mono text-xs text-[#dddddb]">
        [ .MD ]
      </span>
      <OrangeCompass className="left-[181px] top-[77px]" />
      <OrangeCompass className="right-[181px] top-[77px]" />
      <PixelCluster className="left-[125px] top-[324px]" />
      <PixelCluster className="right-[137px] top-[318px]" />
      <AsciiTexture className="left-[210px] top-[314px]" />
      <AsciiTexture className="right-[210px] top-[314px]" />
    </div>
  );
}

function OrangeCompass({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "absolute flex size-11 items-center justify-center rounded-full border border-[#e4e4e2]",
        className,
      )}
    >
      <span className="absolute h-px w-8 bg-[#eeeeec]" />
      <span className="absolute h-8 w-px bg-[#eeeeec]" />
      <span className="size-3 rotate-45 bg-[#ff4b0a] [clip-path:polygon(50%_0,62%_38%,100%_50%,62%_62%,50%_100%,38%_62%,0_50%,38%_38%)]" />
    </span>
  );
}

function PixelCluster({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "absolute grid grid-cols-4 gap-2 opacity-60",
        className,
      )}
    >
      {Array.from({ length: 16 }).map((_, index) => (
        <span
          className={cn(
            "size-3 bg-[#dfdfdd]",
            [1, 4, 6, 11, 13].includes(index) && "opacity-0",
          )}
          key={index}
        />
      ))}
    </span>
  );
}

function AsciiTexture({ className }: { className?: string }) {
  return (
    <pre
      className={cn(
        "absolute text-left font-mono text-[9px] leading-[1.1] text-[#cececb] opacity-65",
        className,
      )}
    >{`...  .    .  ..
..::---++xx--
(X+++-X+--
(XX++XX+--
(XX++X++---
-X++XX++---
+XX+XX++--`}</pre>
  );
}
