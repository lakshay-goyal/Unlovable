import type { CSSProperties, ReactNode } from "react";
import {
  ArrowRightIcon,
  BlocksIcon,
  ChevronDownIcon,
  FlameIcon,
  GlobeIcon,
  HammerIcon,
  ListChecksIcon,
} from "lucide-react";

import { unlovableLandingConfig } from "../config/unlovable-landing-config";
import { cn } from "../lib/utils";

type UnlovableNavbarProps = {
  actions?: ReactNode;
  className?: string;
};

type UnlovableLandingPageProps = UnlovableNavbarProps & {
  announcementAction?: ReactNode;
  heroSearchPanel?: ReactNode;
};

const { colors, hero } = unlovableLandingConfig;

export function UnlovableLandingPage({
  actions,
  announcementAction,
  heroSearchPanel,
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
      <HeroSection searchPanel={heroSearchPanel} />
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

      <div className="flex items-center gap-4 max-md:gap-2">{actions}</div>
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
          <a
            href={unlovableLandingConfig.announcement.linkHref}
            className="underline underline-offset-2"
          >
            {unlovableLandingConfig.announcement.linkLabel}
          </a>
        )}
      </span>
    </div>
  );
}

function HeroSection({ searchPanel }: { searchPanel?: ReactNode }) {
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
        {searchPanel ?? <SearchPanel />}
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
      className="mt-10 w-[min(680px,calc(100vw-32px))] rounded-[19px] border border-[#e5e5e3] bg-white p-2 text-left shadow-[0_22px_55px_rgba(36,36,36,0.12)]"
      style={{ boxShadow: colors.shadow }}
    >
      <div className="flex h-[64px] items-center gap-3 border-b border-[#eeeeec] px-3">
        <GlobeIcon className="size-4 text-[#b8b8b8]" aria-hidden="true" />
        <span className="text-[16px] text-[#a0a0a0]">
          {hero.inputPlaceholder}
        </span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 pt-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="landing-tech-stack">
            Tech stack
          </label>
          <div className="relative min-w-[142px] flex-1 sm:flex-none">
            <select
              className="h-9 w-full appearance-none rounded-[10px] border-0 bg-[#f1f1ef] py-0 pl-9 pr-8 text-sm font-medium text-[#252525] outline-none transition-colors hover:bg-[#ebebe8] focus-visible:ring-2 focus-visible:ring-[#ff4b0a]/25"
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
              className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-[#ff4b0a]"
              aria-hidden="true"
            />
            <ChevronDownIcon
              className="pointer-events-none absolute right-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[#898989]"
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
                  defaultChecked={mode === "Plan"}
                  id={`landing-build-mode-${mode.toLowerCase()}`}
                  name="landing-build-mode"
                  type="radio"
                  value={mode.toLowerCase()}
                />
                <span className="flex h-8 items-center gap-2 rounded-lg px-3 font-medium transition-colors peer-checked:bg-white peer-checked:text-[#252525] peer-checked:shadow-sm">
                  {mode === "Plan" ? (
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
                  {`"https://example.com/"`}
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
      className={cn("absolute grid grid-cols-4 gap-2 opacity-60", className)}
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
