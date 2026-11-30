/**
 * Constants exports for the config package
 * All constant values are centralized here for easy maintenance
 */

// App-level constants (tech stacks, build modes, storage keys)
export * from '@repo/utils/constants/generation/app';

// Authentication and CORS constants
export * from '@repo/utils/constants/clients/auth';

// Code generation constants
export * from '@repo/utils/constants/generation/codegen';

// Mobile-specific constants
export * from '@repo/utils/constants/clients/mobile';

// Network and URL constants
export * from '@repo/utils/constants/network/network';

// Queue and channel names
export * from '@repo/utils/constants/jobs/queues';

// Timeout and TTL constants
export * from '@repo/utils/constants/network/timeouts';

// UI-related constants
export * from '@repo/utils/constants/clients/ui';
