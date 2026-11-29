import { mobileRoutes } from '@repo/utils/constants';

// Re-export for backward compatibility
export const routes = { ...mobileRoutes } as typeof mobileRoutes;
