import { readServiceConfiguration } from '@repo/validation-schemas/environment/code-generation';

import type { ServiceConfiguration } from '@repo/shared-types/code-generation-worker/config/service-config';

export type { ServiceConfiguration } from '@repo/shared-types/code-generation-worker/config/service-config';
export { readServiceConfiguration } from '@repo/validation-schemas/environment/code-generation';

/**
 * Validated configuration for the codeGeneration service (feature 001-architecture-revamp).
 * A bad value throws at boot with the variable name.
 */

export const serviceConfiguration: ServiceConfiguration = readServiceConfiguration();
