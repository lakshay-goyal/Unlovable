/**
 * Network and URL-related constants
 */

// Default ports
const DEFAULT_BACKEND_PORT = '3002';
const DEFAULT_REDIS_URL = 'redis://localhost:6379';

// Default orchestrator URLs
const DEFAULT_PLAN_ORCHESTRATOR_URL = 'http://localhost:3003';
const DEFAULT_CODEGEN_ORCHESTRATOR_URL = 'http://localhost:3004';
const DEFAULT_CODEGENERATION_CONTROL_URL = 'http://localhost:3005';
const DEFAULT_CODEGENERATION_CONTROL_PUBLIC_URL = 'http://localhost:3005';

// Default allowed origins for backend
const DEFAULT_BACKEND_ALLOWED_ORIGINS = ['http://localhost:3001', 'http://127.0.0.1:3001'];

const DEFAULT_AUTH_SCHEME = 'unlovable';
module.exports = {
  DEFAULT_BACKEND_PORT,
  DEFAULT_REDIS_URL,
  DEFAULT_PLAN_ORCHESTRATOR_URL,
  DEFAULT_CODEGEN_ORCHESTRATOR_URL,
  DEFAULT_CODEGENERATION_CONTROL_URL,
  DEFAULT_CODEGENERATION_CONTROL_PUBLIC_URL,
  DEFAULT_BACKEND_ALLOWED_ORIGINS,
  DEFAULT_AUTH_SCHEME,
};
