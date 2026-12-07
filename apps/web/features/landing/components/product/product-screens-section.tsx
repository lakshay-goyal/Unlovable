import { CheckIcon, MonitorIcon, SmartphoneIcon } from 'lucide-react';
import Image from 'next/image';

import {
  BrowserDots,
  Doodle,
  landingContainerClassName,
  SectionIntro,
  toneChipClassNames,
} from '../landing-decor';

import type { ProductPanelCopyProps } from '@repo/shared-types/web/features/landing/components/product/product-screens-section';

const webPoints = [
  'Builder chat streams every file as it is written',
  'File tree and code editor beside a live preview',
  'Ask for a change and it is applied in place',
] as const;

const mobilePoints = [
  'Describe an idea and pick a stack from your phone',
  'Watch each build step tick off live',
  'Get a notification when your app is ready',
] as const;

const phoneScreens = [
  {
    src: '/screens/MobileImage1.webp',
    width: 562,
    caption: 'Onboarding',
    alt: 'Unlovable mobile app onboarding screen',
    className: 'sm:translate-y-6',
  },
  {
    src: '/screens/MobileImage2.webp',
    width: 461,
    caption: 'Start a build',
    alt: 'Unlovable mobile app prompt screen with stack picker and idea suggestions',
    className: '',
  },
  {
    src: '/screens/MobileImage3.webp',
    width: 461,
    caption: 'Track progress',
    alt: 'Unlovable mobile app build progress screen with completed steps',
    className: 'sm:translate-y-6',
  },
] as const;

const panelClassName =
  'bg-paper/80 shadow-soft ring-line grid items-center gap-8 rounded-[32px] p-4 ring-1 backdrop-blur-sm sm:p-6 lg:gap-10 lg:p-8';

const PanelCopy = ({ icon: Icon, tone, label, title, points }: ProductPanelCopyProps) => (
  <div className="px-2 sm:px-0">
    <p
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${toneChipClassNames[tone]}`}
    >
      <Icon aria-hidden="true" className="size-3.5" />
      {label}
    </p>
    <h3 className="font-display text-ink mt-4 text-[30px] leading-[1.05] sm:text-[34px]">
      {title}
    </h3>
    <ul className="mt-5 space-y-3">
      {points.map((point) => (
        <li className="text-ink-soft flex items-start gap-2.5 text-[15px] leading-6" key={point}>
          <span
            className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full ${toneChipClassNames[tone]}`}
          >
            <CheckIcon aria-hidden="true" className="size-3" strokeWidth={3} />
          </span>
          {point}
        </li>
      ))}
    </ul>
  </div>
);

export const ProductScreensSection = () => (
  <section aria-labelledby="product-heading" className="relative scroll-mt-24 py-20 sm:py-28">
    <div
      aria-hidden="true"
      className="bg-aurora pointer-events-none absolute inset-x-0 top-10 bottom-10 opacity-80"
    />
    <Doodle
      className="animate-float-slow top-16 right-[8%] hidden lg:block"
      rotate={-8}
      size={72}
      src="/illustrations/mascot-sun.svg"
    />

    <div className={landingContainerClassName}>
      <SectionIntro
        description="This is Unlovable itself: chat, plan, streamed files and a live preview side by side on the web, plus a companion Expo app to prompt and track builds from your phone."
        eyebrow="The real product"
        headingId="product-heading"
        title={
          <>
            One builder, on <em className="italic">web</em> and <em className="italic">mobile</em>
          </>
        }
        tone="sky"
      />

      <div className="mt-14 space-y-6">
        <article className={`${panelClassName} lg:grid-cols-[300px_1fr]`}>
          <PanelCopy
            icon={MonitorIcon}
            label="On the web"
            points={webPoints}
            title="Chat, code and preview in one tab"
            tone="coral"
          />

          <figure className="bg-coral-soft/50 rounded-[24px] p-3 sm:p-5">
            <div className="bg-paper shadow-lift ring-line overflow-hidden rounded-[18px] ring-1">
              <div className="border-line-soft flex items-center gap-3 border-b px-3 py-2.5">
                <BrowserDots />
                <span className="bg-cream-deep text-ink-faint min-w-0 flex-1 truncate rounded-full px-3 py-1 text-center font-mono text-[11px]">
                  unlovable.app/playground
                </span>
                <span aria-hidden="true" className="hidden w-[42px] sm:block" />
              </div>
              {/* Crops the capture's black top bar and home-indicator pill. */}
              <div className="relative aspect-[1800/1090] overflow-hidden">
                <Image
                  alt="The Unlovable playground: builder chat on the left, generated file tree and code editor on the right"
                  className="object-cover object-[50%_51%]"
                  fill
                  sizes="(min-width: 1180px) 780px, (min-width: 1024px) 66vw, 100vw"
                  src="/screens/WebImage2.webp"
                />
              </div>
            </div>
            <figcaption className="sr-only">Unlovable web playground</figcaption>
          </figure>
        </article>

        <article className={`${panelClassName} lg:grid-cols-[1fr_300px]`}>
          <div className="lg:order-last">
            <PanelCopy
              icon={SmartphoneIcon}
              label="On your phone"
              points={mobilePoints}
              title="Prompt and track builds on the go"
              tone="sage"
            />
          </div>

          <div className="bg-sage-soft/50 rounded-[24px] px-3 pt-8 pb-6 sm:px-8 sm:pt-10 sm:pb-12">
            <ul className="mx-auto flex max-w-[640px] items-start justify-center gap-3 sm:gap-6">
              {phoneScreens.map((screen) => (
                <li
                  className={`flex w-1/3 max-w-[190px] flex-col items-center ${screen.className}`}
                  key={screen.src}
                >
                  <div className="bg-ink shadow-lift w-full rounded-[26px] p-1.5 sm:rounded-[30px]">
                    <div className="overflow-hidden rounded-[21px] sm:rounded-[24px]">
                      <Image
                        alt={screen.alt}
                        className="aspect-[461/1000] h-auto w-full object-cover object-top"
                        height={1000}
                        sizes="(min-width: 640px) 190px, 30vw"
                        src={screen.src}
                        width={screen.width}
                      />
                    </div>
                  </div>
                  <p className="text-ink-soft mt-3 text-center text-[12px] font-semibold sm:text-[13px]">
                    {screen.caption}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </article>
      </div>
    </div>
  </section>
);
