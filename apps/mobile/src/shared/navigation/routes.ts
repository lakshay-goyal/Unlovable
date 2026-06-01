import type { Href } from 'expo-router';

export const routes = {
  auth: '/auth' as Href,
  home: '/home' as Href,
  onboarding: '/onboarding' as Href,
  plan: (id: string) =>
    ({
      pathname: '/plan',
      params: { id },
    }) as unknown as Href,
};
