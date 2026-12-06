/**
 * Mobile-specific constants (routes, platform-specific values)
 */

// Mobile routes
export const mobileRoutes = {
  auth: '/auth' as const,
  onboarding: '/onboarding' as const,
  execution: (id: string, jobId?: string | null) =>
    ({
      pathname: '/execution',
      params: jobId ? { id, jobId } : { id },
    }) as const,
  home: '/home' as const,
  plan: (id: string) =>
    ({
      pathname: '/plan',
      params: { id },
    }) as const,
  projectStatus: (id: string, jobId?: string | null) =>
    ({
      pathname: '/project-status',
      params: jobId ? { id, jobId } : { id },
    }) as const,
  preview: (id: string) =>
    ({
      pathname: '/preview',
      params: { id },
    }) as const,
};

// Platform-specific insets
export const BottomTabInset = { ios: 50, android: 80 } as const;

export const mobileFontsByPlatform = {
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
};

/** Home-screen suggestion chips: a short label, and the detailed prompt a tap puts in the box. */
export const MOBILE_HOME_SUGGESTIONS = [
  {
    label: 'Build a TODO website.',
    prompt:
      'Build a clean TODO web app called Done Today. Features: add tasks with a title, optional due date and priority (low, medium, high); mark tasks complete with a satisfying check animation; edit and delete tasks; filter by All, Active and Completed; group tasks into Today, Upcoming and Someday; show a progress bar for today and a friendly empty state. Keyboard friendly (Enter to add, Esc to cancel). Style: white surface, soft grey background, a calm blue primary, rounded cards and a modern sans. Save tasks in local storage and make it fully responsive.',
    icon: { ios: 'flame.fill', android: 'local_fire_department', web: 'local_fire_department' },
  },
  {
    label: 'Build an E-commerce website.',
    prompt:
      "Build an e-commerce website for Thread & Co., a minimalist clothing brand. Pages: Home with a large hero ('Everyday essentials, made better'), featured collections and bestsellers; Shop with a product grid, filters (category, size, colour, price) and sorting; Product with an image gallery, colour swatches, size selector with out-of-stock sizes disabled, price, add to cart and reviews; and a slide-over Cart with quantity steppers, a free-shipping progress bar and order summary. Style: off-white and charcoal with a muted terracotta accent, an elegant sans, large product imagery and subtle hover zooms. Use realistic seed products.",
    icon: { ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' },
  },
  {
    label: 'Build a SaaS landing page website.',
    prompt:
      "Build a SaaS landing page for Flowdesk, a tool that turns customer emails into organised support tickets. Sections: a nav with Product, Pricing, Customers and a 'Start free trial' button; a hero with the headline 'Support that sorts itself', a supporting line, two CTAs and a product screenshot mockup of an inbox; a customer logo strip; a three-feature grid with icons; a how-it-works section in three steps; testimonials with photos and company names; a pricing table with three tiers and a monthly/yearly toggle; an FAQ accordion; and a footer. Style: white with a vivid violet primary, soft gradients, a crisp modern sans and smooth scroll animations.",
    icon: { ios: 'globe', android: 'language', web: 'language' },
  },
  {
    label: 'Build a Task management website.',
    prompt:
      "Build a task management web app called Tasklane. Layout: a sidebar with projects and a 'New project' button, and a top bar with search, filters and a Board/List view switcher. Board: columns Backlog, To do, In progress, Review and Done with drag-and-drop task cards showing title, labels, priority, due date and assignee avatars. Clicking a card opens a side panel with description, subtasks, comments and an activity log. Include a 'New task' dialog with validation, empty states and toasts. Seed a 'Website relaunch' project with realistic tasks. Style: clean white surfaces, slate text, a confident blue primary and compact density.",
    icon: { ios: 'checklist', android: 'checklist', web: 'checklist' },
  },
] as const;

export const MOBILE_BUILD_PROCESS_STEPS = [
  { id: 'understand', label: 'Understanding your idea' },
  { id: 'plan', label: 'Planning the app structure' },
  { id: 'design', label: 'Designing the UI' },
  { id: 'build', label: 'Building the features', subtitle: 'Writing the code' },
  { id: 'connect', label: 'Connecting everything' },
  { id: 'test', label: 'Testing & optimizing' },
] as const;

export const MOBILE_GENERATION_POLL_INTERVAL_MS = 2_500;
