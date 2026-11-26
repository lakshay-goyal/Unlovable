import { CheckIcon, FileCodeIcon, PlayIcon } from 'lucide-react';
import Image from 'next/image';

import { BrowserDots, Doodle, landingContainerClassName, SectionIntro } from './landing-decor';

import type { ReactNode } from 'react';

interface BentoCardProps {
  className: string;
  accent: string;
  titleLead: string;
  titleRest: string;
  description: string;
  wide?: boolean;
  children: ReactNode;
}

const BentoCard = ({
  className,
  accent,
  titleLead,
  titleRest,
  description,
  wide = false,
  children,
}: BentoCardProps) => (
  <article
    className={`group hover:shadow-lift relative flex flex-col overflow-hidden rounded-[32px] p-6 ring-1 ring-white/70 transition duration-300 hover:-translate-y-1 motion-reduce:transition-none motion-reduce:hover:transform-none sm:p-8 ${wide ? 'md:flex-row-reverse md:items-end md:gap-10' : ''} ${className}`}
  >
    <div className={`relative flex-1 ${wide ? 'min-h-[190px]' : 'min-h-[210px]'}`}>{children}</div>
    <div className={`relative mt-6 ${wide ? 'md:mt-0 md:max-w-[380px]' : ''}`}>
      <h3 className="font-display text-[30px] leading-[1.02] sm:text-[34px]">
        <span className={accent}>{titleLead}</span>
        <br />
        <span className="text-ink">{titleRest}</span>
      </h3>
      <p className="text-ink-soft mt-3 max-w-[440px] text-[15px] leading-6">{description}</p>
    </div>
  </article>
);

const Mascot = ({ src, className, size }: { src: string; className: string; size: number }) => (
  <Image
    alt=""
    aria-hidden="true"
    className={`pointer-events-none absolute select-none ${className}`}
    height={size}
    src={src}
    width={size}
  />
);

const planSteps = ['Hero with seasonal specials', 'Menu grid · 12 items', 'Pre-order form + email'];

const PlanIllustration = () => (
  <>
    <Mascot
      className="animate-float bottom-0 left-0 sm:left-4"
      size={96}
      src="/illustrations/mascot-blob.svg"
    />
    <Mascot className="animate-sway top-0 left-[38%]" size={26} src="/illustrations/sparkle.svg" />
    <div className="bg-paper shadow-soft absolute top-2 right-0 w-[min(100%,290px)] rotate-[2deg] rounded-[20px] p-4 transition-transform duration-300 group-hover:rotate-0">
      <div className="flex items-center justify-between">
        <p className="text-lilac-deep text-[11px] font-semibold tracking-wide uppercase">
          Plan · Crumb &amp; Co.
        </p>
        <span className="bg-lilac-soft text-lilac-deep rounded-full px-2 py-0.5 text-[10px] font-semibold">
          3 pages
        </span>
      </div>
      <ul className="mt-3 space-y-2">
        {planSteps.map((step) => (
          <li className="text-ink flex items-center gap-2 text-[13px]" key={step}>
            <span className="bg-sage flex size-4 shrink-0 items-center justify-center rounded-full text-white">
              <CheckIcon aria-hidden="true" className="size-3" strokeWidth={3} />
            </span>
            {step}
          </li>
        ))}
      </ul>
      <div className="mt-4 flex items-center justify-end gap-2">
        <span className="bg-cream-deep text-ink-soft rounded-full px-3 py-1 text-[11px] font-medium">
          Edit
        </span>
        <span className="bg-coral rounded-full px-3 py-1 text-[11px] font-semibold text-white">
          Approve plan
        </span>
      </div>
    </div>
  </>
);

