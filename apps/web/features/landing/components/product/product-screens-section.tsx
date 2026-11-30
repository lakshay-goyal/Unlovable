import { CodeIcon, MonitorIcon, SmartphoneIcon } from 'lucide-react';
import Image from 'next/image';

import {
  BrowserDots,
  Doodle,
  landingContainerClassName,
  SectionIntro,
  toneChipClassNames,
} from '../landing-decor';

const phoneScreens = [
  {
    src: '/screens/MobileImage1.webp',
    width: 562,
    alt: 'Unlovable mobile app onboarding screen',
    className: 'z-10 -rotate-6 translate-y-6',
  },
  {
    src: '/screens/MobileImage2.webp',
    width: 461,
    alt: 'Unlovable mobile app screen',
    className: 'z-20 -mx-6 sm:-mx-8',
  },
  {
    src: '/screens/MobileImage3.webp',
    width: 461,
    alt: 'Unlovable mobile app screen',
    className: 'z-10 rotate-6 translate-y-6',
  },
] as const;

const highlights = [
  { icon: MonitorIcon, label: 'Web builder', tone: 'coral' },
  { icon: CodeIcon, label: 'Code + live preview', tone: 'sky' },
  { icon: SmartphoneIcon, label: 'Expo mobile app', tone: 'sage' },
] as const;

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

      <ul className="mt-6 flex flex-wrap items-center justify-center gap-2">
        {highlights.map((item) => (
          <li
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${toneChipClassNames[item.tone]}`}
            key={item.label}
          >
            <item.icon aria-hidden="true" className="size-3.5" />
            {item.label}
          </li>
        ))}
      </ul>

      <div className="mt-14 grid items-center gap-14 lg:grid-cols-[1.55fr_1fr] lg:gap-10">
        <div className="relative px-2 sm:px-6">
          <div
            aria-hidden="true"
            className="bg-paper shadow-soft ring-line absolute -top-6 left-0 hidden w-[62%] -rotate-[5deg] overflow-hidden rounded-[20px] p-1.5 opacity-90 ring-1 sm:block"
          >
            <Image
              alt=""
              className="h-auto w-full rounded-[15px]"
              height={1170}
              src="/screens/WebImage1.webp"
              width={1800}
            />
          </div>

          <figure className="bg-paper shadow-lift ring-line relative ml-auto overflow-hidden rounded-[26px] p-2 ring-1 sm:mt-16 sm:w-[90%]">
            <div className="flex items-center gap-3 px-3 py-2">
              <BrowserDots />
              <span className="bg-cream-deep text-ink-faint min-w-0 flex-1 truncate rounded-full px-3 py-1 text-center font-mono text-[11px]">
                unlovable.app/playground
              </span>
            </div>
            <Image
              alt="The Unlovable playground: builder chat on the left, generated file tree and code editor on the right"
              className="ring-line-soft h-auto w-full rounded-[18px] ring-1"
              height={1170}
              src="/screens/WebImage2.webp"
              width={1800}
            />
            <figcaption className="sr-only">Unlovable web playground</figcaption>
          </figure>
        </div>

        <div className="flex items-start justify-center pb-6">
          {phoneScreens.map((screen) => (
            <div
              className={`bg-ink shadow-lift relative w-[33%] max-w-[170px] rounded-[30px] p-1.5 sm:max-w-[200px] ${screen.className}`}
              key={screen.src}
            >
              <div className="bg-ink overflow-hidden rounded-[24px]">
                <Image
                  alt={screen.alt}
                  className="aspect-[461/1000] h-auto w-full object-cover object-top"
                  height={1000}
                  src={screen.src}
                  width={screen.width}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  </section>
);
