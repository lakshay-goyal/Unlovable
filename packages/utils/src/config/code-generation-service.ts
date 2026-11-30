import { readServiceConfiguration } from '@repo/utils/env/services/code-generation';

import type { ServiceConfiguration } from '@repo/utils/config/types/code-generation-service';

export type { ServiceConfiguration } from '@repo/utils/config/types/code-generation-service';
export { readServiceConfiguration } from '@repo/utils/env/services/code-generation';

/**
 * Validated configuration for the codeGeneration service (feature 001-architecture-revamp).
 * A bad value throws at boot with the variable name.
 */

export const serviceConfiguration: ServiceConfiguration = readServiceConfiguration();
