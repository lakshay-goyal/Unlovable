import { mobileRoutes } from '@repo/service-integrations';

// Re-export for backward compatibility
export const routes = { ...mobileRoutes } as typeof mobileRoutes;
