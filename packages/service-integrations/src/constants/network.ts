/**
 * Network and URL-related constants
 */

// Default ports
export const DEFAULT_BACKEND_PORT = '3002';
export const DEFAULT_REDIS_URL = 'redis://localhost:6379';

// Default orchestrator URLs
export const DEFAULT_PLAN_ORCHESTRATOR_URL = 'http://localhost:3003';
export const DEFAULT_CODEGEN_ORCHESTRATOR_URL = 'http://localhost:3004';
export const DEFAULT_CODEGENERATION_CONTROL_URL = 'http://localhost:3005';
export const DEFAULT_CODEGENERATION_CONTROL_PUBLIC_URL = 'http://localhost:3005';

// Default allowed origins for backend
export const DEFAULT_BACKEND_ALLOWED_ORIGINS = ['http://localhost:3001', 'http://127.0.0.1:3001'];

// WebSocket topic prefixes
export const PLAN_TOPIC_PREFIX = 'plan:';
