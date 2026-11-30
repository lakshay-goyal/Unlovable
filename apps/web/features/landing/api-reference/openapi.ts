import { authPaths } from './paths/auth';
import { codeGenerationPaths } from './paths/code-generation';
import { healthPaths } from './paths/health';
import { plansPaths } from './paths/plans';
import { sandboxPaths } from './paths/sandbox';
import { streamingPaths } from './paths/streaming';
import { apiComponents } from './schemas';
import {
  backendServer,
  webServer,
  planOrchestratorServer,
  codegenOrchestratorServer,
  sandboxControlServer,
} from './servers';

import type { OpenApiDocument } from '@repo/shared-types/web/features/landing/api-reference/openapi';
export const openApiSpec: OpenApiDocument = {
  openapi: '3.1.0',
  info: {
    title: 'Unlovable Platform API',
    version: '2.0.0',
    description:
      'Every endpoint exposed by the Unlovable services: the backend API (auth, plans, code generations), the plan and codegen orchestrators (WebSocket streaming), the sandbox control plane, and the web frontend health probe.',
  },
  servers: [
    backendServer,
    webServer,
    planOrchestratorServer,
    codegenOrchestratorServer,
    sandboxControlServer,
  ],
  tags: [
    {
      name: 'Authentication',
      description:
        'Better Auth endpoints mounted on the backend under /api/auth. Sessions are cookie-based.',
    },
    {
      name: 'Plans',
      description: 'Create and read AI-generated build plans. All routes require a session.',
    },
    {
      name: 'Code generations',
      description:
        'Approve plans into code generation jobs, read results, stream progress, restore previews.',
    },
    {
      name: 'Streaming',
      description:
        'WebSocket upgrade endpoints on the orchestrators. Authenticate with short-lived stream tokens issued by the backend.',
    },
    {
      name: 'Sandbox control',
      description:
        'E2B sandbox keepalive and shutdown, served by the code generation worker. Authenticated with sandbox control tokens.',
    },
    {
      name: 'Health',
      description: 'Liveness probes for every service.',
    },
  ],
  paths: {
    ...authPaths,
    ...plansPaths,
    ...codeGenerationPaths,
    ...streamingPaths,
    ...sandboxPaths,
    ...healthPaths,
  },
  components: apiComponents,
};
