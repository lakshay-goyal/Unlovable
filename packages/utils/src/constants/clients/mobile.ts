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

export const MOBILE_HOME_SUGGESTIONS = [
  {
    label: 'Build a TODO website.',
    icon: { ios: 'flame.fill', android: 'local_fire_department', web: 'local_fire_department' },
  },
  {
    label: 'Build an E-commerce website.',
    icon: { ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' },
  },
  {
    label: 'Build a SaaS landing page website.',
    icon: { ios: 'globe', android: 'language', web: 'language' },
  },
  {
    label: 'Build a Task management website.',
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
