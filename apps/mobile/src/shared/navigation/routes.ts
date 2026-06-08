import type { Href } from 'expo-router';
import { mobileRoutes } from '@repo/config';

// Re-export for backward compatibility
export const routes = { ...mobileRoutes } as typeof mobileRoutes;
