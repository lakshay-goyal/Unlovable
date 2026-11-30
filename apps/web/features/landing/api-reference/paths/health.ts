import {
  backendServer,
  webServer,
  planOrchestratorServer,
  codegenOrchestratorServer,
} from '../servers';

import type { OpenApiDocument } from '@repo/shared-types/web/features/landing/api-reference/openapi';
export const healthPaths: OpenApiDocument['paths'] = {
  '/health': {
    servers: [backendServer, planOrchestratorServer, codegenOrchestratorServer],
    get: {
      operationId: 'serviceHealth',
      summary: 'Service health',
      description:
        'Liveness probe exposed by the backend (3002), plan orchestrator (3003), and codegen orchestrator (3004).',
      tags: ['Health'],
      responses: {
        '200': { description: 'Service is up.' },
      },
    },
  },
  '/api/health': {
    servers: [webServer],
    get: {
      operationId: 'webHealth',
      summary: 'Web frontend health',
      tags: ['Health'],
      responses: {
        '200': {
          description: 'Web app is up.',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: { status: { type: 'string', example: 'ok' } },
              },
            },
          },
        },
      },
    },
  },
};
