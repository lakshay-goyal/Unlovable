import type { ShowcaseProject } from '@repo/shared-types/web/features/landing/components/product/showcase-gallery-section';

// Sample prompts for the "See what people are building" section. Each one is written as a full
// brief (pages, sections, real copy and data, palette, type and interactions) because the more
// concrete the prompt, the better the generated UI. Every prompt stays under the 2,000-character
// prompt limit (PLAN_PROMPT_MAX_CHARACTERS); `showcase-prompts.test.ts` checks it.

/** Gallery cards with a preview image in `public/showcase/<slug>.svg`. */
export const showcaseProjects: readonly ShowcaseProject[] = [
  {
    slug: 'bakery',
    title: 'Crumb & Co.',
    kind: 'Neighbourhood bakery',
    url: 'crumb-and-co.unlovable.app',
    prompt:
      "Build a warm, hand-crafted website for Crumb & Co., a neighbourhood sourdough bakery. Pages: Home, Menu, Order ahead and Our story. Home has a sticky nav with the logo, links and an 'Order ahead' button; a hero with the headline 'Bread worth waking up for', a line about baking since 5am, hand-drawn bread illustrations and a 4.9-star badge from 1,200 neighbours; a 'Today's bake' card grid (country sourdough $6.50, seeded rye $5.80, cardamom bun $3.90, almond croissant $4.20) with sold-out states; an order-ahead section with a pickup date, 30-minute time slots and a basket summary; opening hours with a map card; three customer reviews; and a scrolling footer ribbon of baked goods. Style: cream background (#FBF4E9), chocolate-brown text (#4A2C1A) and terracotta accents, a rounded serif for headings with a friendly sans for body, soft paper-grain texture, generous spacing and gentle hover lifts. Fully responsive with accessible contrast and visible focus states.",
    techStack: 'nextjs',
    tone: 'coral',
  },
  {
    slug: 'travel',
    title: 'Wanderlust',
    kind: 'Trip planner',
    url: 'wanderlust.unlovable.app',
    prompt:
      "Build a dreamy landing page for Wanderlust, a boutique travel agency that plans small-group trips. Sections: a transparent nav over the hero (Destinations, Experiences, Journal, Sign in); a full-bleed hero with a sunset gradient sky (peach #FFB38A to dusk violet #6B4E9B), layered mountain silhouettes and a sailboat on the sea, the headline 'Go where the map runs out' and a rounded search bar with destination, dates and travellers fields plus a 'Find trips' button; a 'Trending escapes' row of six destination cards (Lofoten, Patagonia, Kyoto, Amalfi, Banff, Zanzibar) with image, nights, starting price and a save heart; a three-step 'How it works' strip; a traveller testimonial carousel; a newsletter card offering a free packing list; and a footer. Typography: an elegant display serif for headlines and a clean geometric sans for UI. Add gentle parallax on the hero layers, cards that lift on hover, and stack the search fields vertically on mobile.",
    techStack: 'reactjs',
    tone: 'sky',
  },
  {
    slug: 'saas-dashboard',
    title: 'Pulse',
    kind: 'Analytics dashboard',
    url: 'pulse.unlovable.app',
    prompt:
      "Build a dark-mode landing page for Pulse, an AI analytics product that explains changes in your metrics. Sections: a nav with logo, Product, Pricing, Docs and a 'Start free' button; a hero with the headline 'Analytics that explain themselves', a supporting line, two CTAs and a large product preview showing KPI cards (Revenue $482k +12.4%, Active users 38,210, Churn 2.1%), a revenue line chart, a top-channels bar chart and an AI anomaly alert ('Signups from Germany up 38% after Tuesday's launch'); a customer logo strip; a three-feature grid (anomaly detection, plain-English summaries, Slack alerts); a pricing table with Starter, Growth and Scale tiers and a monthly/yearly toggle; an FAQ accordion; and a footer. Style: deep navy background (#0B1020), purple-to-cyan gradient glows, glassy cards with 1px borders, a crisp sans with tabular numbers, subtle chart animations on scroll and WCAG AA contrast throughout.",
    techStack: 'nextjs',
    tone: 'lilac',
  },
  {
    slug: 'portfolio',
    title: 'Mira Studio',
    kind: 'Designer portfolio',
    url: 'mira-studio.unlovable.app',
    prompt:
      "Build an editorial portfolio for Mira Studio, an independent brand designer. Sections: a minimal nav with the name, Work, About and Contact; a hero with huge 'Bold by default' display type, a rotating circular 'Available for projects' badge and three tilted artwork cards; a numbered 'Selected work' grid of six case studies (title, client, year and discipline tags) where each opens a case-study page with a hero image, the challenge, process images and results; an about section with a portrait, short bio and services (branding, packaging, editorial, motion); a client logo row; and a large 'Let's make something loud' contact block with email and social links. Style: off-white background (#F6F4EF), near-black text, electric blue (#2F3BFF) and bright yellow (#FFE14D) accents, an oversized grotesk display font with tight letter-spacing, visible grid lines, and image previews that follow the cursor over the work list (disabled for reduced motion).",
    techStack: 'reactjs',
    tone: 'blush',
  },
  {
    slug: 'fitness',
    title: 'Bloom Fitness',
    kind: 'Boutique gym',
    url: 'bloom-fitness.unlovable.app',
    prompt:
      "Build a high-energy website for Bloom Fitness, a boutique gym with strength, HIIT and spin classes. Sections: a bold nav with a 'Book a class' button; a hero with an italic 'FEEL THE BLOOM' headline over a red-orange gradient (#FF3D2E to #FF8A00) with lime-green (#C6FF3D) accents, a kettlebell illustration and stat cards (calories burned 612, heart rate 148 bpm, streak 9 days); a scrolling band of class types; a weekly class schedule with day tabs and class cards showing time, coach, intensity and spots left, with a 'Book' button and a booked state; membership plans (Drop-in $25, Unlimited $129/mo, Student $89/mo); coach profiles; member success stories; and a footer with location and hours. Style: a condensed athletic display font, chunky buttons, diagonal section dividers and punchy micro-animations. On mobile the schedule becomes a swipeable list.",
    techStack: 'nextjs',
    tone: 'sage',
  },
  {
    slug: 'music-festival',
    title: 'Sunwave Festival',
    kind: 'Summer festival',
    url: 'sunwave.unlovable.app',
    prompt:
      "Build a vibrant website for Sunwave, a three-day desert music festival running July 17-19. Sections: a nav with Lineup, Stages, Tickets, Info and a 'Get tickets' button; a poster-style hero with a giant 'SUNWAVE' title, a purple-to-pink sunset (#5B2A86 to #FF5FA2), a striped sun, palm silhouettes, the dates and a countdown timer; a lineup grid grouped by day with headliners in large type and a genre filter; an interactive stages map with three stages (Mirage, Oasis, Dune) showing set times on hover or tap; ticket tiers (Early bird $149, General $199, VIP $349) with perks and a sold-out state; an FAQ about camping, transport and accessibility; and a footer with socials. Style: retro 70s poster typography, film-grain texture, warm gradients, bold rounded cards, a sticky ticket button on mobile and reduced-motion support for the animated sun.",
    techStack: 'reactjs',
    tone: 'sun',
  },
  {
    slug: 'plant-shop',
    title: 'Leafy',
    kind: 'Plant shop',
    url: 'leafy.unlovable.app',
    prompt:
      "Build a friendly online plant shop called Leafy with Home, Shop, Product and Cart pages. Home: a nav with search and a cart count badge; a hero with the headline 'Grow a little jungle at home', an illustrated monstera and a plant search bar; a three-question plant-finder quiz (light, pets, time for care) that recommends plants; product cards for Snake plant $24, Pothos $18, Fiddle-leaf fig $48 and Bunny cactus $14 with rating, care level and a pet-safe badge; a 'New to plants?' care-guide strip; and reviews. Shop: filters for light, size, price and pet-safe, plus sorting and an empty state when nothing matches. Product: an image gallery, pot size and colour options, care instructions and add to cart. Cart: line items, quantity steppers, a free-shipping progress bar and an order summary. Style: soft cream (#FAF6EE) and leafy green (#2F6B4F), rounded friendly type, botanical line illustrations and gentle hover states.",
    techStack: 'nextjs',
    tone: 'sage',
  },
  {
    slug: 'finance-app',
    title: 'Penny',
    kind: 'Budgeting app',
    url: 'penny.unlovable.app',
    prompt:
      "Build a friendly personal budgeting mobile app called Penny. Screens: onboarding with three swipeable cards ending in 'Money stuff, made friendly' and a Get started button; Home with a balance card ($4,280.55), a round-up savings badge (+$12.40 this week), a spending donut by category, a weekly bar chart and recent transactions; Budgets with category progress bars (Groceries $320 of $400, Eating out $145 of $150 flagged as nearly over, Transport $60 of $120); Goals with auto-save goals (Japan trip 62%, Emergency fund 35%) and an add-goal bottom sheet; and Settings with Face ID, notifications and currency. Navigation: a bottom tab bar (Home, Budgets, Goals, Settings). Style: warm cream background, coral and teal accents, rounded cards with soft shadows, a friendly rounded font, large tap targets and safe-area aware layouts. Use realistic seed data instead of a bank connection.",
    techStack: 'react-native',
    tone: 'sky',
  },
];
