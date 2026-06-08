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

// Nav item type definition
export interface NavItem {
  label: string;
  hasMenu?: boolean;
}

// Landing page configuration
export const unlovableLandingConfig = {
  brand: {
    name: 'Unlovable',
  },
  colors: {
    page: '#f7f7f6',
    panel: '#ffffff',
    ink: '#2b2b2b',
    mutedInk: '#6f6f6f',
    softInk: '#a4a4a4',
    border: '#e6e6e4',
    faintBorder: '#eeeeec',
    orange: '#ff4b0a',
    orangeDark: '#e64205',
    chip: '#f1f1ef',
    shadow: '0 22px 55px rgba(36, 36, 36, 0.12)',
  },
  type: {
    fontFamily: 'inherit',
    heroDesktop: '61px',
    heroMobile: '42px',
  },
  layout: {
    maxWidth: LANDING_MAX_WIDTH,
    announcementWidth: LANDING_ANNOUNCEMENT_WIDTH,
    navbarHeight: LANDING_NAVBAR_HEIGHT,
  },
  announcement: {
    text: 'Bring your ideas to life. and get early access to the Unlovable platform.',
    linkLabel: 'Try for free now ->',
    linkHref: '/signup',
  },
  navItems: [
    { label: 'Products', hasMenu: true },
    { label: 'Docs' },
    { label: 'Pricing' },
    { label: 'Blog' },
    { label: 'Resources', hasMenu: true },
  ] as NavItem[],
  hero: {
    badge: 'Build and Break Ideas with AI',
    titleLineOne: 'Bring your',
    titleLineTwo: 'ideas to life',
    descriptionLineOne: 'Describe what you want to build and watch it come to life.',
    descriptionLineTwo: 'with the web at scale.',
    descriptionHighlight: "It's also open source.",
    inputPlaceholder: 'Ask Unlovable to create a landing page for your startup idea...',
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
} as const;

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
} as const;

export const MobileSpacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;
