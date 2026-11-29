import type { ThemeColor } from '@repo/shared-types/mobile/constants/theme';
import type {
  ExamplePrompt,
  FooterColumn,
  FooterLink,
  NavItem,
} from '@repo/shared-types/service-integrations/constants/ui';
import type { ButtonSize, ButtonVariant } from '@repo/shared-types/ui-mobile/components/button';
import type { TextVariant } from '@repo/shared-types/ui-mobile/components/text';

/**
 * UI-related constants (landing page config, breakpoints, themes)
 */

// Breakpoints

export const MOBILE_BREAKPOINT = 768;

// Max content widths
export const MAX_CONTENT_WIDTH = 800;
export const LANDING_MAX_WIDTH = '1110px';
export const LANDING_ANNOUNCEMENT_WIDTH = '1088px';
export const LANDING_NAVBAR_HEIGHT = '112px';

export const UNLOVABLE_GITHUB_URL = 'https://github.com/lakshay-goyal/Unlovable';

// Landing page configuration
export const unlovableLandingConfig = {
  brand: {
    name: 'Unlovable',
    tagline:
      'Unlovable turns a plain-language idea into a planned, coded and live-previewed app — all in one calm, cozy workspace.',
  },
  // Legacy hex values kept for backwards compatibility. New UI should use the
  // Tailwind tokens (bg-cream, text-ink, bg-coral, ...) from @repo/ui-web/globals.css.
  colors: {
    page: '#fbf6ee',
    panel: '#fffdf9',
    ink: '#2b2420',
    mutedInk: '#5e544c',
    softInk: '#9a8f85',
    border: '#ece2d3',
    faintBorder: '#f3ebdf',
    orange: '#ff6a3d',
    orangeDark: '#e8532a',
    chip: '#f4ebdc',
    shadow: '0 2px 4px rgb(43 36 32 / 0.04), 0 28px 60px -20px rgb(43 36 32 / 0.25)',
  },
  type: {
    fontFamily: 'inherit',
    heroDesktop: '84px',
    heroMobile: '52px',
  },
  layout: {
    maxWidth: LANDING_MAX_WIDTH,
    announcementWidth: LANDING_ANNOUNCEMENT_WIDTH,
    navbarHeight: LANDING_NAVBAR_HEIGHT,
  },
  announcement: {
    text: 'Now with live E2B previews',
    linkLabel: 'See how it works',
    linkHref: '#architecture',
  },
  navItems: [
    { label: 'Showcase', href: '#showcase' },
    { label: 'Features', href: '#features' },
    { label: 'Architecture', href: '#architecture' },
    { label: 'Docs', href: '#api-reference' },
  ] as NavItem[],
  hero: {
    badge: 'Now with live E2B previews',
    titleLead: 'Build something',
    titleEmphasis: 'lovable',
    titleTail: '.',
    subtitle:
      'Describe your idea in plain words. Unlovable plans it, writes the code and spins up a live preview — while you sip your tea.',
    titleLineOne: 'Bring your',
    titleLineTwo: 'ideas to life',
    descriptionLineOne: 'Describe what you want to build and watch it come to life.',
    descriptionLineTwo: 'with the web at scale.',
    descriptionHighlight: "It's also open source.",
    inputPlaceholder: 'Ask Unlovable to create a landing page for your startup idea...',
    examplePromptsLabel: 'Try one',
    examplePrompts: [
      {
        label: 'Plan a quiet bakery site',
        prompt:
          'Plan a quiet, cozy website for a neighbourhood bakery: warm hero with fresh bread photos, daily menu, opening hours, location map and a pre-order form.',
      },
      {
        label: 'Portfolio for a ceramicist',
        prompt:
          'Create a calm portfolio for a ceramicist with a large image gallery of pieces, an about page, studio story, upcoming markets and a contact form.',
      },
      {
        label: 'Habit tracker app',
        prompt:
          'Build a playful habit tracker app with daily check-ins, streaks, a weekly progress chart and gentle pastel colors.',
      },
      {
        label: 'SaaS analytics dashboard',
        prompt:
          'Build a SaaS analytics dashboard with KPI cards, a revenue line chart, active users by country, a recent signups table and a sidebar navigation.',
      },
    ] as ExamplePrompt[],
  },
  footer: {
    description:
      'Unlovable turns plain-language ideas into planned, coded and live-previewed apps — built in the open.',
    columns: [
      {
        title: 'Product',
        links: [
          { label: 'Showcase', href: '#showcase' },
          { label: 'Features', href: '#features' },
          { label: 'Architecture', href: '#architecture' },
        ],
      },
      {
        title: 'Resources',
        links: [
          { label: 'API reference', href: '#api-reference' },
          { label: 'GitHub', href: UNLOVABLE_GITHUB_URL, external: true },
          { label: 'Docs', href: `${UNLOVABLE_GITHUB_URL}#readme`, external: true },
        ],
      },
      {
        title: 'Account',
        links: [
          { label: 'Log in', href: '/login' },
          { label: 'Sign up', href: '/signup' },
        ],
      },
    ] as FooterColumn[],
    copyright: '© 2026 Unlovable',
    credit: 'Built by Lakshay Goyal',
    bottomLinks: [
      { label: 'GitHub', href: UNLOVABLE_GITHUB_URL, external: true },
      { label: 'Back to top', href: '#top' },
    ] as FooterLink[],
  },
  techStacks: [
    { label: 'Next.js', value: 'nextjs' },
    { label: 'React.js', value: 'reactjs' },
    { label: 'React Native', value: 'react-native' },
  ],
  buildModes: ['Plan', 'Build'],
  browserPreview: {
    labelLeft: 'Logo',
    labelCenter: 'Navigation',
    labelRight: 'Button',
    jsonTitle: '[ .JSON ]',
  },
} as const;

