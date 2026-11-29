import { z } from 'zod';

/**
 * A package.json as far as dependency merging cares: dependency maps must be
 * name → version strings; every other key passes through untouched.
 */
export const packageJsonDependenciesSchema = z.looseObject({
  dependencies: z.record(z.string(), z.string()).optional(),
  devDependencies: z.record(z.string(), z.string()).optional(),
});
