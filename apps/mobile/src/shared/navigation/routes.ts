import type { Href } from 'expo-router';

export const routes = {
  auth: '/auth' as Href,
  execution: (id: string, jobId?: string | null) =>
    ({
      pathname: '/execution',
      params: jobId ? { id, jobId } : { id },
    }) as unknown as Href,
  home: '/home' as Href,
  onboarding: '/onboarding' as Href,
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
