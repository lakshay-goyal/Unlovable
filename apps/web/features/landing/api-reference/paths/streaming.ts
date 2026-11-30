import { planOrchestratorServer, codegenOrchestratorServer } from '../servers';

import type { OpenApiDocument } from '@repo/shared-types/web/features/landing/api-reference/openapi';
export const streamingPaths: OpenApiDocument['paths'] = {
  '/ws/plans': {
    servers: [planOrchestratorServer],
    get: {
      operationId: 'planStreamSocket',
      summary: 'Plan progress WebSocket',
      description:
        'WebSocket upgrade. Streams plan generation events (queue position, validation, sections, completion) for one job. Token comes from POST /api/plans.',
      tags: ['Streaming'],
      parameters: [
        {
          name: 'jobId',
          in: 'query',
          required: true,
          description: 'Plan job UUID.',
          schema: { type: 'string', format: 'uuid' },
        },
        {
          name: 'token',
          in: 'query',
          required: true,
          description: 'Short-lived plan stream token issued by the backend.',
          schema: { type: 'string' },
        },
      ],
      responses: {
        '101': { description: 'Switching protocols to WebSocket.' },
        '400': { description: 'Missing jobId or token.' },
        '401': { description: 'Invalid or expired stream token.' },
      },
    },
  },
  '/ws/codegen': {
    servers: [codegenOrchestratorServer],
    get: {
      operationId: 'codegenStreamSocket',
      summary: 'Code generation WebSocket',
      description:
        'WebSocket upgrade. Streams codegen events (XML chunks, file progress, sandbox status) for one job. Token comes from POST /api/plans/{id}/approve.',
      tags: ['Streaming'],
      parameters: [
        {
          name: 'jobId',
          in: 'query',
          required: true,
          description: 'Code generation job UUID.',
          schema: { type: 'string', format: 'uuid' },
        },
        {
          name: 'token',
          in: 'query',
          required: true,
          description: 'Short-lived codegen stream token issued by the backend.',
          schema: { type: 'string' },
        },
      ],
      responses: {
        '101': { description: 'Switching protocols to WebSocket.' },
        '400': { description: 'Missing jobId or token.' },
        '401': { description: 'Invalid or expired stream token.' },
      },
    },
  },
};
