'use client';

import { SparklesIcon } from 'lucide-react';
import Image from 'next/image';
import { useCallback } from 'react';

import { focusHeroPrompt } from '../hero/hero-prompt-focus';
import {
  Doodle,
  landingContainerClassName,
  SectionIntro,
  toneChipClassNames,
} from '../landing-decor';

import type { ShowcaseProject } from '@repo/shared-types/web/features/landing/components/product/showcase-gallery-section';

const showcaseProjects: readonly ShowcaseProject[] = [
  {
    slug: 'bakery',
    title: 'Crumb & Co.',
    kind: 'Neighbourhood bakery',
    url: 'crumb-and-co.unlovable.app',
    prompt:
      "A cozy neighbourhood bakery website with a warm cream-and-brown palette, hand-drawn illustrated breads, a hero headline like 'Bread worth waking up for', an order-ahead section, a daily-bake card with prices, a 4.9-star review badge and a scrolling footer ribbon of baked goods.",
    stack: 'Next.js',
    tone: 'coral',
  },
  {
    slug: 'travel',
    title: 'Wanderlust',
    kind: 'Trip planner',
    url: 'wanderlust.unlovable.app',
    prompt:
      "A dreamy travel-agency landing page with a sunset sky gradient, layered mountains and a sailboat on the sea, a bold 'Go where the map runs out' headline, a rounded search bar for destination, dates and travellers, and a 'Trending escapes' destination card row.",
    stack: 'React',
    tone: 'sky',
  },
  {
    slug: 'saas-dashboard',
    title: 'Pulse',
    kind: 'Analytics dashboard',
    url: 'pulse.unlovable.app',
    prompt:
      "A dark-mode SaaS analytics landing page with a deep navy background, purple-to-cyan gradient glows, a headline like 'Analytics that explain themselves', KPI stat cards for revenue, active users and churn, a revenue line chart, a top-channels bar chart and an AI anomaly-alert badge.",
    stack: 'Next.js',
    tone: 'lilac',
  },
  {
    slug: 'portfolio',
    title: 'Mira Studio',
    kind: 'Designer portfolio',
    url: 'mira-studio.unlovable.app',
    prompt:
      "A minimal editorial designer portfolio with huge 'Bold by default' display typography, an off-white background with electric blue and bright yellow accents, a rotating 'Available for projects' badge, tilted artwork cards and a numbered 'Selected work' case-study grid.",
    stack: 'React',
    tone: 'blush',
  },
  {
    slug: 'fitness',
    title: 'Bloom Fitness',
    kind: 'Boutique gym',
    url: 'bloom-fitness.unlovable.app',
    prompt:
      "A high-energy boutique gym website with a bold red-orange gradient, an italic 'FEEL THE BLOOM' headline, lime-green accents, a kettlebell illustration, live stat cards for calories burned and heart rate, a class schedule and a scrolling band of class types.",
    stack: 'Next.js',
    tone: 'sage',
  },
  {
    slug: 'music-festival',
    title: 'Sunwave Festival',
    kind: 'Summer festival',
    url: 'sunwave.unlovable.app',
    prompt:
      "A vibrant summer music-festival site with a purple-to-pink desert sunset, a striped sun and palm silhouettes, a giant poster-style 'SUNWAVE' title, the event dates and headliners, a stages map, ticket tiers and an early-bird pass call-to-action.",
    stack: 'React',
    tone: 'sun',
  },
  {
    slug: 'plant-shop',
    title: 'Leafy',
    kind: 'Plant shop',
    url: 'leafy.unlovable.app',
    prompt:
      "A friendly plant shop website with a soft cream-and-green palette, a 'Grow a little jungle at home' headline, a plant search bar, a plant-finder quiz, an illustrated monstera, and product cards for snake plant, pothos, fiddle-leaf fig and bunny cactus with prices and a pet-safe badge.",
    stack: 'Next.js',
    tone: 'sage',
  },
  {
    slug: 'finance-app',
    title: 'Penny',
    kind: 'Budgeting app',
    url: 'penny.unlovable.app',
    prompt:
      "A friendly personal budgeting app landing page with a warm cream palette, a 'Money stuff, made friendly' headline, a round-up savings badge, app-store buttons, feature tiles for smart budgets, auto-save goals and security, and a phone mockup showing a balance card, spending donut and weekly chart.",
    stack: 'React Native',
    tone: 'sky',
  },
];

const ShowcaseCard = ({ project, index }: { project: ShowcaseProject; index: number }) => {
  const handleRemixClick = useCallback(() => {
    focusHeroPrompt(project.prompt);
  }, [project.prompt]);

  return (
    <li className={index >= 4 ? 'hidden sm:block' : undefined}>
      <button
        aria-label={`Remix the ${project.title} prompt: ${project.prompt}`}
        className="group bg-paper shadow-soft ring-line hover:shadow-lift focus-visible:shadow-glow focus-visible:ring-coral flex h-full w-full flex-col overflow-hidden rounded-[28px] text-left ring-1 transition duration-300 ease-out hover:-translate-y-1.5 focus-visible:outline-none motion-reduce:transition-none motion-reduce:hover:transform-none"
        onClick={handleRemixClick}
        type="button"
      >
        <span className="bg-cream-deep relative block aspect-[3/2] overflow-hidden">
          <Image
            alt={`${project.title} website generated by Unlovable`}
            className="h-full w-full object-cover object-top transition-transform duration-500 ease-out group-hover:scale-[1.04] motion-reduce:transition-none"
            height={800}
            src={`/showcase/${project.slug}.svg`}
            width={1200}
          />
          <span
            aria-hidden="true"
            className="from-ink/25 absolute inset-0 bg-gradient-to-t via-transparent to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100 group-focus-visible:opacity-100"
          />
          <span className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-300 group-hover:opacity-100 group-focus-visible:opacity-100">
            <span className="glass text-ink shadow-soft inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold">
              <SparklesIcon aria-hidden="true" className="text-coral size-4" />
              Remix prompt
            </span>
          </span>
        </span>

        <span className="flex flex-1 flex-col px-5 pt-5 pb-5">
          <span className="font-display text-ink text-[24px] leading-none">{project.title}</span>
          <span className="text-ink-faint mt-1.5 text-xs font-medium">{project.kind}</span>
          <span className="text-ink-soft mt-3 line-clamp-2 text-[13px] leading-5">
            “{project.prompt}”
          </span>

          <span className="flex flex-1 items-end pt-4">
            <span
              className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${toneChipClassNames[project.tone]}`}
            >
              {project.stack}
            </span>
          </span>
        </span>
      </button>
    </li>
  );
};

export const ShowcaseGallerySection = () => (
  <section
    aria-labelledby="showcase-heading"
    className="relative scroll-mt-24 overflow-hidden py-20 sm:py-28"
    id="showcase"
  >
    <Doodle
      className="animate-sway top-24 left-[4%] hidden lg:block"
      size={64}
      src="/illustrations/daisy.svg"
    />
    <Doodle
      className="animate-float top-40 right-[5%] hidden lg:block"
      rotate={12}
      size={44}
      src="/illustrations/sparkle.svg"
    />

    <div className={landingContainerClassName}>
      <SectionIntro
        description="Every one of these started as a single sentence. Tap a card to drop its prompt into the box above and make it your own."
        eyebrow="Made with Unlovable"
        headingId="showcase-heading"
        title={
          <>
            See what people are <em className="italic">building</em>
          </>
        }
        tone="coral"
      />

      <ul className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {showcaseProjects.map((project, index) => (
          <ShowcaseCard index={index} key={project.slug} project={project} />
        ))}
      </ul>
    </div>
  </section>
);
