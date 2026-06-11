/**
 * Mobile-specific constants (routes, platform-specific values)
 */
import type { Href } from 'expo-router';

// Mobile routes
export const mobileRoutes = {
  auth: '/auth' as Href,
  onboarding: '/onboarding' as Href,
  execution: (id: string, jobId?: string | null) =>
    ({
      pathname: '/execution',
      params: jobId ? { id, jobId } : { id },
    }) as unknown as Href,
  home: '/home' as Href,
  plan: (id: string) =>
    ({
      pathname: '/plan',
      params: { id },
    }) as unknown as Href,
  projectStatus: (id: string, jobId?: string | null) =>
    ({
      pathname: '/project-status',
      params: jobId ? { id, jobId } : { id },
    }) as unknown as Href,
  preview: (id: string) =>
    ({
      pathname: '/preview',
      params: { id },
    }) as unknown as Href,
};

// Platform-specific insets
export const BottomTabInset = { ios: 50, android: 80 } as const;
