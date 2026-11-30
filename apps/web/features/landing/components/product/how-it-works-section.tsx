import Image from 'next/image';

import { landingContainerClassName, SectionIntro } from '../landing-decor';

const steps = [
  {
    number: '01',
    title: 'Prompt',
    description: 'Describe the app in your own words and pick a stack.',
    mascot: '/illustrations/mascot-sun.svg',
    circleClassName: 'bg-coral-soft',
    badgeClassName: 'bg-coral text-white',
    rotateClassName: 'lg:-rotate-2',
  },
  {
    number: '02',
    title: 'Plan',
    description: 'Review a structured plan, tweak it, then approve.',
    mascot: '/illustrations/mascot-blob.svg',
    circleClassName: 'bg-lilac-soft',
    badgeClassName: 'bg-lilac-deep text-white',
    rotateClassName: 'lg:rotate-1',
  },
  {
    number: '03',
    title: 'Build',
    description: 'Watch real files stream in, one component at a time.',
    mascot: '/illustrations/mascot-star.svg',
    circleClassName: 'bg-sky-soft',
    badgeClassName: 'bg-sky-deep text-white',
    rotateClassName: 'lg:-rotate-1',
  },
  {
    number: '04',
    title: 'Preview',
    description: 'Click around a live sandbox and keep refining in chat.',
    mascot: '/illustrations/daisy.svg',
    circleClassName: 'bg-sage-soft',
    badgeClassName: 'bg-sage-deep text-white',
    rotateClassName: 'lg:rotate-2',
  },
] as const;

export const HowItWorksSection = () => (
  <section
    aria-labelledby="how-it-works-heading"
    className="relative scroll-mt-24 py-20 sm:py-24"
    id="how-it-works"
  >
    <div className={landingContainerClassName}>
      <SectionIntro
        description="Four friendly steps from a sentence to a running app."
        eyebrow="How it works"
        headingId="how-it-works-heading"
        title={
          <>
            Prompt, plan, build, <em className="italic">play.</em>
          </>
        }
        tone="sun"
      />

      <div className="relative mt-14">
        <svg
          aria-hidden="true"
          className="text-line absolute top-[64px] left-[12%] hidden h-10 w-[76%] lg:block"
          fill="none"
          preserveAspectRatio="none"
          viewBox="0 0 800 40"
        >
          <path
            d="M0 20 C 100 0, 166 40, 266 20 S 433 0, 533 20 S 700 40, 800 20"
            stroke="currentColor"
            strokeDasharray="6 10"
            strokeLinecap="round"
            strokeWidth="3"
          />
        </svg>

        <ol className="relative grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((step) => (
            <li
              className={`bg-paper shadow-soft ring-line hover:shadow-lift flex flex-col items-center rounded-[28px] px-6 pt-6 pb-7 text-center ring-1 transition duration-300 motion-reduce:transition-none lg:hover:rotate-0 ${step.rotateClassName}`}
              key={step.number}
            >
              <span
                className={`relative flex size-[88px] items-center justify-center rounded-full ${step.circleClassName}`}
              >
                <Image
                  alt=""
                  aria-hidden="true"
                  className="animate-float size-16"
                  height={64}
                  src={step.mascot}
                  width={64}
                />
                <span
                  className={`shadow-soft absolute -top-1 -right-1 inline-flex size-8 items-center justify-center rounded-full font-mono text-[11px] font-semibold ${step.badgeClassName}`}
                >
                  {step.number}
                </span>
              </span>
              <h3 className="font-display text-ink mt-5 text-[30px] leading-none">{step.title}</h3>
              <p className="text-ink-soft mt-2 text-sm leading-6">{step.description}</p>
            </li>
          ))}
        </ol>
      </div>
    </div>
  </section>
);
