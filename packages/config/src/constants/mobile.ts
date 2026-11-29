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