// Mobile theme colors
export const mobileTheme = {
  color: {
    brand: '#ff4b0a',
    brandDeep: '#d93205',
    brandSoft: '#fff0e8',
    ink: '#15130f',
    muted: '#6b625c',
    panel: '#fffaf6',
    line: '#ead7ca',
  },
  font: {
    body: {
      regular: 'Rajdhani_400Regular',
      medium: 'Rajdhani_500Medium',
      semibold: 'Rajdhani_600SemiBold',
      bold: 'Rajdhani_700Bold',
    },
    accent: {
      regular: 'Orbitron_400Regular',
      medium: 'Orbitron_500Medium',
      semibold: 'Orbitron_600SemiBold',
      bold: 'Orbitron_700Bold',
    },
  },
  screen: 'flex-1 bg-[#fff8f4] dark:bg-zinc-950',
  surface:
    'rounded-[22px] border border-[#ead7ca] bg-[#fffaf6] p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900',
  text: {
    title: 'text-3xl font-bold tracking-normal text-[#15130f] dark:text-zinc-50',
    subtitle: 'text-xl font-semibold tracking-normal text-[#15130f] dark:text-zinc-50',
    body: 'text-base tracking-normal text-[#2d2925] dark:text-zinc-200',
    muted: 'text-sm tracking-normal text-[#6b625c] dark:text-zinc-400',
    label: 'text-sm font-semibold tracking-normal text-[#5c5048] dark:text-zinc-300',
    accent: 'text-xs font-semibold uppercase tracking-normal text-[#ff4b0a]',
  },
  button: {
    base: 'min-w-0 flex-row items-center justify-center gap-2 rounded-[18px] active:opacity-85 disabled:opacity-50',
    size: {
      sm: 'min-h-10 px-3',
      md: 'min-h-12 px-4',
      lg: 'min-h-14 px-5',
    },
    variant: {
      primary: 'bg-[#15130f] shadow-sm',
      brand: 'bg-[#ff4b0a] shadow-sm',
      secondary: 'bg-[#fff0e8] dark:bg-zinc-800',
      outline: 'border border-[#ead7ca] bg-white/70 dark:border-zinc-700',
      ghost: 'bg-transparent',
    },
    text: {
      primary: 'font-semibold text-white dark:text-zinc-950',
      brand: 'font-semibold text-white',
      secondary: 'font-semibold text-[#15130f] dark:text-zinc-50',
      outline: 'font-semibold text-[#15130f] dark:text-zinc-50',
      ghost: 'font-semibold text-[#15130f] dark:text-zinc-50',
    },
  },
} as const satisfies {
  text: Record<TextVariant, string>;
  button: {
    size: Record<ButtonSize, string>;
    variant: Record<ButtonVariant, string>;
    text: Record<ButtonVariant, string>;
    [key: string]: unknown;
  };
  [key: string]: unknown;
};

// Legacy mobile theme constants (for backward compatibility)
export const MobileColors = {
  light: {
    text: '#000000',
    background: '#ffffff',
    backgroundElement: '#F0F0F3',
    backgroundSelected: '#E0E1E6',
    textSecondary: '#60646C',
  },
  dark: {
    text: '#ffffff',
    background: '#000000',
    backgroundElement: '#212225',
    backgroundSelected: '#2E3135',
    textSecondary: '#B0B4BA',
  },
} as const satisfies Record<'light' | 'dark', Record<ThemeColor, string>>;

export const MobileSpacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;
