import type {
  ShowcaseIdea,
  ShowcaseIdeaCategory,
  ShowcaseProject,
} from '@repo/shared-types/web/features/landing/components/product/showcase-gallery-section';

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

export const showcaseIdeaCategoryLabels: Record<ShowcaseIdeaCategory, string> = {
  websites: 'Websites',
  'web-apps': 'Web apps',
  stores: 'Stores',
  mobile: 'Mobile apps',
};

/** Text-only prompt ideas listed under the gallery. */
export const showcaseIdeas: readonly ShowcaseIdea[] = [
  {
    slug: 'dental-clinic',
    title: 'Brightside Dental',
    category: 'websites',
    techStack: 'nextjs',
    tone: 'sky',
    prompt:
      "Build a calm, trustworthy website for Brightside Dental, a family dental clinic. Sections: a nav with Services, Our team, Pricing, Patient info and a 'Book a visit' button; a hero with the headline 'Gentle care for every smile', a photo-style illustration of a bright treatment room and a 4.9 Google rating badge; service cards (check-ups, cleaning, whitening, Invisalign, emergency care) with starting prices; a three-step online booking flow (choose service, pick a dentist and time slot, enter details) with a confirmation state; dentist profiles; insurance logos; patient reviews; an FAQ; and a footer with hours, address and a map. Style: soft white and mint (#E8F6F1) with a deep teal primary (#0F6E6E), a rounded humanist sans, airy spacing and accessible, high-contrast forms.",
  },
  {
    slug: 'wedding',
    title: 'Ana & Leo',
    category: 'websites',
    techStack: 'reactjs',
    tone: 'blush',
    prompt:
      "Build an elegant wedding website for Ana & Leo, getting married on 14 June in Sintra, Portugal. Sections: a hero with their names in a large script-and-serif lockup, the date, the venue and a countdown; 'Our story' as a short illustrated timeline; a weekend schedule (welcome drinks, ceremony, dinner, Sunday brunch) with times, places and dress codes; travel and stay with three hotel cards and airport tips; an RSVP form (name, attending yes or no, guest count, meal choice, dietary notes, song request) with validation and a thank-you state; a gift registry with a honeymoon fund progress bar; a photo gallery; and a FAQ. Style: ivory background, sage green and dusty rose accents, a delicate serif with a script accent font, botanical line drawings, thin dividers and soft fade-in on scroll.",
  },
  {
    slug: 'ramen-bar',
    title: 'Noodle Theory',
    category: 'websites',
    techStack: 'nextjs',
    tone: 'coral',
    prompt:
      "Build a moody website for Noodle Theory, a late-night ramen bar. Sections: a hero with a dark backdrop, a steaming bowl illustration, the headline 'Slurp responsibly' and buttons for 'Reserve a seat' and 'Order pickup'; a menu with tabs (Ramen, Small plates, Drinks) and items with descriptions, prices, spice level and vegan tags, for example Tonkotsu $16, Spicy miso $17 and Shoyu chicken $15; a reservation widget with party size, date and 15-minute slots that shows fully booked times as disabled; a chef's story; Instagram-style photo grid; opening hours (5pm to 2am); and a footer with address and map. Style: near-black (#121212) background, warm red (#E63B2E) and cream accents, a bold Japanese-inspired display font, neon-sign glow on headings and smooth tab transitions.",
  },
  {
    slug: 'animal-shelter',
    title: 'Second Chance Paws',
    category: 'websites',
    techStack: 'nextjs',
    tone: 'sun',
    prompt:
      "Build a heart-warming website for Second Chance Paws, a non-profit animal shelter. Sections: a hero with the headline 'Your new best friend is waiting', a playful dog and cat illustration and buttons for 'Adopt' and 'Donate'; an adoptable pets grid with filters for species, age, size and good-with-kids, where each card shows photo, name, age, a short personality line and a favourite heart; a pet detail page with gallery, story, health notes and an adoption inquiry form; an impact strip (1,240 pets rehomed, 380 volunteers, 96% adoption success); a donation section with preset amounts ($15, $40, $100, custom) and a monthly toggle; volunteer opportunities; and success stories. Style: sunny yellow (#FFD44D) and warm brown on cream, a chunky friendly rounded font, paw-print accents and bouncy but restrained hover animations.",
  },
  {
    slug: 'dev-conference',
    title: 'DevSummit 2027',
    category: 'websites',
    techStack: 'reactjs',
    tone: 'lilac',
    prompt:
      "Build a sharp event website for DevSummit 2027, a two-day developer conference in Berlin on 9-10 April. Sections: a hero with the event name, dates, venue, a countdown and 'Get your ticket' and 'Call for papers' buttons over an animated grid background; a speakers grid of twelve speakers with photo, name, company and talk title, opening a modal with bio and socials; a two-day agenda with day tabs, tracks (Frontend, AI, Platform) and time slots that can be saved to a personal schedule; ticket tiers (Student 99 EUR, Standard 399 EUR, Team pack 1,690 EUR) with a sold-out state; sponsors in tiers; venue and travel info; and a FAQ. Style: dark charcoal with an electric lime (#C8FF00) accent, a monospace accent font paired with a modern sans, code-inspired details and keyboard-friendly navigation.",
  },
  {
    slug: 'kanban-board',
    title: 'Tasklane',
    category: 'web-apps',
    techStack: 'reactjs',
    tone: 'sky',
    prompt:
      "Build a project management web app called Tasklane. Layout: a collapsible left sidebar with workspace switcher, projects list and 'New project' button; a top bar with search, filters, view switcher (Board, List, Calendar) and user avatar. Board view: columns Backlog, To do, In progress, Review and Done with drag-and-drop task cards showing title, labels, priority, due date, assignee avatars, comment count and checklist progress. Clicking a card opens a side panel with description, subtasks, activity log, comments and a due date picker. Include a 'New task' dialog with validation, empty column states, a toast after moving a task and keyboard shortcuts (N for new task, / for search). Seed a 'Website relaunch' project with about 15 realistic tasks. Style: clean white surfaces, slate text and a confident blue primary (#3366FF), an Inter-like sans, compact density and smooth drag animations.",
  },
  {
    slug: 'crm-dashboard',
    title: 'Pipeline CRM',
    category: 'web-apps',
    techStack: 'nextjs',
    tone: 'sage',
    prompt:
      "Build a sales CRM dashboard called Pipeline for small B2B teams. Pages: Dashboard, Deals, Contacts and Settings, with a sidebar nav. Dashboard: KPI cards (Pipeline value $1.28M, Won this month $184k, Win rate 32%, Average deal $14.2k), a revenue-by-month area chart, a deals-by-stage funnel, a 'Deals closing this week' table and an activity feed. Deals: a kanban pipeline (Lead, Qualified, Proposal, Negotiation, Won, Lost) with deal cards showing company, value, owner and days in stage. Contacts: a searchable, sortable table with pagination, status badges and a contact detail drawer with notes and an email timeline. Include loading skeletons, empty states and a command palette (Cmd+K). Style: light theme with a deep green primary (#14532D), neutral greys, a crisp sans with tabular numbers and a dense but readable layout.",
  },
  {
    slug: 'habit-tracker',
    title: 'Streaks',
    category: 'web-apps',
    techStack: 'reactjs',
    tone: 'blush',
    prompt:
      "Build a playful habit tracker web app called Streaks. Screens: Today, a list of habits (Drink water, Read 20 pages, Meditate, Walk 8k steps, No phone after 10pm) each with an icon, a tap-to-complete ring and the current streak with a flame; a weekly overview with a seven-day check grid and a completion percentage; a habit detail with a calendar heatmap for the last three months, best streak and notes; a 'New habit' form with name, icon, colour, frequency (daily or chosen weekdays) and reminder time; and an empty state for first-time users. Celebrate completions with a small confetti burst and a toast. Style: pastel palette (peach, lavender, mint) on an off-white background, a rounded bubbly font, big friendly buttons, soft shadows and smooth spring animations that respect reduced motion. Save habits in local storage.",
  },
  {
    slug: 'meal-planner',
    title: 'Plateful',
    category: 'web-apps',
    techStack: 'nextjs',
    tone: 'coral',
    prompt:
      "Build a weekly meal planner web app called Plateful. Pages: Plan, Recipes, Grocery list. Plan: a Monday-to-Sunday grid with breakfast, lunch and dinner slots where recipes can be dragged in, plus daily calorie and protein totals. Recipes: a searchable card grid with filters (vegetarian, under 30 minutes, high protein) and recipe cards showing photo, time, calories and tags; a recipe detail page with ingredients that scale by servings, numbered steps and a 'Add to plan' button. Grocery list: generated from the week's plan, grouped by aisle (Produce, Dairy, Pantry), with checkboxes, quantities merged across recipes and a 'Copy list' button. Seed 12 realistic recipes. Style: warm off-white with tomato red (#E8553E) and basil green accents, a friendly serif for headings, food-photo cards and clear empty states.",
  },
  {
    slug: 'online-course',
    title: 'Learnly',
    category: 'web-apps',
    techStack: 'nextjs',
    tone: 'lilac',
    prompt:
      "Build an online learning platform called Learnly. Pages: a catalog with search, category chips (Design, Code, Business, Data) and course cards showing thumbnail, instructor, rating, duration, level and price; a course detail page with a trailer area, 'What you'll learn' checklist, a collapsible curriculum of modules and lessons with durations, instructor bio, reviews and a sticky enroll card; and a learning view with a video player area, a lesson sidebar with completion ticks, notes, a progress bar, and next/previous lesson buttons. Add a student dashboard with 'Continue learning' cards, weekly learning streak and earned certificates. Style: clean white with an indigo primary (#4F46E5) and warm yellow highlights, a friendly geometric sans, rounded cards and clear progress indicators. Use seed data for six courses.",
  },
  {
    slug: 'real-estate',
    title: 'Nestfinder',
    category: 'web-apps',
    techStack: 'nextjs',
    tone: 'sky',
    prompt:
      "Build a property search web app called Nestfinder. Home: a hero with the headline 'Find the place that feels like home' and a search bar with location, buy or rent toggle, price range and bedrooms. Search results: a split view with a filter bar (price, beds, baths, property type, pets allowed), a sortable list of listing cards (photo carousel, price, beds, baths, square metres, neighbourhood, save heart) and a map panel with price pins that highlight the matching card on hover; on mobile the map becomes a toggle. Listing detail: a photo gallery, key facts, description, amenities, a mortgage calculator and a 'Request a viewing' form with date picker. Seed 20 listings across three neighbourhoods. Style: crisp white with a navy primary (#1E3A5F) and soft sand accents, an elegant sans, large photography and subtle card shadows.",
  },
  {
    slug: 'sneaker-store',
    title: 'Kicks Lab',
    category: 'stores',
    techStack: 'nextjs',
    tone: 'sun',
    prompt:
      "Build a bold e-commerce store for Kicks Lab, a streetwear sneaker shop. Pages: Home, Shop, Product and Cart. Home: a hero with a huge floating sneaker, the headline 'Built for the streets' and a 'Shop the drop' button; a 'Fresh drops' carousel; shop-by-brand tiles; and a limited-release countdown banner. Shop: product grid with filters (brand, size, colour, price) and sorting. Product: a 360-style image gallery with thumbnails, colourway swatches, a size selector with out-of-stock sizes disabled, size guide modal, price ($180), add to cart and 'You may also like'. Cart: a slide-over drawer with line items, quantity, promo code field and checkout summary. Style: off-black and white with a hot yellow (#FFE600) accent, a heavy condensed display font, high-contrast product photography and snappy hover zooms.",
  },
  {
    slug: 'coffee-subscription',
    title: 'Daily Grind',
    category: 'stores',
    techStack: 'reactjs',
    tone: 'coral',
    prompt:
      "Build a coffee subscription store called Daily Grind. Sections: a hero with the headline 'Fresh beans, on your schedule', a coffee bag illustration and a 'Build your box' button; a three-step subscription builder (choose roast: light, medium or dark; choose grind and bag size; choose delivery every 1, 2 or 4 weeks) with a live price summary and a 'Subscribe' button; a coffee catalog with origin, tasting notes, roast level meter and price; a 'How it works' strip; a comparison of one-time purchase versus subscription savings (save 15%); reviews; and a FAQ about pausing and cancelling. Style: espresso brown (#3B2416), latte cream and a burnt orange accent, a characterful serif headline font with a clean sans for body, kraft-paper textures and warm, tactile buttons.",
  },
  {
    slug: 'meditation-app',
    title: 'Stillness',
    category: 'mobile',
    techStack: 'react-native',
    tone: 'lilac',
    prompt:
      "Build a calming meditation mobile app called Stillness. Screens: onboarding that asks for a goal (sleep better, reduce stress, focus) and a daily reminder time; Home with a greeting by time of day, a 'Today's session' card, a mood check-in (five emoji faces) and a streak counter; Library with category chips (Sleep, Anxiety, Focus, Breathing) and session cards showing length, narrator and a lock for premium; a full-screen Player with a large play button, a progress ring, a 15-second skip and a soothing animated gradient; a Breathing exercise screen with an expanding circle that guides 4-7-8 breathing; and Profile with minutes meditated, streak calendar and settings. Navigation: bottom tabs (Home, Library, Breathe, Profile). Style: deep indigo to soft lavender gradients, a light rounded font, generous spacing and slow, gentle motion.",
  },
  {
    slug: 'food-delivery',
    title: 'Dash Eats',
    category: 'mobile',
    techStack: 'react-native',
    tone: 'coral',
    prompt:
      "Build a food delivery mobile app called Dash Eats. Screens: Home with the delivery address, a search bar, cuisine chips (Pizza, Sushi, Burgers, Healthy, Dessert), a promo banner and restaurant cards showing photo, rating, delivery time, fee and a 'Free delivery' badge; Restaurant with a header image, info row, a sticky menu category bar and dish rows with add buttons and a customise bottom sheet (size, extras, notes); Cart with items, quantity steppers, tip selector, promo code and order summary; Checkout with address and payment method selection; and Order tracking with a step progress (Confirmed, Preparing, On the way, Delivered), a map placeholder with the courier and an ETA. Navigation: bottom tabs (Home, Search, Orders, Account). Style: white with a vibrant tomato red (#FF4B3A) primary, a bold rounded sans and appetising food photography.",
  },
  {
    slug: 'run-tracker',
    title: 'Stride',
    category: 'mobile',
    techStack: 'react-native',
    tone: 'sage',
    prompt:
      "Build a running tracker mobile app called Stride. Screens: Home with this week's distance (18.4 km of a 25 km goal) as a progress ring, a 'Start run' button and recent runs; Live run with large readouts for time, distance, current pace and heart rate, plus pause, resume and finish buttons with a hold-to-finish interaction; Run summary with a route map placeholder, splits per kilometre, an elevation chart, pace chart and a share card; Training plans with a 10K plan showing weekly sessions and completion checks; and Profile with personal bests (5K 24:31, 10K 51:02), badges and settings. Navigation: bottom tabs (Home, Plans, History, Profile). Style: dark graphite background with a neon green (#39FF88) accent, a condensed sporty display font for numbers, high-contrast readouts that are legible outdoors and haptic-style button feedback.",
  },
];