const ChatIllustration = () => (
  <>
    <Mascot
      className="animate-float-slow bottom-0 left-2"
      size={84}
      src="/illustrations/mascot-star.svg"
    />
    <div className="relative ml-auto flex max-w-[330px] flex-col gap-2.5">
      <p className="bg-sky-deep shadow-soft ml-auto max-w-[250px] rounded-[18px] rounded-br-md px-4 py-2.5 text-[13px] leading-5 text-white">
        Add a pricing section with three tiers
      </p>
      <p className="bg-paper text-ink shadow-soft mr-auto max-w-[240px] rounded-[18px] rounded-bl-md px-4 py-2.5 text-[13px] leading-5">
        Done! Added pricing with a highlighted Pro plan ✨
      </p>
      <div className="bg-paper shadow-soft mt-1 ml-auto grid w-[240px] grid-cols-3 gap-1.5 rounded-[16px] p-2.5">
        {['Free', 'Pro', 'Team'].map((tier) => (
          <div
            className={`rounded-[10px] px-1.5 py-2 text-center ${tier === 'Pro' ? 'bg-sky-soft ring-sky ring-1' : 'bg-cream'}`}
            key={tier}
          >
            <p className="text-ink text-[10px] font-semibold">{tier}</p>
            <div className="bg-line mx-auto mt-1.5 h-1 w-8 rounded-full" />
            <div className="bg-line mx-auto mt-1 h-1 w-6 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  </>
);

const streamedFiles = [
  { name: 'package.json', done: true },
  { name: 'tailwind.config.js', done: true },
  { name: 'src/App.tsx', done: false },
] as const;

const StreamIllustration = () => (
  <div className="bg-paper shadow-soft relative mx-auto w-full max-w-[280px] rounded-[20px] p-3">
    <p className="text-ink-faint px-1 font-mono text-[10px]">codegen · streaming</p>
    <ul className="mt-2 space-y-1.5">
      {streamedFiles.map((file) => (
        <li
          className="bg-sun-soft/70 flex items-center gap-2 rounded-[12px] px-2.5 py-2"
          key={file.name}
        >
          <FileCodeIcon aria-hidden="true" className="text-ink-soft size-3.5 shrink-0" />
          <span className="text-ink min-w-0 flex-1 truncate font-mono text-[11px]">
            {file.name}
          </span>
          {file.done ? (
            <CheckIcon aria-hidden="true" className="text-sage-deep size-3.5" strokeWidth={3} />
          ) : (
            <span className="animate-shimmer h-1.5 w-12 rounded-full bg-[linear-gradient(90deg,var(--color-sun-soft),var(--color-sun),var(--color-sun-soft))] bg-[length:200%_100%]" />
          )}
        </li>
      ))}
    </ul>
    <Mascot
      className="animate-float -right-3 -bottom-5"
      size={58}
      src="/illustrations/mascot-sun.svg"
    />
  </div>
);

const PreviewIllustration = () => (
  <div className="bg-paper shadow-soft relative mx-auto w-full max-w-[280px] overflow-hidden rounded-[20px]">
    <div className="border-line-soft flex items-center gap-2 border-b px-3 py-2">
      <BrowserDots />
      <span className="bg-sage-soft text-sage-deep ml-auto inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold">
        <span className="bg-sage size-1.5 animate-pulse rounded-full" />
        Preview ready
      </span>
    </div>
    <div className="space-y-2 p-3">
      <div className="h-14 rounded-[12px] bg-[linear-gradient(120deg,var(--color-sage-soft),var(--color-sky-soft))]" />
      <div className="grid grid-cols-3 gap-1.5">
        <div className="bg-cream-deep h-8 rounded-[8px]" />
        <div className="bg-cream-deep h-8 rounded-[8px]" />
        <div className="bg-cream-deep h-8 rounded-[8px]" />
      </div>
      <div className="bg-line h-1.5 w-2/3 rounded-full" />
    </div>
    <Mascot className="animate-sway right-2 bottom-2" size={34} src="/illustrations/daisy.svg" />
  </div>
);

const stacks = [
  { label: 'Next.js', className: 'bg-paper text-ink -rotate-3' },
  { label: 'React + Vite', className: 'bg-sky-soft text-sky-deep rotate-2' },
  { label: 'React Native', className: 'bg-paper text-ink rotate-[-1deg]' },
  { label: 'Tailwind', className: 'bg-sage-soft text-sage-deep rotate-3' },
] as const;

const StackIllustration = () => (
  <div className="relative flex h-full flex-wrap content-center items-center justify-center gap-2.5 px-2">
    {stacks.map((stack) => (
      <span
        className={`shadow-soft rounded-full px-4 py-2 text-sm font-semibold transition-transform duration-300 group-hover:rotate-0 ${stack.className}`}
        key={stack.label}
      >
        {stack.label}
      </span>
    ))}
    <Mascot className="animate-float top-0 left-2" size={30} src="/illustrations/sparkle.svg" />
  </div>
);

const historyItems = [
  { title: 'Crumb & Co. bakery', meta: 'Built · 2 days ago', dot: 'bg-coral' },
  { title: 'Pulse analytics', meta: 'Built · last week', dot: 'bg-lilac' },
  { title: 'Leafy plant shop', meta: 'Plan saved · 3 weeks ago', dot: 'bg-sage' },
] as const;

const HistoryIllustration = () => (
  <div className="relative flex h-full flex-col gap-2 sm:pr-24">
    {historyItems.map((item, index) => (
      <div
        className="bg-paper shadow-soft flex items-center gap-3 rounded-[16px] px-3.5 py-2.5"
        key={item.title}
        style={{ marginLeft: `${String(index * 14)}px` }}
      >
        <span className={`size-2.5 shrink-0 rounded-full ${item.dot}`} />
        <span className="min-w-0 flex-1">
          <span className="text-ink block truncate text-[13px] font-semibold">{item.title}</span>
          <span className="text-ink-faint block text-[11px]">{item.meta}</span>
        </span>
        <span className="bg-coral-soft text-coral-deep inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold">
          <PlayIcon aria-hidden="true" className="size-3" />
          Replay
        </span>
      </div>
    ))}
    <Mascot
      className="animate-float-slow right-0 bottom-0 hidden sm:block"
      size={88}
      src="/illustrations/mascot-blob.svg"
    />
  </div>
);

export const FeaturesBentoSection = () => (
  <section
    aria-labelledby="features-heading"
    className="relative scroll-mt-24 py-20 sm:py-28"
    id="features"
  >
    <div aria-hidden="true" className="bg-dots absolute inset-0 opacity-60" />
    <Doodle
      className="animate-float top-20 left-[6%] hidden lg:block"
      rotate={-10}
      size={40}
      src="/illustrations/sparkle.svg"
    />
    <Doodle
      className="animate-sway right-[4%] bottom-24 hidden lg:block"
      size={60}
      src="/illustrations/tulip.svg"
    />

    <div className={landingContainerClassName}>
      <SectionIntro
        description="Unlovable plans first, streams real code, and runs it in a live sandbox, then lets you keep refining everything through chat."
        eyebrow="Features"
        headingId="features-heading"
        title={
          <>
            Modern apps <em className="italic">by default.</em>
          </>
        }
        tone="lilac"
      />

      <div className="mt-14 grid gap-5 md:grid-cols-6">
        <BentoCard
          accent="text-lilac-deep"
          className="bg-lilac-soft md:col-span-3"
          description="Unlovable drafts a structured plan (pages, sections, data) and waits for your approval before writing a single line of code."
          titleLead="Plan first,"
          titleRest="then build."
        >
          <PlanIllustration />
        </BentoCard>

        <BentoCard
          accent="text-sky-deep"
          className="bg-sky-soft md:col-span-3"
          description="Ask for a new section, a different palette or a fixed bug. The builder chat edits the generated project for you."
          titleLead="Edit everything"
          titleRest="through chat."
        >
          <ChatIllustration />
        </BentoCard>

        <BentoCard
          accent="text-coral-deep"
          className="bg-sun-soft md:col-span-2"
          description="Files stream in as the model writes them, so you watch your project assemble in real time."
          titleLead="Code that"
          titleRest="streams in."
        >
          <StreamIllustration />
        </BentoCard>

        <BentoCard
          accent="text-sage-deep"
          className="bg-sage-soft md:col-span-2"
          description="Every build boots in an isolated E2B sandbox with a live, clickable preview of the real app."
          titleLead="Live previews"
          titleRest="in a sandbox."
        >
          <PreviewIllustration />
        </BentoCard>

        <BentoCard
          accent="text-lilac-deep"
          className="bg-blush-soft md:col-span-2"
          description="Pick Next.js, React or React Native per project. Same prompt box, the stack you actually ship."
          titleLead="Web or mobile,"
          titleRest="your call."
        >
          <StackIllustration />
        </BentoCard>

        <BentoCard
          accent="text-coral-deep"
          className="bg-coral-soft md:col-span-6"
          description="Every finished artifact is saved to S3, so you can reopen any project and replay its build, files and preview included."
          titleLead="Pick up right"
          titleRest="where you left off."
          wide
        >
          <HistoryIllustration />
        </BentoCard>
      </div>
    </div>
  </section>
);
